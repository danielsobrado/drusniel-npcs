import * as THREE from 'three/webgpu';
import type { Place } from '../app/lineup';
import type { Playing } from '../app/Project';
import { isCreature, resolveBeing } from '../library/index';
import { CreatureObject, NpcObject, type NpcBuilder } from '../library/three/index';
import { conductCreature, creatureKey } from './CreatureScene';
import type { LabStage } from './LabStage';
import { conduct, shapeKey } from './PersonScene';

/** Metres from one person to the next. Creatures stand as far apart as they are long. */
const SPACE = 1.02;

type Being = NpcObject | CreatureObject;
/** Half the room somebody takes, side on. */
const roomOf = (being: Being): number => (being instanceof CreatureObject ? being.dna.body.height * (being.dna.body.length * 0.5 + 0.38 + Math.min(1, being.dna.body.tail) * 0.25) + 0.15 : SPACE / 2);

/** Several people side by side. */
export class LineupScene {
  private people: { readonly key: string; readonly npc: Being }[] = [];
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
      const dna = resolveBeing(recipe);
      const key = isCreature(dna) ? creatureKey(dna, level) : shapeKey(dna, level);
      const same = kept.findIndex((entry) => entry.key === key);
      const [had] = same >= 0 ? kept.splice(same, 1) : [];
      if (had) {
        // The same key is only ever had by the same sort of body.
        (had.npc.repaint as (to: typeof dna) => void).call(had.npc, dna);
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
    const rooms = next.map(({ npc }) => roomOf(npc));
    let x = -rooms.reduce((sum, room) => sum + room, 0);
    next.forEach(({ npc }, i) => {
      npc.position.set(x + rooms[i]!, 0, 0);
      npc.rotation.y = npc instanceof CreatureObject ? 1.15 : 0;
      x += rooms[i]! * 2;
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
    const half = this.people.reduce((sum, { npc }) => sum + roomOf(npc), 0);
    const tall = Math.max(1.2, ...this.people.map(({ npc }) => npc.dna.body.height * (npc instanceof CreatureObject ? 1.35 : 1)));
    return new THREE.Box3(new THREE.Vector3(-half, 0, -0.25), new THREE.Vector3(half, tall * 1.04, 0.25));
  }

  private step(seconds: number): boolean {
    if (!this.visible || !this.playing) return false;
    for (const { npc } of this.people) (npc instanceof CreatureObject ? conductCreature(npc, this.playing, seconds, this.stage.camera.position) : conduct(npc, this.playing, seconds, this.stage.camera.position));
    return !this.playing.still && this.people.length > 0;
  }
}
