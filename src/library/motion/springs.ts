import type { Rig } from '../rig/Rig';
import { add, along, clamp, conjugate, cross, dot, length, multiply, normalize, rotate, scale, sub, type Quat, type Vec3 } from '../vec';

/** How a row of bones swings after what it hangs on. */
export interface SpringOptions {
  /** Pull back to where the movement wants it, a second. High is stiff. */
  readonly frequency?:number;
  readonly stiffness: number;
  /** Speed lost, a second. */
  readonly drag: number;
  /** Farthest a bone may turn from where the movement wants it, in radians. */
  readonly limit: number;
}

/** From the space of the body to the world: where it stands and how it is turned. */
export interface Stand {
  readonly at: Vec3;
  readonly turn: Quat;
}

export interface Placed {
  readonly at: Vec3;
  readonly turn: Quat;
}

const STEP = 1 / 90;
/** Whoever is moved farther than this in a frame was set down elsewhere, and nothing swings. */
const JUMP = 1;

/** The turn that takes one direction to another the short way. */
function between(from: Vec3, to: Vec3): Quat {
  const w = 1 + dot(from, to);
  if (w < 1e-5) return [1, 0, 0, 0];
  const [x, y, z] = cross(from, to);
  const l = Math.hypot(x, y, z, w);
  return [x / l, y / l, z / l, w / l];
}

/** A row of bones whose ends lag behind and swing past: cloaks, tails. The movement is where they come to rest. */
export class SpringChain {
  private readonly bones: readonly number[];
  private readonly tips: readonly Vec3[];
  private now: Vec3[] | null = null;
  private before: Vec3[] = [];

  /** `end` is where the last bone ends, in the space of the body at rest. */
  public constructor(private readonly rig: Rig, joints: readonly Vec3[], names: readonly string[], end: Vec3, private readonly options: SpringOptions) {
    this.bones = names.map((name) => rig.index(name));
    this.tips = this.bones.map((bone, i) => sub(joints[this.bones[i + 1]!] ?? end, joints[bone]!));
  }

  public reset(): void {
    this.now = null;
  }

  /** Changes the turns of its bones in a pose. `placed` is where the movement has all bones, in the space of the body. */
  public swing(turns: Float32Array, placed: readonly Placed[], stand: Stand, seconds: number): void {
    const { stiffness, drag, limit } = this.options;
    const targets: Vec3[] = this.bones.map((bone, i) => {
      const { at, turn } = placed[bone]!;
      return add(stand.at, rotate(stand.turn, add(at, rotate(turn, this.tips[i]!))));
    });
    const interval=this.options.frequency?1/120:STEP;
    if (!this.now || (this.options.frequency && (seconds>6*interval || seconds<0)) || length(sub(this.now[0]!, targets[0]!)) > JUMP) {
      this.now = [...targets];
      this.before = [...targets];
      return;
    }
    const steps = clamp(Math.ceil(seconds / interval), 0, 6);
    const dt = steps > 0 ? Math.min(seconds, 6 * interval) / steps : 0;
    const root = add(stand.at, rotate(stand.turn, placed[this.bones[0]!]!.at));
    for (let step = 0; step < steps; step += 1) {
      let head = root;
      this.now = this.now.map((tip, i) => {
        const speed = scale(sub(tip, this.before[i]!),this.options.frequency?1-drag*dt:Math.exp(-drag*dt));
        const pull = scale(sub(targets[i]!, tip), this.options.frequency?stiffness*dt*dt:1 - Math.exp(-stiffness * dt * dt * 60));
        const free = add(add(tip, speed), pull);
        this.before[i] = tip;
        const next = along(head, normalize(sub(free, head)), length(this.tips[i]!));
        head = next;
        return next;
      });
    }
    this.turn(turns, placed, stand, root, limit);
  }

  private turn(turns: Float32Array, placed: readonly Placed[], stand: Stand, root: Vec3, limit: number): void {
    const back = conjugate(stand.turn);
    let head = root;
    let above = placed[this.rig.parents[this.bones[0]!]!]!.turn;
    this.bones.forEach((bone, i) => {
      const { turn } = placed[bone]!;
      const wanted = normalize(rotate(turn, this.tips[i]!));
      let way = normalize(rotate(back, sub(this.now![i]!, head)));
      const off = Math.acos(clamp(dot(wanted, way), -1, 1));
      if (off > limit) {
        const t = limit / off;
        way = normalize([0, 1, 2].map((k) => wanted[k]! * (1 - t) + way[k]! * t) as unknown as Vec3);
        this.now![i] = along(head, rotate(stand.turn, way), length(this.tips[i]!));
      }
      const own = multiply(between(wanted, way), turn);
      turns.set(multiply(conjugate(above), own), bone * 4);
      above = own;
      head = this.now![i]!;
    });
  }
}
