import * as THREE from 'three/webgpu';
import type { Place } from '../app/lineup';
import type { Playing } from '../app/Project';
import { resolveNpc } from '../library/index';
import type { NpcBuilder, NpcObject } from '../library/three/index';
import type { LabStage } from './LabStage';
import { conduct, shapeKey } from './PersonScene';

const SPACE = 1.02;

/** Several people side by side. */
export class LineupScene {
  private people: { readonly key: string; readonly npc: NpcObject }[] = [];
  private playing: Playing | null = null;
  private visible = false;
  private order = 0;

  public constructor(private readonly stage: LabStage, private readonly builder: NpcBuilder) {
    stage.tasks.add((seconds) => this.step(seconds));
  }

  public get count(): number {
    return this.people.length;
  }

  public async show(places: readonly Place[]): Promise<boolean> {
    const order = (this.order += 1);
    const kept = [...this.people];
    const next = await Promise.all(places.map(async ({ recipe, level }) => {
      const dna = resolveNpc(recipe);
      const key = shapeKey(dna, level);
      const same = kept.findIndex((entry) => entry.key === key);
      const [had] = same >= 0 ? kept.splice(same, 1) : [];
      if (had) {
        had.npc.repaint(dna);
        return had;
      }
      return { key, npc: await this.builder.build(recipe, { level }) };
    }));
    if (order !== this.order) {
      for (const entry of next) if (!this.people.includes(entry)) entry.npc.dispose();
      return false;
    }
    for (const entry of this.people) if (!next.includes(entry)) entry.npc.dispose();
    this.people = next;
    next.forEach(({ npc }, i) => {
      npc.position.set((i - (next.length - 1) / 2) * SPACE, 0, 0);
      npc.visible = this.visible;
      this.stage.scene.add(npc);
    });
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
    for (const { npc } of this.people) npc.visible = visible;
  }

  public box(): THREE.Box3 {
    const half = (this.people.length * SPACE) / 2;
    const tall = Math.max(1.2, ...this.people.map(({ npc }) => npc.dna.body.height));
    return new THREE.Box3(new THREE.Vector3(-half, 0, -0.25), new THREE.Vector3(half, tall * 1.04, 0.25));
  }

  private step(seconds: number): boolean {
    if (!this.visible || !this.playing) return false;
    for (const { npc } of this.people) conduct(npc, this.playing, seconds, this.stage.camera.position);
    return !this.playing.still && this.people.length > 0;
  }
}
