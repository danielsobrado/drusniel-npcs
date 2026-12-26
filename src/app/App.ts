import type * as THREE from 'three/webgpu';
import { LAB, type TabId } from '../config/labConfig';
import { LabStage } from '../engine/LabStage';
import { LineupScene } from '../engine/LineupScene';
import { PersonScene } from '../engine/PersonScene';
import { PlazaScene } from '../engine/PlazaScene';
import { Walker } from '../engine/Walker';
import type { CameraView } from '../engine/view';
import { CULTURES, RACES, buildNpcMesh, normalizeNpcRecipe } from '../library/index';
import { createNpcBuilder } from '../library/three/index';
import { ExportDialog } from '../ui/ExportDialog';
import { Inspector } from '../ui/Inspector';
import { LibraryPanel } from '../ui/LibraryPanel';
import { controlGroups } from '../ui/parameters';
import { Shell, type ShownMode } from '../ui/Shell';
import { downloadBlob } from '../utils/download';
import { lineupOf } from './lineup';
import { dnaOf, presetLabel, startProject, withMode, withPreset, type Project, type StageMode } from './Project';
import { ProjectFiles } from './ProjectFiles';
import { ProjectStore } from './ProjectStore';
import { readShareLink } from './ShareLink';
import { UiPreferences } from './UiPreferences';

/** A drag asks for many people; only the last of a burst is built. */
const BURST_MS = 40;
const WORKERS = Math.min(4, Math.max(2, Math.floor((navigator.hardwareConcurrency || 4) / 2)));
const SUMMARY_MS = 700;
const REFIT_MS = 160;
/** Where a walk begins on the square, in front of the fountain. */
const START = { x: 0, z: 6.4, yaw: Math.PI };

const lineupKey = ({ recipe, lineup }: Project): string => JSON.stringify([recipe, lineup]);
const plazaKey = ({ plaza }: Project): string => JSON.stringify(plaza);

/** Brings project, stage and interface together. */
export class App {
  private readonly store: ProjectStore;
  private readonly builder = createNpcBuilder({ workers: WORKERS, createWorker: () => new Worker(new URL('../library/worker.ts', import.meta.url), { type: 'module' }) });
  private readonly person: PersonScene;
  private readonly lineup: LineupScene;
  private readonly plaza: PlazaScene;
  private readonly inspector: Inspector;
  private readonly libraryPanel: LibraryPanel;
  private readonly files: ProjectFiles;
  private readonly exports: ExportDialog;
  private walker: Walker | null = null;
  private compare: { a: Project; b: Project; side: 'a' | 'b' } | null = null;
  private shownLineup = '';
  private shownPlaza = '';
  private framed = '';
  /** Whether the camera was last put close to a face. */
  private close = false;
  private fitting = 0;
  private pending = 0;
  private jobs = 0;

  private constructor(project: Project, private readonly stage: LabStage, private readonly shell: Shell) {
    this.store = new ProjectStore(project);
    this.person = new PersonScene(stage, this.builder);
    this.lineup = new LineupScene(stage, this.builder);
    this.plaza = new PlazaScene(stage, this.builder);
    this.files = new ProjectFiles(stage.renderer, () => this.store.project);
    this.inspector = new Inspector(shell.inspector, {
      project: () => this.store.project,
      groups: () => controlGroups(this.store.project),
      change: (next, commit) => this.store.update(next, commit)
    }, new UiPreferences());
    this.libraryPanel = new LibraryPanel(shell.library, (id) => this.pickPreset(id));
    this.exports = new ExportDialog(shell.root, (choice) => this.attempt(() => this.files.saveModel(choice)));
    this.bind();
    window.setInterval(() => {
      if (this.store.project.mode === 'plaza' || this.walker) this.describe();
    }, SUMMARY_MS);
  }

  public static async start(host: HTMLElement): Promise<App> {
    let notice = '';
    let project = await readShareLink(window.location.hash).catch(() => {
      notice = 'That link is damaged, so your last person is shown.';
      return null;
    });
    if (project) window.history.replaceState(null, '', window.location.pathname + window.location.search);
    project ??= ProjectStore.stored();
    const shell = new Shell(host);
    const app = new App(project, await LabStage.open(shell.viewport), shell);
    shell.onInsets((insets) => {
      app.stage.setInsets(insets);
      app.refit();
    });
    app.stage.setLook(project.scene);
    app.draw();
    await app.attempt(() => app.refresh());
    if (notice) shell.toast(notice, 'error');
    return app;
  }

  /** For tools that photograph the Lab: whether everything asked for is on stage. */
  public get idle(): boolean {
    return this.jobs === 0 && this.pending === 0;
  }

  public get tools(): { readonly stage: LabStage; readonly store: ProjectStore; readonly person: PersonScene; readonly lineup: LineupScene; readonly plaza: PlazaScene; view(face: boolean, bearing?: number, lift?: number): CameraView } {
    const { stage, store, person, lineup, plaza } = this;
    return { stage, store, person, lineup, plaza, view: (face, bearing, lift) => stage.viewOf(this.box(face), bearing, lift) };
  }

  private get shown(): ShownMode {
    return this.walker ? 'walk' : this.store.project.mode;
  }

  private bind(): void {
    const { shell, stage, store } = this;
    store.onChange((project, before) => this.follow(project, before));
    stage.onStatsChange((stats) => shell.setStats(stats));
    shell.onTab((tab) => {
      this.inspector.show(tab);
      this.lookAtTab(tab);
    });
    shell.onPick('mode', (mode) => void this.attempt(() => this.setMode(mode as ShownMode)));
    shell.onPick('view', (side) => {
      this.leaveWalk();
      stage.rig.look(side);
    });
    shell.onPick('side', (side) => this.showSide(side as 'a' | 'b'));
    const commands: Record<string, () => void> = {
      undo: () => store.undo(),
      redo: () => store.redo(),
      reroll: () => this.reroll(),
      portrait: () => this.frame(true, true),
      camera: () => shell.toggleCameraMenu(),
      frame: () => this.frame(true),
      turntable: () => {
        this.leaveWalk();
        stage.turntable = !stage.turntable;
        shell.setPressed('turntable', stage.turntable);
      },
      compare: () => (this.compare ? this.endCompare() : this.beginCompare()),
      'compare-end': () => this.endCompare(),
      share: () => void this.attempt(async () => {
        const message = await this.files.share();
        if (message) shell.toast(message);
      }),
      snapshot: () => void this.attempt(async () => downloadBlob(await stage.picture(), `${this.files.name()}.png`)),
      export: () => {
        const dna = dnaOf(store.project);
        const triangles = (level: 'near' | 'middle' | 'far'): number => buildNpcMesh(dna, level).index.length / 3;
        this.exports.open({ near: triangles('near'), middle: triangles('middle'), far: triangles('far') });
      },
      'export-recipe': () => this.files.saveRecipe(),
      open: () => shell.fileInput.click(),
      save: () => this.files.save(),
      restart: () => {
        this.endCompare();
        store.update(startProject());
        shell.toast('Started over. Undo brings the last person back.');
      },
      help: () => shell.showDialog('help'),
      credits: () => shell.showDialog('credits')
    };
    for (const [id, run] of Object.entries(commands)) shell.onCommand(id, run);
    shell.fileInput.addEventListener('change', () => {
      const [file] = shell.fileInput.files ?? [];
      shell.fileInput.value = '';
      if (!file) return;
      void this.attempt(async () => {
        const project = await this.files.open(file);
        this.endCompare();
        store.update(project);
        shell.toast(`Opened ${file.name}.`);
      });
    });
    window.addEventListener('keydown', (event) => this.handleKey(event));
  }

  private handleKey(event: KeyboardEvent): void {
    if (event.target instanceof Element && event.target.closest('input, select, dialog')) return;
    const key = event.key.toLowerCase();
    if (event.ctrlKey || event.metaKey) {
      if (key === 'z') (event.shiftKey ? this.store.redo() : this.store.undo());
      else if (key === 'y') this.store.redo();
      else return;
      event.preventDefault();
      return;
    }
    if (event.altKey) return;
    if (key === 'escape') this.leaveWalk();
    else if (key === 'r') this.reroll();
    else if (key === 'c') (this.compare ? this.endCompare() : this.beginCompare());
    else if (key === 'f') this.frame(true);
    else if (key === 'v') this.frame(true, true);
  }

  private follow(project: Project, before: Project): void {
    if (project.scene !== before.scene) this.stage.setLook(project.scene);
    if (project.playing !== before.playing) this.conduct(project);
    if (this.walker && (project.mode !== before.mode || plazaKey(project) !== plazaKey(before) || project.recipe !== before.recipe)) this.leaveWalk();
    this.draw();
    window.clearTimeout(this.pending);
    this.pending = window.setTimeout(() => {
      this.pending = 0;
      void this.attempt(() => this.refresh());
    }, BURST_MS);
  }

  private conduct({ playing }: Project): void {
    this.person.setPlaying(playing);
    this.lineup.setPlaying(playing);
  }

  /** Interface only; building is `refresh`'s work. */
  private draw(): void {
    const { project, canUndo, canRedo } = this.store;
    const { shell } = this;
    shell.setMode(this.shown);
    shell.setTabs(new Set(controlGroups(project).map(({ tab }) => tab)));
    shell.setEnabled('undo', canUndo);
    shell.setEnabled('redo', canRedo);
    shell.setEnabled('portrait', project.mode === 'person' && !this.walker);
    this.inspector.render();
    this.libraryPanel.render(project);
    this.describe();
  }

  private describe(progress = ''): void {
    const { project } = this.store;
    const { recipe, plaza, mode } = project;
    if (this.walker || mode === 'plaza') {
      this.shell.setLabel(`${CULTURES[plaza.culture].label} square`, progress || this.plaza.summary);
      return;
    }
    const who = `${presetLabel(project)}, ${Math.round(recipe.ageYears)}`;
    if (mode === 'lineup') {
      this.shell.setLabel(who, `${this.lineup.count} side by side`);
      return;
    }
    const { mesh, buildMs } = this.person;
    this.shell.setLabel(`${RACES[recipe.race].label} ${who.charAt(0).toLowerCase()}${who.slice(1)}`, mesh ? `${(mesh.index.length / 3).toLocaleString('en')} triangles · ${dnaOf(project).body.height.toFixed(2)} m · built in ${Math.round(buildMs)} ms` : progress);
  }

  /** Builds whatever the project asks for and the stage does not show yet. */
  private async refresh(): Promise<void> {
    const { project } = this.store;
    this.jobs += 1;
    this.shell.setBusy(true);
    try {
      this.conduct(project);
      if (project.mode === 'plaza') await this.refreshPlaza(project);
      else if (project.mode === 'lineup') await this.refreshLineup(project);
      else if (await this.person.show(project.recipe, project.level)) this.settle('person');
    } finally {
      this.jobs -= 1;
      if (this.jobs === 0) this.shell.setBusy(false);
    }
  }

  private async refreshLineup(project: Project): Promise<void> {
    const key = lineupKey(project);
    if (key !== this.shownLineup) {
      if (!(await this.lineup.show(lineupOf(project)))) return;
      this.shownLineup = key;
    }
    this.settle('lineup');
  }

  private async refreshPlaza(project: Project): Promise<void> {
    const key = plazaKey(project);
    if (key !== this.shownPlaza) {
      if (!(await this.plaza.show(project.plaza, (done, all) => this.describe(`Making ${done} of ${all} bodies`)))) return;
      this.shownPlaza = key;
    }
    this.settle('plaza');
  }

  private settle(mode: StageMode): void {
    if (this.store.project.mode !== mode) return;
    this.setStage(mode);
    this.describe();
    const box = this.box(false);
    const size = box.getSize(box.min.clone());
    if (!this.walker) this.stage.coverWithShadow(box.getCenter(box.max.clone()).setY(0), mode === 'plaza' ? LAB.plaza.radius * 1.15 : Math.max(1.6, size.x * 0.75, size.y * 0.9));
    // Another body of about the same size keeps the camera where it was put.
    const framed = `${mode} ${Math.round(size.x * 2)} ${Math.round(size.y * 3)}`;
    if (framed === this.framed || this.walker) return;
    const first = this.framed === '';
    this.framed = framed;
    this.frame(!first, this.close && mode === 'person');
  }

  private setStage(mode: StageMode): void {
    this.person.setVisible(mode === 'person');
    this.lineup.setVisible(mode === 'lineup');
    this.plaza.setVisible(mode === 'plaza');
    this.stage.invalidate();
  }

  private box(face: boolean): THREE.Box3 {
    const { mode } = this.store.project;
    return mode === 'plaza' ? this.plaza.box() : mode === 'lineup' ? this.lineup.box() : face ? this.person.faceBox() : this.person.box();
  }

  /** Panels that open or close leave another space to see somebody in. */
  private refit(): void {
    window.clearTimeout(this.fitting);
    if (this.framed === '') return;
    this.fitting = window.setTimeout(() => {
      if (!this.walker) this.frame(true, this.close);
    }, REFIT_MS);
  }

  /** Whoever works on a face wants to see it. */
  private lookAtTab(tab: TabId): void {
    const close = tab === 'face';
    if (this.framed === '' || this.walker || this.store.project.mode !== 'person' || close === this.close) return;
    this.frame(true, close);
  }

  private frame(fly: boolean, face = false): void {
    this.leaveWalk();
    this.close = face;
    const { mode } = this.store.project;
    const view = mode === 'plaza' ? this.stage.viewOf(this.box(false), 0.5, 0.26) : mode === 'lineup' ? this.stage.viewOf(this.box(false), 0.08, 0.05) : this.stage.viewOf(this.box(face), face ? 0.34 : 0.42, face ? 0.02 : 0.06);
    if (fly) this.stage.rig.fly(view);
    else this.stage.rig.set(view);
  }

  private pickPreset(id: string): void {
    this.leaveWalk();
    this.store.update(withPreset(this.store.project, id));
  }

  private reroll(): void {
    const { project } = this.store;
    if (project.mode === 'plaza') this.store.update({ ...project, plaza: { ...project.plaza, seed: (project.plaza.seed + 1) % 10000 } });
    else this.store.update({ ...project, recipe: normalizeNpcRecipe({ ...project.recipe, seedSalt: project.recipe.seedSalt + (project.mode === 'lineup' ? project.lineup.count : 1) }) });
  }

  private async setMode(mode: ShownMode): Promise<void> {
    if (mode !== 'walk') {
      this.leaveWalk();
      if (mode !== this.store.project.mode) this.store.update(withMode(this.store.project, mode));
      return;
    }
    if (this.walker) return;
    if (this.store.project.mode !== 'plaza') {
      this.store.update(withMode(this.store.project, 'plaza'));
      window.clearTimeout(this.pending);
      this.pending = 0;
      await this.refresh();
    }
    await this.beginWalk();
  }

  private async beginWalk(): Promise<void> {
    const { recipe } = this.store.project;
    if (!(await this.person.show(recipe, 'near')) || !this.person.npc || this.store.project.mode !== 'plaza') return;
    this.person.setVisible(false);
    const { npc } = this.person;
    npc.visible = true;
    this.shell.openPanel(null);
    this.walker = new Walker(this.stage, npc, { obstacles: () => this.plaza.obstacles, visit: (place) => (this.plaza.walker = place) }, START, this.shell.pad);
    this.draw();
  }

  private leaveWalk(): void {
    if (!this.walker) return;
    this.walker.dispose();
    this.walker = null;
    this.setStage(this.store.project.mode);
    this.framed = '';
    this.settle(this.store.project.mode);
    this.draw();
  }

  private beginCompare(): void {
    const { project } = this.store;
    this.compare = { a: project, b: project, side: 'b' };
    this.shell.setCompare('b');
    this.shell.toast('Change version B, then switch between A and B.');
  }

  private showSide(side: 'a' | 'b'): void {
    const { compare } = this;
    if (!compare || side === compare.side) return;
    compare[compare.side] = this.store.project;
    compare.side = side;
    this.store.update(compare[side]);
    this.shell.setCompare(side);
  }

  private endCompare(): void {
    this.compare = null;
    this.shell.setCompare(null);
  }

  private async attempt(work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      console.error(error);
      this.shell.toast(error instanceof Error ? error.message : String(error), 'error');
    }
  }
}
