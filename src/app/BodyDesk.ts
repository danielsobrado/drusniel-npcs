import * as THREE from 'three/webgpu';
import { BodyOverlay } from '../engine/BodyOverlay';
import { BodyPointer } from '../engine/BodyPointer';
import type { BodyZones, Pull, Zone } from '../engine/bodyZones';
import type { LabStage } from '../engine/LabStage';
import type { PersonScene } from '../engine/PersonScene';
import { BodyTag } from '../ui/BodyTag';
import { formatValue, snapToRange, type RangeControl } from '../ui/controls';
import type { Inspector } from '../ui/Inspector';
import { controlGroups } from '../ui/parameters';
import type { Shell } from '../ui/Shell';
import type { Project } from './Project';
import type { ProjectStore } from './ProjectStore';

/** Pixels that carry a value from one end to the other. */
const TRAVEL = 340;
const FINE = 0.25;

export interface BodyDeskHost {
  /** Whether the person can be taken hold of now. */
  ready(): boolean;
  /** Whether the camera is close to the face, where its features can be told apart. */
  close(): boolean;
  /** A step made by hand has ended. */
  shaped(before: Project, after: Project): void;
}

/** Shapes the person on stage by hand: choose a part, then drag it. */
export class BodyDesk {
  private readonly tag: BodyTag;
  private readonly pointer: BodyPointer;
  private overlay: BodyOverlay | null = null;
  private chosen: string | null = null;
  private hovered: Zone | null = null;
  /** The project before the running drag. */
  private base: Project | null = null;
  private readonly spot = new THREE.Vector3();

  public constructor(private readonly stage: LabStage, private readonly person: PersonScene, private readonly store: ProjectStore, private readonly shell: Shell, private readonly inspector: Inspector, private readonly host: BodyDeskHost) {
    this.tag = new BodyTag(shell.viewport, () => this.openSettings());
    this.pointer = new BodyPointer(stage, {
      zones: () => this.zones,
      chosen: () => this.zone,
      hover: (zone) => this.hover(zone),
      choose: (zone) => this.choose(zone),
      pull: (across, up, fine) => this.pull(across, up, fine),
      release: (kept) => this.release(kept)
    });
    stage.tasks.add(() => {
      this.follow();
      return false;
    });
  }

  public get zone(): Zone | null {
    return this.overlay?.zones.zones.find(({ id }) => id === this.chosen) ?? null;
  }

  public choose(zone: Zone | null): void {
    if (zone === null && this.chosen === null) return;
    this.chosen = zone?.id ?? null;
    this.hover(null);
    this.render();
    if (!zone) return;
    // Whoever dresses somebody asks what is worn there, everybody else how it is shaped.
    const dressing = this.shell.shownTab === 'clothes';
    if (!this.shell.isCompact && !dressing) this.shell.openPanel(zone.tab);
    if (!this.shell.isCompact || dressing) this.inspector.reveal(this.controlOf(zone, dressing));
  }

  /** False when there was nothing to let go of. */
  public letGo(): boolean {
    if (this.chosen === null) return false;
    this.pointer.cancel();
    this.choose(null);
    return true;
  }

  /** Puts overlays and tag in step with the person, the project and the camera's distance. */
  public render(): void {
    const { npc } = this.person;
    const close = this.host.close();
    if (this.overlay && (this.overlay.npc !== npc || this.overlay.close !== close)) {
      this.overlay.dispose();
      this.overlay = null;
    }
    if (npc && npc.parent) this.overlay ??= new BodyOverlay(npc, close);
    const ready = this.host.ready();
    const zone = ready ? this.zone : null;
    if (!zone && !this.base) this.chosen = null;
    this.overlay?.show('chosen', zone);
    this.overlay?.show('hover', ready && this.hovered !== zone ? this.hovered : null);
    const { wire, bones } = this.store.project.check;
    this.overlay?.check(ready && wire, ready && bones);
    this.tag.show(zone ? { label: zone.label, across: this.reading(zone.across), up: this.reading(zone.up) } : null);
    this.stage.look();
  }

  private get zones(): BodyZones | null {
    return this.host.ready() ? this.overlay?.zones ?? null : null;
  }

  private controlOf(zone: Zone, dressing: boolean): string {
    return dressing ? zone.slot : (zone.across ?? zone.up)?.control ?? zone.slot;
  }

  private openSettings(): void {
    const { zone } = this;
    if (!zone) return;
    this.shell.openPanel(zone.tab);
    this.inspector.reveal(this.controlOf(zone, false));
  }

  private hover(zone: Zone | null): void {
    if (zone?.id === this.hovered?.id) return;
    this.hovered = zone;
    this.stage.renderer.domElement.style.cursor = zone === null ? '' : zone.id === this.chosen ? 'move' : 'pointer';
    this.overlay?.show('hover', zone?.id === this.chosen ? null : zone);
    this.stage.look();
  }

  private range(project: Project, { control }: Pull): RangeControl | null {
    const found = controlGroups(project).flatMap(({ controls }) => controls).find(({ id }) => id === control);
    return found?.type === 'range' ? found : null;
  }

  private reading(pull: Pull | null): readonly [string, string] | null {
    const { project } = this.store;
    const control = pull && this.range(project, pull);
    return control ? [control.label, formatValue(control.read(project), control.range)] : null;
  }

  private pull(across: number, up: number, fine: boolean): void {
    const { zone } = this;
    if (!zone) return;
    const base = (this.base ??= this.store.project);
    const moved = (project: Project, pull: Pull | null, pixels: number): Project => {
      const control = pull && this.range(base, pull);
      if (!pull || !control || pixels === 0) return project;
      const { min, max } = control.range;
      const step = (pixels / TRAVEL) * (max - min) * (fine ? FINE : 1) * (pull.turn ?? 1);
      return control.write(project, snapToRange(control.read(base) + step, control.range));
    };
    this.store.update(moved(moved(base, zone.across, across), zone.up, up), false);
  }

  private release(kept: boolean): void {
    const { base } = this;
    this.base = null;
    if (!base) return;
    this.store.update(kept ? this.store.project : base);
    if (kept) this.host.shaped(base, this.store.project);
  }

  private follow(): void {
    const { zone, overlay } = this;
    if (!zone || !overlay) return;
    const { width, height, free } = this.stage.window;
    const { camera } = this.stage;
    const away = camera.position.distanceTo(overlay.zones.middle(zone, this.spot));
    const metre = height / 2 / Math.tan((camera.fov * Math.PI) / 360) / away;
    // Beside the body, not over it.
    const { body } = overlay.npc.dna;
    const clear = body.height * (overlay.close ? 0.085 * body.head : 0.17 * body.width) * metre;
    const y = (0.5 - this.spot.project(camera).y * 0.5) * height;
    this.tag.place((overlay.npc.getWorldPosition(this.spot).setY(1).project(camera).x * 0.5 + 0.5) * width, y, clear, free);
  }
}
