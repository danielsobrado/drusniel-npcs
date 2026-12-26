import type * as THREE from 'three/webgpu';
import { LAB, type TabId } from '../config/labConfig';
import { CreatureScene } from '../engine/CreatureScene';
import { LabStage } from '../engine/LabStage';
import { LineupScene } from '../engine/LineupScene';
import { PersonScene, type Framing } from '../engine/PersonScene';
import { PlazaScene } from '../engine/PlazaScene';
import { Walker } from '../engine/Walker';
import type { CameraView } from '../engine/view';
import { CULTURES, RACES, buildMesh, normalizeNpcRecipe, resolveBeing, skeletonOf, type CreatureKind } from '../library/index';
import { createNpcBuilder } from '../library/three/index';
import { ExportDialog, type LevelSize } from '../ui/ExportDialog';
import { Inspector } from '../ui/Inspector';
import { LibraryPanel } from '../ui/LibraryPanel';
import { controlGroups } from '../ui/parameters';
import { Shell, type ShownMode } from '../ui/Shell';
import { downloadBlob } from '../utils/download';
import { BodyDesk } from './BodyDesk';
import { lineupOf } from './lineup';
import { creatureOf, dnaOf, presetLabel, shownRecipe, startProject, withCreature, withKind, withMode, withPreset, withTrade, type Project, type StageMode, type Subject } from './Project';
import { ProjectFiles } from './ProjectFiles';
import { ProjectStore } from './ProjectStore';
import { readShareLink } from './ShareLink';
import { UiPreferences } from './UiPreferences';
import { VariationDesk } from './VariationDesk';

/** A drag asks for many people; only the last of a burst is built. */
const BURST_MS = 40;
const WORKERS = Math.min(4, Math.max(2, Math.floor((navigator.hardwareConcurrency || 4) / 2)));
const SUMMARY_MS = 700;
const REFIT_MS = 160;
/** Bearing and lift of each framing. */
const ANGLES: Readonly<Record<Framing, readonly [number, number]>> = { whole: [0.42, 0.06], portrait: [0.38, 0.03], face: [0.34, 0.02], back: [Math.PI - 0.3, 0.06], feet: [0.55, 0.22] };
/** Beasts are long: they are seen from the side. */
const BEAST = [0.95, 0.12] as const;
/** Where a walk begins on the square, in front of the fountain. */
const START = { x: 0, z: 6.4, yaw: Math.PI };

const lineupKey = (project: Project): string => JSON.stringify([shownRecipe(project), project.lineup]);
const plazaKey = ({ plaza: { flat: _, ...town } }: Project): string => JSON.stringify(town);

/** Brings project, stage and interface together. */
export class App {
  private readonly store: ProjectStore;
  private readonly builder = createNpcBuilder({ workers: WORKERS, createWorker: () => new Worker(new URL('../library/worker.ts', import.meta.url), { type: 'module' }) });
  private readonly person: PersonScene;
  private readonly creature: CreatureScene;
  private readonly lineup: LineupScene;
  private readonly plaza: PlazaScene;
  private readonly inspector: Inspector;
  private readonly libraryPanel: LibraryPanel;
  private readonly files: ProjectFiles;
  private readonly exports: ExportDialog;
  private readonly preferences = new UiPreferences();
  private readonly variations: VariationDesk;
  private readonly body: BodyDesk;
  /** The project before the running drag in the inspector. */
  private before: Project | null = null;
  private walker: Walker | null = null;
  private compare: { a: Project; b: Project; side: 'a' | 'b' } | null = null;
  private shownLineup = '';
  private shownPlaza = '';
  private framed = '';
  private framing: Framing = 'whole';
  /** A body for the running drag is being built, and whether another is wanted after it. */
  private preview: 'none' | 'building' | 'again' = 'none';
  private fitting = 0;
  private pending = 0;
  private jobs = 0;

  private constructor(project: Project, private readonly stage: LabStage, private readonly shell: Shell) {
    this.store = new ProjectStore(project);
    this.person = new PersonScene(stage, this.builder);
    this.creature = new CreatureScene(stage, this.builder);
    this.lineup = new LineupScene(stage, this.builder);
    this.plaza = new PlazaScene(stage, this.builder);
    this.files = new ProjectFiles(stage.renderer, () => this.store.project);
    this.inspector = new Inspector(shell.inspector, {
      project: () => this.store.project,
      groups: () => controlGroups(this.store.project),
      change: (next, commit) => this.change(next, commit),
      locksChanged: () => this.variations.render()
    }, this.preferences);
    this.libraryPanel = new LibraryPanel(shell.library, (id, creature) => this.pickPreset(id, creature), { on: this.preferences.dress, change: (on) => this.setDress(on) });
    const fail = (error: unknown): void => void this.attempt(() => Promise.reject(error as Error));
    this.variations = new VariationDesk(stage, this.builder, shell, this.store, this.preferences, () => this.close, fail);
    this.variations.onLocks = () => this.inspector.render();
    this.body = new BodyDesk(stage, this.person, this.store, shell, this.inspector, {
      ready: () => this.alone === 'person' && !this.walker && this.person.npc !== null,
      close: () => this.close,
      shaped: (before, after) => this.variations.keep(before, after, true)
    });
    this.exports = new ExportDialog(shell.root, (choice, progress) => this.attempt(() => this.files.saveModel(choice, progress)));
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
    void app.person.warm(project.recipe).catch((error: unknown) => console.warn(error));
    return app;
  }

  /** For tools that photograph the Lab: whether everything asked for is on stage. */
  public get idle(): boolean {
    return this.jobs === 0 && this.pending === 0;
  }

  public get tools(): { readonly stage: LabStage; readonly store: ProjectStore; readonly person: PersonScene; readonly creature: CreatureScene; readonly lineup: LineupScene; readonly plaza: PlazaScene; readonly variations: VariationDesk; view(face: boolean, bearing?: number, lift?: number): CameraView } {
    const { stage, store, person, creature, lineup, plaza, variations } = this;
    return { stage, store, person, creature, lineup, plaza, variations, view: (face, bearing, lift) => stage.viewOf(this.box(face), bearing, lift) };
  }

  /** Close enough to a face to work on its features. */
  private get close(): boolean {
    return this.framing === 'face';
  }

  private get shown(): ShownMode {
    const { mode } = this.store.project;
    return this.walker ? 'walk' : mode === 'person' ? this.store.project.subject : mode;
  }

  /** What stands on stage by itself, if anything does. */
  private get alone(): Subject | null {
    const { mode, subject } = this.store.project;
    return mode === 'person' ? subject : null;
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
    shell.onPick('framing', (framing) => this.frame(true, framing as Framing));
    shell.onPick('lens', (mm) => store.update({ ...store.project, scene: { ...store.project.scene, lens: Number(mm) } }));
    shell.onPick('side', (side) => this.showSide(side as 'a' | 'b'));
    const commands: Record<string, () => void> = {
      undo: () => store.undo(),
      redo: () => store.redo(),
      reroll: () => this.reroll(),
      variations: () => this.variations.toggle(),
      portrait: () => this.frame(true, this.close ? 'whole' : 'face'),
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
        const dna = resolveBeing(shownRecipe(store.project));
        const { rig } = skeletonOf(dna);
        const size = (level: 'near' | 'middle' | 'far'): LevelSize => ({ triangles: buildMesh(dna, level).index.length / 3, bones: rig.levels[level].length });
        this.exports.open({ near: size('near'), middle: size('middle'), far: size('far') });
      },
      'export-recipe': () => this.files.saveRecipe(),
      open: () => shell.fileInput.click(),
      save: () => this.files.save(),
      restart: () => {
        this.endCompare();
        this.preferences.letGo();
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
    if (key === 'escape') {
      if (!this.body.letGo()) this.leaveWalk();
    } else if (/^[1-6]$/u.test(key)) this.variations.pick(Number(key) - 1);
    else if (key === 'n') this.variations.more();
    else if (key === 'r') this.reroll();
    else if (key === 'c') (this.compare ? this.endCompare() : this.beginCompare());
    else if (key === 'f') this.frame(true);
    else if (key === 'v') this.frame(true, this.close ? 'whole' : 'face');
  }

  /** A step of the inspector. What is set by hand is kept from then on. */
  private change(next: Project, commit: boolean): void {
    const before = (this.before ??= this.store.project);
    this.store.update(next, commit);
    if (!commit) return;
    this.before = null;
    this.variations.keep(before, next);
  }

  private follow(project: Project, before: Project): void {
    if (project.scene !== before.scene) this.stage.setLook(project.scene);
    if (project.scene.lens !== before.scene.lens) this.refit();
    if (project.playing !== before.playing || project.check !== before.check) this.conduct(project);
    if (this.walker && (project.mode !== before.mode || plazaKey(project) !== plazaKey(before) || project.recipe !== before.recipe)) this.leaveWalk();
    this.draw();
    window.clearTimeout(this.pending);
    if (project.mode === 'person' && this.store.dragging && shownRecipe(project) !== shownRecipe(before)) {
      this.pending = 0;
      void this.attempt(() => this.follower());
      return;
    }
    this.pending = window.setTimeout(() => {
      this.pending = 0;
      void this.attempt(() => this.refresh());
    }, BURST_MS);
  }

  /** Bodies while a drag runs: always the newest, one after the other, and lighter ones where nobody looks closely. */
  private async follower(): Promise<void> {
    if (this.preview !== 'none') {
      this.preview = 'again';
      return;
    }
    try {
      do {
        this.preview = 'building';
        const { recipe, creature, level, subject } = this.store.project;
        const light = level === 'near' && !this.close ? 'middle' : level;
        await (subject === 'creature' ? this.creature.show(creature, light) : this.person.show(recipe, light));
        this.body.render();
      } while ((this.preview as string) === 'again' && this.store.dragging);
    } finally {
      this.preview = 'none';
    }
  }

  private conduct({ playing, check }: Project): void {
    this.person.setPlaying(playing, check.stress);
    this.creature.setPlaying(playing);
    this.lineup.setPlaying(playing);
  }

  /** Interface only; building is `refresh`'s work. */
  private draw(): void {
    const { project, canUndo, canRedo } = this.store;
    const { shell } = this;
    shell.setMode(this.shown);
    shell.setSubject(project.subject === 'creature' ? 'Creature' : 'Person');
    shell.setTabs(new Set(controlGroups(project).map(({ tab }) => tab)));
    shell.setEnabled('undo', canUndo);
    shell.setEnabled('redo', canRedo);
    shell.setEnabled('portrait', project.mode === 'person' && !this.walker);
    shell.setLens(project.scene.lens);
    this.body.render();
    this.variations.render();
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
    const beast = project.subject === 'creature';
    const who = beast ? presetLabel(project) : `${presetLabel(project)}, ${Math.round(recipe.ageYears)}`;
    if (mode === 'lineup') {
      this.shell.setLabel(who, `${this.lineup.count} side by side`);
      return;
    }
    const { mesh, buildMs } = beast ? this.creature : this.person;
    const strain = beast ? null : this.person.strained();
    if (strain) {
      this.shell.setLabel(who, `${(strain.stretched * 100).toFixed(1)} % of the surface stretched over 3 times${strain.worst ? `, most at ${strain.worst}` : ''} · ${(strain.squeezed * 100).toFixed(1)} % folded in`);
      return;
    }
    const { height } = (beast ? creatureOf(project) : dnaOf(project)).body;
    this.shell.setLabel(beast ? who : `${RACES[recipe.race].label} ${who.charAt(0).toLowerCase()}${who.slice(1)}`, mesh ? `${(mesh.index.length / 3).toLocaleString('en')} triangles · ${height.toFixed(2)} m${beast ? ' at the shoulder' : ''} · built in ${Math.round(buildMs)} ms` : progress);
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
      else if (await (project.subject === 'creature' ? this.creature.show(project.creature, project.level) : this.person.show(project.recipe, project.level))) this.settle('person');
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
    this.plaza.setFlat(project.plaza.flat);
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
    this.body.render();
    const box = this.box(false);
    const size = box.getSize(box.min.clone());
    if (!this.walker) this.stage.coverWithShadow(box.getCenter(box.max.clone()).setY(0), mode === 'plaza' ? LAB.plaza.radius * 1.15 : Math.max(1.6, size.x * 0.75, size.y * 0.9));
    // Another body of about the same size keeps the camera where it was put.
    const framed = `${mode} ${this.alone ?? ''} ${Math.round(size.x * 2)} ${Math.round(size.y * 3)}`;
    if (framed === this.framed || this.walker) return;
    const first = this.framed === '';
    this.framed = framed;
    this.frame(!first, mode === 'person' ? this.framing : 'whole');
  }

  private setStage(mode: StageMode): void {
    this.person.setVisible(mode === 'person' && this.alone === 'person');
    this.creature.setVisible(mode === 'person' && this.alone === 'creature');
    this.lineup.setVisible(mode === 'lineup');
    this.plaza.setVisible(mode === 'plaza');
    this.stage.invalidate();
  }

  private box(framing: Framing | boolean): THREE.Box3 {
    const { mode } = this.store.project;
    return mode === 'plaza' ? this.plaza.box() : mode === 'lineup' ? this.lineup.box() : (this.alone === 'creature' ? this.creature : this.person).boxOf(typeof framing === 'string' ? framing : framing ? 'face' : 'whole');
  }

  /** Panels that open or close leave another space to see somebody in. */
  private refit(): void {
    window.clearTimeout(this.fitting);
    if (this.framed === '') return;
    this.fitting = window.setTimeout(() => {
      if (!this.walker) this.frame(true, this.framing);
    }, REFIT_MS);
  }

  /** Whoever works on a face wants to see it. */
  private lookAtTab(tab: TabId): void {
    const close = tab === 'face';
    if (this.framed === '' || this.walker || this.store.project.mode !== 'person' || close === this.close) return;
    this.frame(true, close ? 'face' : 'whole');
  }

  private frame(fly: boolean, framing: Framing = 'whole'): void {
    this.leaveWalk();
    const was = this.close;
    this.framing = framing;
    const { mode } = this.store.project;
    const view = mode === 'plaza' ? this.stage.viewOf(this.box(false), 0.5, 0.26) : mode === 'lineup' ? this.stage.viewOf(this.box(false), 0.08, 0.05) : this.stage.viewOf(this.box(framing), ...(this.alone === 'creature' && framing === 'whole' ? BEAST : ANGLES[framing]));
    if (fly) this.stage.rig.fly(view);
    else this.stage.rig.set(view);
    if (was === this.close) return;
    this.body.render();
    this.variations.render();
  }

  private setDress(on: boolean): void {
    this.preferences.dress = on;
    this.preferences.keep();
  }

  private pickPreset(id: string, creature: boolean): void {
    this.leaveWalk();
    if (creature) {
      this.store.update(withKind(this.store.project, id as CreatureKind));
      return;
    }
    const { dress } = this.preferences;
    if (!dress) this.preferences.letGo();
    this.store.update((dress ? withTrade : withPreset)(this.store.project, id));
  }

  private reroll(): void {
    const { project } = this.store;
    if (project.mode === 'plaza') this.store.update({ ...project, plaza: { ...project.plaza, seed: (project.plaza.seed + 1) % 10000 } });
    else {
      const step = project.mode === 'lineup' ? project.lineup.count : 1;
      this.store.update(project.subject === 'creature' ? withCreature(project, { seedSalt: project.creature.seedSalt + step }) : { ...project, recipe: normalizeNpcRecipe({ ...project.recipe, seedSalt: project.recipe.seedSalt + step }) });
    }
  }

  private async setMode(mode: ShownMode): Promise<void> {
    if (mode !== 'walk') {
      this.leaveWalk();
      if (mode !== this.store.project.mode) this.store.update(withMode(this.store.project, mode === 'creature' ? 'person' : mode));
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
