import * as THREE from 'three/webgpu';
import type { Playing } from '../app/Project';
import { resolveNpc, type NpcDna, type NpcLevel, type NpcMesh, type NpcRecipe } from '../library/index';
import { NpcObject, type NpcBuilder } from '../library/three/index';
import type { LabStage } from './LabStage';

/** What the shape follows from. Colours and wear are only repainted. */
export const shapeKey = ({ palette, cloth, skin, ...shape }: NpcDna, level: NpcLevel): string => JSON.stringify([shape, level]);

/** Turns to the camera only as far as a neck goes. */
export function gazeAt(npc: THREE.Object3D, height: number, eye: THREE.Vector3): readonly [number, number] {
  const to = npc.worldToLocal(eye.clone());
  const turn = Math.atan2(to.x, to.z);
  if (Math.abs(turn) > 1.9) return [0, 0];
  return [turn, Math.atan2(to.y - height * 0.93, Math.hypot(to.x, to.z))];
}

/** Has a person do what the project says. Walking happens on the spot, as on a treadmill. */
export function conduct(npc: NpcObject, playing: Playing, seconds: number, eye: THREE.Vector3): void {
  if (playing.still) {
    npc.hold(playing.clip, playing.moment);
    return;
  }
  const { motion } = npc;
  const pace = playing.clip === 'run' ? motion.runPace : motion.pace;
  npc.play({ clip: playing.clip, speed: pace * playing.speed, gaze: playing.watch ? gazeAt(npc, npc.dna.body.height, eye) : undefined });
  npc.update(playing.clip === 'walk' || playing.clip === 'run' ? seconds : seconds * playing.speed);
}

/** One person on stage. */
export class PersonScene {
  public npc: NpcObject | null = null;
  public mesh: NpcMesh | null = null;
  public buildMs = 0;
  private key = '';
  private order = 0;
  private playing: Playing | null = null;
  private visible = false;

  public constructor(private readonly stage: LabStage, private readonly builder: NpcBuilder) {
    stage.tasks.add((seconds) => this.step(seconds));
  }

  /** False when a newer order overtook this one. */
  public async show(recipe: NpcRecipe, level: NpcLevel): Promise<boolean> {
    const order = (this.order += 1);
    const dna = resolveNpc(recipe);
    const key = shapeKey(dna, level);
    if (key === this.key && this.npc) {
      this.npc.repaint(dna);
      this.stage.invalidate();
      return true;
    }
    const started = performance.now();
    const { mesh } = await this.builder.mesh(recipe, level);
    if (order !== this.order) return false;
    this.buildMs = performance.now() - started;
    const next = new NpcObject(dna, mesh);
    next.visible = this.visible;
    if (this.npc) {
      next.position.copy(this.npc.position);
      next.rotation.copy(this.npc.rotation);
      this.npc.dispose();
    }
    this.npc = next;
    this.mesh = mesh;
    this.key = key;
    this.stage.scene.add(next);
    this.step(0);
    this.stage.invalidate();
    return true;
  }

  public setPlaying(playing: Playing): void {
    this.playing = playing;
    this.stage.invalidate();
  }

  public setVisible(visible: boolean): void {
    this.visible = visible;
    if (this.npc) this.npc.visible = visible;
  }

  /** A box round the person as they stand, whatever they carry aside. */
  public box(): THREE.Box3 {
    const height = this.npc?.dna.body.height ?? 1.75;
    return new THREE.Box3(new THREE.Vector3(-height * 0.24, 0, -height * 0.14), new THREE.Vector3(height * 0.24, height * 1.04, height * 0.14));
  }

  /** From the chest up. */
  public faceBox(): THREE.Box3 {
    const { height, head } = this.npc?.dna.body ?? { height: 1.75, head: 1 };
    const tall = 0.144 * height * head;
    const bent = (this.npc?.dna.manner.crouch ?? 0) * 0.17 * height;
    return new THREE.Box3(new THREE.Vector3(-tall * 0.6, height - tall * 1.5 - bent, -tall * 0.4), new THREE.Vector3(tall * 0.6, height + tall * 0.15 - bent, tall * 0.5));
  }

  private step(seconds: number): boolean {
    if (!this.visible || !this.npc || !this.playing) return false;
    conduct(this.npc, this.playing, seconds, this.stage.camera.position);
    return !this.playing.still;
  }
}
