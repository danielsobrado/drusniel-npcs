import { materialPreview, motionPreview } from './materialPreview';
import * as THREE from 'three/webgpu';
import type { Playing, Stress } from '../app/Project';
import { resolveNpc, shapeKey, type NpcLevel, type NpcMesh, type NpcRecipe, type Strain } from '../library/index';
import { NpcObject, type NpcBuilder } from '../library/three/index';
import type { LabStage } from './LabStage';
import { Anvil } from './Anvil';
import { BodyOverlay } from './BodyOverlay';
import { strain, strainNow } from './stressPoses';

export type Framing = 'whole' | 'portrait' | 'face' | 'back' | 'feet';

/** Turns to the camera only as far as a neck goes. */
export function gazeAt(npc: THREE.Object3D, height: number, eye: THREE.Vector3): readonly [number, number] {
  const to = npc.worldToLocal(eye.clone());
  const turn = Math.atan2(to.x, to.z);
  if (Math.abs(turn) > 1.9) return [0, 0];
  return [turn, Math.atan2(to.y - height * 0.93, Math.hypot(to.x, to.z))];
}

/** Has a person do what the project says. Walking happens on the spot, as on a treadmill. */
export function conduct(npc: NpcObject, playing: Playing, seconds: number, eye: THREE.Vector3): void {
  if (npc.motion.locomotion && typeof location!=='undefined') {
    const { gait, rate } = motionPreview(location.search);
    seconds *= rate;
    if (gait) {
      const clip = gait==='slow' || gait==='walk' ? 'walk' : 'run';
      playing={...playing,clip,speed:npc.motion.locomotion.speeds[gait]/npc.motion.locomotion.speeds[clip]};
    }
  }
  if (playing.still) {
    npc.play({ clip: playing.clip, mood: { name: playing.mood, strength: playing.moodStrength } });
    npc.hold(playing.clip, playing.moment);
    return;
  }
  const { motion } = npc;
  const pace = playing.clip === 'run' ? motion.runPace : motion.pace;
  npc.play({ clip: playing.clip, mood: { name: playing.mood, strength: playing.moodStrength }, speed: pace * playing.speed, gaze: playing.watch ? gazeAt(npc, npc.dna.body.height, eye) : undefined });
  npc.update(playing.clip === 'walk' || playing.clip === 'run' ? seconds : seconds * playing.speed);
}

/** One person on stage. */
export class PersonScene {
  public npc: NpcObject | null = null;
  public mesh: NpcMesh | null = null;
  public buildMs = 0;
  private readonly anvil = new Anvil();
  private key = '';
  private order = 0;
  private building = new AbortController();
  private playing: Playing | null = null;
  private stress: Stress = 'none';
  private visible = false;

  public constructor(private readonly stage: LabStage, private readonly builder: NpcBuilder) {
    stage.tasks.add((seconds) => this.step(seconds));
  }

  /** False when a newer order overtook this one. */
  public async show(recipe: NpcRecipe, level: NpcLevel): Promise<boolean> {
    const lock = new URLSearchParams(location.search).get('materialLevel');
    if (lock === 'near' || lock === 'middle' || lock === 'far') level = lock;
    const dialogue=recipe.revision===4 && new URLSearchParams(location.search).get('detail')==='dialogue';
    if (dialogue && lock && lock!=='near') throw new Error('Dialogue requires near detail.');
    if (dialogue) level='near';
    const order = (this.order += 1);
    this.building.abort();
    const { signal } = (this.building = new AbortController());
    const dna = resolveNpc(recipe);
    const key = `${dialogue} ${level} ${shapeKey(dna)}`;
    if (key === this.key && this.npc) {
      this.npc.repaint(dna);
      this.stage.invalidate();
      return true;
    }
    const started = performance.now();
    const built = await this.builder.mesh(recipe, level, { priority: 'edit', signal, dialogue }).catch((error: unknown) => {
      if (signal.aborted) return null;
      throw error;
    });
    if (!built || order !== this.order) return false;
    const { mesh } = built;
    this.buildMs = performance.now() - started;
    const next = new NpcObject(dna, mesh, materialPreview(this.stage));
    // A skeleton of another size needs a pipeline of its own: nobody is shown before theirs is there.
    if (next.bones.length !== this.npc?.bones.length) {
      next.updateMatrixWorld(true);
      await this.stage.renderer.compileAsync(next, this.stage.camera, this.stage.scene);
      if (order !== this.order) {
        next.dispose();
        return false;
      }
    }
    next.visible = this.visible;
    if (this.npc) {
      next.position.copy(this.npc.position);
      next.rotation.copy(this.npc.rotation);
      this.npc.dispose();
    }
    this.anvil.removeFromParent();
    if (dna.appearance && dna.wear.right === 'hammer') {
      this.anvil.fit(dna);
      next.add(this.anvil);
    }
    this.npc = next;
    this.mesh = mesh;
    this.key = key;
    this.stage.scene.add(next);
    this.step(0);
    this.stage.invalidate();
    return true;
  }

  /**
   * Readies what a first drag needs, unseen: the lighter body and the glow on either. Each number of bones is a
   * pipeline of its own, and compiled in the middle of a drag it would stop the picture for a second.
   */
  public async warm(recipe: NpcRecipe): Promise<void> {
    const { renderer, scene, camera } = this.stage;
    for (const level of ['near', 'middle'] as const) {
      const npc = await this.builder.build(recipe, { ...materialPreview(this.stage), level, priority: 'warm' });
      const overlay = new BodyOverlay(npc, false);
      const [zone] = overlay.zones.zones;
      overlay.show('chosen', zone ?? null);
      overlay.show('hover', zone ?? null);
      npc.updateMatrixWorld(true);
      await renderer.compileAsync(npc, camera, scene);
      // The shadow is another pipeline. Under the ground, nobody sees who throws it.
      npc.position.y = -6;
      scene.add(npc);
      this.stage.invalidate();
      await new Promise((resolve) => setTimeout(resolve, 60));
      overlay.dispose();
      npc.dispose();
    }
    this.stage.invalidate();
  }

  public setPlaying(playing: Playing, stress: Stress = 'none'): void {
    this.playing = playing;
    this.stress = stress;
    this.stage.invalidate();
  }

  /** What the hard pose does to the body, or nothing when there is none. */
  public strained(): Strain | null {
    if (this.stress === 'none' || !this.npc || !this.mesh) return null;
    this.step(0);
    return strainNow(this.npc, this.mesh);
  }

  public setVisible(visible: boolean): void {
    this.visible = visible;
    if (this.npc) this.npc.visible = visible;
  }

  /** A box round the person as they stand, whatever they carry aside. */
  public box(): THREE.Box3 {
    const height = this.npc?.dna.body.height ?? 1.75;
    return new THREE.Box3(new THREE.Vector3(-height * 0.24, 0, -height * 0.14), new THREE.Vector3(height * 0.24, height * (this.stress === 'reach' ? 1.26 : 1.04), height * 0.14));
  }

  /** What a named framing shows. */
  public boxOf(framing: Framing): THREE.Box3 {
    if (framing === 'face') return this.faceBox();
    const box = this.box();
    const { height } = this.npc?.dna.body ?? { height: 1.75 };
    const bent = (this.npc?.dna.manner.crouch ?? 0) * 0.17 * height;
    if (framing === 'portrait') box.set(new THREE.Vector3(-height * 0.13, height * 0.6 - bent, -0.1), new THREE.Vector3(height * 0.13, height * 1.02 - bent, 0.1));
    if (framing === 'feet') box.max.y = height * 0.3;
    return box;
  }

  /** The head alone. */
  public faceBox(): THREE.Box3 {
    const { height, head } = this.npc?.dna.body ?? { height: 1.75, head: 1 };
    const tall = 0.144 * height * head;
    const bent = (this.npc?.dna.manner.crouch ?? 0) * 0.17 * height;
    return new THREE.Box3(new THREE.Vector3(-tall * 0.6, height - tall * 1.5 - bent, -tall * 0.4), new THREE.Vector3(tall * 0.6, height + tall * 0.15 - bent, tall * 0.5));
  }

  private step(seconds: number): boolean {
    if (!this.visible || !this.npc || !this.playing) return false;
    this.anvil.visible = this.stress === 'none' && this.playing.clip === 'hammer';
    if (this.stress !== 'none') {
      this.npc.play({clip:'idle'});
      this.npc.hold('idle', 0);
      strain(this.npc, this.stress);
      return false;
    }
    conduct(this.npc, this.playing, seconds, this.stage.camera.position);
    return !this.playing.still;
  }
}
