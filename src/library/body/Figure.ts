import type { Cover } from '../clothes/Cover';
import type { Vec3 } from '../vec';
import type { NpcDna } from '../NpcDna';
import { seedStream, type RandomStream } from '../random';
import { resolveHeadLandmarks } from './landmarks';
import { type Frame } from '../rig/Frame';
import type { NpcLevel } from '../rig/bones';
import type { HeadShape } from './HeadShape';
import { MeshDraft } from './MeshDraft';
import { Torso } from './Torso';

const FINENESS: Readonly<Record<NpcLevel, number>> = { near: 1, middle: 0.5, far: 0.26 };

/** One body in the making, and what everybody who adds to it needs to know. */
export class Figure {
  public readonly frame: Frame;
  public readonly torso: Torso;
  public readonly head: HeadShape;
  public finishGroom?:()=>void;
  public cover?: Cover;
  public readonly earBounds: { centre: Vec3; radius: number }[] = [];
  public readonly draft: MeshDraft;
  public readonly fineness: number;

  public constructor(public readonly dna: NpcDna, public readonly level: NpcLevel) {
    ({ frame: this.frame, head: this.head } = resolveHeadLandmarks(dna));
    this.draft = new MeshDraft(this.frame.rig.index);
    this.torso = new Torso(this.frame, dna);
    this.fineness = FINENESS[level];
  }

  public get near(): boolean {
    return this.level === 'near';
  }

  public get far(): boolean {
    return this.level === 'far';
  }

  /** How many quads a level spends where the nearest spends `full`. */
  public count(full: number, least = 3): number {
    return Math.max(least, Math.round(full * this.fineness));
  }

  /** Random numbers for one part, the same at every level. */
  public random(part: string): RandomStream {
    return seedStream(String(this.dna.seed), part);
  }
}
