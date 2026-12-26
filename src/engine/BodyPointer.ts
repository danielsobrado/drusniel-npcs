import * as THREE from 'three/webgpu';
import type { BodyZones, Zone } from './bodyZones';
import type { LabStage } from './LabStage';

/** A press that moves less than this is a click, and a drag begins to count beyond it. */
const DEAD = 6;

export interface BodyPointerHost {
  /** Null while nobody can be taken hold of. */
  zones(): BodyZones | null;
  chosen(): Zone | null;
  hover(zone: Zone | null): void;
  choose(zone: Zone | null): void;
  /** Pixels from where the drag began, upwards positive. */
  pull(across: number, up: number, fine: boolean): void;
  /** `kept` is false when the drag was called off. */
  release(kept: boolean): void;
}

const beyond = (distance: number): number => Math.sign(distance) * Math.max(0, Math.abs(distance) - DEAD);

/**
 * Pointer on the person. A click chooses a part, and only a drag that starts on the chosen part shapes it:
 * every other drag still turns the camera.
 */
export class BodyPointer {
  private readonly caster = new THREE.Raycaster();
  private readonly at = new THREE.Vector2();
  private press: { readonly id: number; readonly x: number; readonly y: number; readonly zone: Zone | null; readonly shaping: boolean; moved: boolean } | null = null;

  public constructor(private readonly stage: LabStage, private readonly host: BodyPointerHost) {
    const canvas = stage.renderer.domElement;
    // Before the orbit controls, which listen on the same canvas.
    const early = { capture: true } as const;
    canvas.addEventListener('pointerdown', (event) => this.down(event), early);
    canvas.addEventListener('pointermove', (event) => this.move(event), early);
    canvas.addEventListener('pointerup', (event) => this.up(event), early);
    canvas.addEventListener('pointercancel', () => this.cancel(), early);
    canvas.addEventListener('pointerleave', () => {
      if (!this.press) host.hover(null);
    });
  }

  /** Lets go without keeping what the drag did. */
  public cancel(): void {
    const { press } = this;
    this.press = null;
    if (press?.shaping) this.host.release(false);
  }

  private zoneAt({ clientX, clientY }: PointerEvent): Zone | null {
    const zones = this.host.zones();
    if (!zones) return null;
    const { left, top, width, height } = this.stage.renderer.domElement.getBoundingClientRect();
    this.at.set(((clientX - left) / width) * 2 - 1, 1 - ((clientY - top) / height) * 2);
    this.caster.setFromCamera(this.at, this.stage.camera);
    return zones.hit(this.caster.ray);
  }

  private down(event: PointerEvent): void {
    if (this.press) {
      // A second finger means the camera, unless a part is being shaped.
      if (this.press.shaping) event.stopImmediatePropagation();
      else this.press.moved = true;
      return;
    }
    if (event.button !== 0 || !this.host.zones()) return;
    const zone = this.zoneAt(event);
    const shaping = zone !== null && zone === this.host.chosen();
    this.press = { id: event.pointerId, x: event.clientX, y: event.clientY, zone, shaping, moved: false };
    if (!shaping) return;
    event.stopImmediatePropagation();
    this.stage.renderer.domElement.setPointerCapture(event.pointerId);
  }

  private move(event: PointerEvent): void {
    const { press } = this;
    if (!press) {
      if (event.pointerType === 'mouse' && event.buttons === 0) this.host.hover(this.zoneAt(event));
      return;
    }
    if (event.pointerId !== press.id) return;
    const [across, up] = [event.clientX - press.x, press.y - event.clientY];
    press.moved ||= Math.hypot(across, up) > DEAD;
    if (!press.shaping) return;
    event.stopImmediatePropagation();
    if (press.moved) this.host.pull(beyond(across), beyond(up), event.shiftKey);
  }

  private up(event: PointerEvent): void {
    const { press } = this;
    if (!press || event.pointerId !== press.id) return;
    this.press = null;
    if (press.shaping) {
      event.stopImmediatePropagation();
      this.host.release(true);
    } else if (!press.moved) {
      this.host.choose(press.zone);
    }
  }
}
