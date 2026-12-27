import * as THREE from 'three/webgpu';
import type { Playing } from '../app/Project';
import { CREATURES, resolveCreature, shapeKey, skeletonOf, type CreatureDna, type CreatureRecipe, type NpcLevel, type NpcMesh } from '../library/index';
import { CreatureObject, type NpcBuilder } from '../library/three/index';
import type { LabStage } from './LabStage';
import { gazeAt, type Framing } from './PersonScene';

const headY = (dna: CreatureDna): number => {
  const { rig, joints } = skeletonOf(dna);
  return joints[rig.index('Head')]![1];
};

/** Has a creature do what the project says. */
export function conductCreature(creature: CreatureObject, { creatureClip: wanted, still, moment, speed, watch }: Playing, seconds: number, eye: THREE.Vector3): void {
  const { motion, dna } = creature;
  const clip = motion.clips.includes(wanted) ? wanted : 'idle';
  if (still) {
    creature.hold(clip, moment);
    return;
  }
  const calm = clip !== 'eat' && clip !== 'attack';
  creature.play({ clip, speed: (clip === 'run' ? motion.runPace : motion.pace) * speed, gaze: watch && calm ? gazeAt(creature, headY(dna) / 0.93, eye) : undefined });
  creature.update(clip === 'walk' || clip === 'run' ? seconds : seconds * speed);
}

/** One animal or monster on stage. */
export class CreatureScene {
  public creature: CreatureObject | null = null;
  public mesh: NpcMesh | null = null;
  public buildMs = 0;
  private key = '';
  private order = 0;
  private building = new AbortController();
  private playing: Playing | null = null;
  private visible = false;

  public constructor(private readonly stage: LabStage, private readonly builder: NpcBuilder) {
    stage.tasks.add((seconds) => this.step(seconds));
  }

  /** False when a newer order overtook this one. */
  public async show(recipe: CreatureRecipe, level: NpcLevel): Promise<boolean> {
    const order = (this.order += 1);
    const dna = resolveCreature(recipe);
    this.building.abort();
    const { signal } = (this.building = new AbortController());
    const key = `${level} ${shapeKey(dna)}`;
    if (key === this.key && this.creature) {
      this.creature.repaint(dna);
      this.stage.invalidate();
      return true;
    }
    const started = performance.now();
    const built = await this.builder.mesh(recipe, level, { priority: 'edit', signal }).catch((error: unknown) => {
      if (signal.aborted) return null;
      throw error;
    });
    if (!built || order !== this.order) return false;
    const { mesh } = built;
    this.buildMs = performance.now() - started;
    this.creature?.dispose();
    this.creature = new CreatureObject(dna, mesh);
    this.creature.visible = this.visible;
    this.mesh = mesh;
    this.key = key;
    this.stage.scene.add(this.creature);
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
    if (this.creature) this.creature.visible = visible;
  }

  public get label(): string {
    return this.creature ? CREATURES[this.creature.dna.kind].label : '';
  }

  /** A box round the creature, or round its head. */
  public boxOf(framing: Framing): THREE.Box3 {
    const { creature } = this;
    if (!creature) return new THREE.Box3(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1, 0.5));
    const { dna } = creature;
    const { rig, joints } = skeletonOf(dna);
    const { height, head, length, tail, wings } = dna.body;
    const [x, y, z] = joints[rig.index('Head')]!;
    if (framing === 'face' || framing === 'portrait') {
      const half = height * head * (framing === 'face' ? 0.62 : 1.1);
      const middle = new THREE.Vector3(x, y - height * head * 0.1, z + height * head * 0.4);
      return new THREE.Box3().setFromCenterAndSize(middle, new THREE.Vector3(half, half * 1.7, half * 2));
    }
    const flying = this.playing?.creatureClip === 'fly' && wings > 0;
    const side = flying ? wings * height * 0.9 : height * 0.3;
    const up = flying ? height * 1.5 : 0;
    return new THREE.Box3(new THREE.Vector3(-side, up * 0.6, -height * (length * 0.6 + Math.min(0.9, tail) * 0.55)), new THREE.Vector3(side, Math.max(y + height * head * 0.75, height) + up, z + height * head * 0.6));
  }

  private step(seconds: number): boolean {
    if (!this.visible || !this.creature || !this.playing) return false;
    conductCreature(this.creature, this.playing, seconds, this.stage.camera.position);
    return !this.playing.still;
  }
}
