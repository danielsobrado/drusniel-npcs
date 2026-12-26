import * as THREE from 'three/webgpu';
import { LAB } from '../config/labConfig';
import type { NpcObject } from '../library/three/index';
import type { LabStage } from './LabStage';
import type { Obstacle } from './plazaProps';
import { keepOut } from './Strollers';
import type { CameraView } from './view';

const LOOK_RATE = 0.0045;
const EASE = 9;
const TURN_RATE = 9;
const EDGE = 60;
/** Pushed this far, the stick means running. */
const RUN_AT = 0.92;
const PITCH = [-0.35, 1.1] as const;
const BODY = 0.34;

const KEYS: Readonly<Record<string, readonly [number, number]>> = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0]
};

export interface WalkGround {
  obstacles(): readonly Obstacle[];
  /** Told where the walker is after every step, and null when the walk is over. */
  visit(place: { x: number; z: number } | null): void;
}

/** Walking about as the person on stage, seen from behind, with keys or a thumb. */
export class Walker {
  private readonly held = new Set<string>();
  private readonly stop = new AbortController();
  private readonly before: CameraView;
  private readonly place = { x: 0, z: 0 };
  private stick = { x: 0, y: 0 };
  private looking: { readonly id: number; x: number; y: number } | null = null;
  private yaw = 0;
  private pitch = 0.16;
  private speed = 0;
  private readonly task = (seconds: number): boolean => this.step(seconds);

  public constructor(private readonly stage: LabStage, private readonly npc: NpcObject, private readonly ground: WalkGround, start: { x: number; z: number; yaw: number }, pad: HTMLElement) {
    // A flight that goes on would carry the camera off.
    stage.rig.land();
    this.before = stage.rig.view();
    stage.controls.enabled = false;
    stage.fieldOfView = LAB.walk.view;
    stage.turntable = false;
    Object.assign(this.place, { x: start.x, z: start.z });
    this.yaw = start.yaw;
    npc.position.set(start.x, 0, start.z);
    npc.rotation.y = start.yaw;
    this.listen(pad);
    stage.tasks.add(this.task);
  }

  public dispose(): void {
    this.stop.abort();
    this.stage.tasks.delete(this.task);
    this.npc.position.set(0, 0, 0);
    this.npc.rotation.y = 0;
    this.ground.visit(null);
    this.stage.controls.enabled = true;
    this.stage.fieldOfView = null;
    this.stage.rig.set(this.before);
    this.stage.invalidate();
  }

  private listen(pad: HTMLElement): void {
    const { signal } = this.stop;
    const canvas = this.stage.renderer.domElement;
    window.addEventListener('keydown', (event) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement || event.ctrlKey || event.metaKey) return;
      if (event.code in KEYS || event.key === 'Shift') {
        this.held.add(event.code in KEYS ? event.code : 'Shift');
        if (event.code in KEYS) event.preventDefault();
      }
    }, { signal });
    window.addEventListener('keyup', (event) => this.held.delete(event.code in KEYS ? event.code : event.key), { signal });
    window.addEventListener('blur', () => this.held.clear(), { signal });
    canvas.addEventListener('pointerdown', (event) => {
      if (this.looking) return;
      this.looking = { id: event.pointerId, x: event.clientX, y: event.clientY };
      canvas.setPointerCapture(event.pointerId);
    }, { signal });
    canvas.addEventListener('pointermove', (event) => {
      if (this.looking?.id !== event.pointerId) return;
      this.yaw -= (event.clientX - this.looking.x) * LOOK_RATE;
      this.pitch = THREE.MathUtils.clamp(this.pitch + (event.clientY - this.looking.y) * LOOK_RATE, ...PITCH);
      this.looking.x = event.clientX;
      this.looking.y = event.clientY;
    }, { signal });
    for (const name of ['pointerup', 'pointercancel'] as const) {
      canvas.addEventListener(name, (event) => {
        if (this.looking?.id === event.pointerId) this.looking = null;
      }, { signal });
    }
    this.listenTo(pad, signal);
  }

  private listenTo(pad: HTMLElement, signal: AbortSignal): void {
    const knob = pad.firstElementChild as HTMLElement;
    let id: number | null = null;
    const move = (event: PointerEvent): void => {
      if (event.pointerId !== id) return;
      const { left, top, width } = pad.getBoundingClientRect();
      const reach = width / 2;
      const [x, y] = [(event.clientX - left - reach) / reach, (event.clientY - top - reach) / reach];
      const length = Math.max(1, Math.hypot(x, y));
      this.stick = { x: x / length, y: -y / length };
      knob.style.transform = `translate(${(x / length) * reach * 0.6}px, ${(y / length) * reach * 0.6}px)`;
    };
    const release = (event: PointerEvent): void => {
      if (event.pointerId !== id) return;
      id = null;
      this.stick = { x: 0, y: 0 };
      knob.style.transform = '';
    };
    pad.addEventListener('pointerdown', (event) => {
      id = event.pointerId;
      pad.setPointerCapture(id);
      move(event);
    }, { signal });
    pad.addEventListener('pointermove', move, { signal });
    pad.addEventListener('pointerup', release, { signal });
    pad.addEventListener('pointercancel', release, { signal });
    signal.addEventListener('abort', () => (knob.style.transform = ''));
  }

  private step(seconds: number): boolean {
    let [side, ahead] = [this.stick.x, this.stick.y];
    for (const key of this.held) {
      const [x, y] = KEYS[key] ?? [0, 0];
      side += x;
      ahead += y;
    }
    const length = Math.min(1, Math.hypot(side, ahead));
    const running = this.held.has('Shift') || Math.hypot(this.stick.x, this.stick.y) > RUN_AT;
    // Everybody goes at the pace of their own legs.
    const { motion } = this.npc;
    const wanted = length > 0.05 ? (running ? motion.runPace : motion.pace * 1.15 * length) : 0;
    this.speed += (wanted - this.speed) * (1 - Math.exp(-EASE * seconds));
    if (length > 0.05) {
      // The camera looks where the walker goes: ahead is away from it.
      const goal = this.yaw - Math.atan2(side, ahead);
      const off = Math.atan2(Math.sin(goal - this.npc.rotation.y), Math.cos(goal - this.npc.rotation.y));
      this.npc.rotation.y += off * (1 - Math.exp(-TURN_RATE * seconds));
    }
    if (this.speed > 0.08) {
      const { y: turn } = this.npc.rotation;
      const [x, z] = keepOut(this.ground.obstacles(), this.place.x + Math.sin(turn) * this.speed * seconds, this.place.z + Math.cos(turn) * this.speed * seconds, BODY);
      const away = Math.max(1, Math.hypot(x, z) / EDGE);
      this.place.x = x / away;
      this.place.z = z / away;
    }
    const clip = this.speed < 0.12 ? 'idle' : this.speed > motion.pace * 1.55 ? 'run' : 'walk';
    this.npc.play({ clip, speed: clip === 'idle' ? undefined : Math.max(0.25, this.speed) }, 0.22);
    this.npc.position.set(this.place.x, 0, this.place.z);
    this.npc.update(seconds);
    this.ground.visit(this.place);
    this.aim();
    return true;
  }

  private aim(): void {
    const { camera, controls } = this.stage;
    const { height } = this.npc.dna.body;
    const distance = LAB.walk.distance * (0.45 + height / 3.2);
    const target = new THREE.Vector3(this.place.x, height * 0.86, this.place.z);
    // A little over one shoulder.
    target.x -= Math.cos(this.yaw) * 0.28;
    target.z += Math.sin(this.yaw) * 0.28;
    camera.position.set(
      target.x - Math.sin(this.yaw) * Math.cos(this.pitch) * distance,
      Math.max(0.2, target.y + Math.sin(this.pitch) * distance),
      target.z - Math.cos(this.yaw) * Math.cos(this.pitch) * distance
    );
    camera.lookAt(target);
    controls.target.copy(target);
    this.stage.coverWithShadow(new THREE.Vector3(this.place.x, 0, this.place.z), 14);
  }
}
