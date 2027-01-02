import { gaits, actions, recovery } from '../../config/locomotion.generated.json';
import type { NpcDna } from '../NpcDna';
import { seedStream } from '../random';
import { clamp, smooth, lerp, type Vec3 } from '../vec';
import type { Side } from '../rig/Frame';
import { both, carrying, hanging, type FootAt, type Stance } from './Stance';
import { BALL, HEEL } from './gait';
import type { NpcClip } from './clips';

const rad = Math.PI / 180;
const tau = Math.PI * 2;
type Travel = 'walk' | 'run';
type Profile = Record<
  | 'cadence'
  | 'stride'
  | 'stance'
  | 'lift'
  | 'lean'
  | 'bob'
  | 'sway'
  | 'pelvis'
  | 'chest'
  | 'arm'
  | 'elbow'
  | 'lag'
  | 'elbowMs'
  | 'wristMs',
  number
>;
export class LocomotionProfile {
  private readonly scale: number;
  private readonly tempo: number;
  /** Laban Effort traits: weight [-1 light..1 heavy], flow [-1 bound..1 free]. */
  private readonly effortWeight: number;
  private readonly effortFlow: number;
  public readonly speeds;
  public readonly baked;
  public constructor(
    dna: NpcDna,
    private readonly leg: number
  ) {
    const { wear, manner } = dna;
    const load = clamp(
      0.55 * Number(wear.top === 'plate') +
        0.25 * Number(wear.top === 'mail') +
        0.2 * Number(wear.back === 'backpack') +
        0.12 * (Number(wear.left !== 'none') + Number(wear.right !== 'none'))
    );
    const strideStream = seedStream(dna.appearance!.identity!, 'realism.1.stride', 0);
    const style = strideStream.between(-1, 1);
    const effortStream = seedStream(dna.appearance!.identity!, 'realism.1.laban', 0);
    this.effortWeight = clamp(effortStream.between(-0.6, 0.6) + load * 0.5 + manner.crouch * 0.4, -1, 1);
    this.effortFlow = clamp(effortStream.between(-0.6, 0.6) + (manner.energy - 1) * 0.6 - load * 0.35, -1, 1);
    const q = leg / 0.809;
    this.scale = q * clamp((1 - 0.16 * manner.crouch - 0.08 * load) * (1 + 0.04 * style + 0.03 * this.effortFlow), 0.78, 1.06);
    this.tempo = (clamp(manner.energy, 0.72, 1.25) * (1 - 0.1 * load - 0.03 * this.effortWeight)) / Math.sqrt(q);
    const speed = (g: Profile) => (g.cadence * this.tempo * g.stride * this.scale) / 120;
    this.speeds = Object.freeze({
      slow: speed(gaits.slow),
      walk: speed(gaits.walk),
      run: speed(gaits.run),
      sprint: speed(gaits.sprint)
    });
    this.baked = Object.freeze({
      walk: this.sample('walk'),
      run: this.sample('run'),
      sprint: this.sample('run', this.speeds.sprint)
    });
  }

  public sample(clip: Travel, speed = this.speeds[clip]) {
    if (!Number.isFinite(speed) || speed < 0) throw new RangeError('Travel speed must be finite and nonnegative');
    const a = clip === 'walk' ? 'slow' : 'run',
      b = clip === 'walk' ? 'walk' : 'sprint';
    const mix = smooth(this.speeds[a], this.speeds[b], speed);
    const value = (k: keyof Profile) => {
      const base = lerp(gaits[a][k], gaits[b][k], mix);
      if (k === 'arm') return base * (1 + 0.12 * this.effortFlow);
      if (k === 'sway') return base * (1 + 0.14 * this.effortWeight);
      if (k === 'bob') return base * (1 + 0.1 * this.effortWeight);
      return base;
    };
    const reference = lerp(this.speeds[a], this.speeds[b], mix);
    const stance = value('stance');
    const stride = Math.min(
      this.scale * value('stride') * clamp(Math.sqrt(speed / reference), 0.25, 1.12),
      (1.1 * this.leg) / stance
    );
    return { clip, mix, stance, stride, rate: speed / stride, span: stride / this.leg, value };
  }
}

type Cycle = ReturnType<LocomotionProfile['sample']>;

function knot(rows: number[][], u: number, axis: number) {
  let i = 1;
  while (i < rows.length - 1 && rows[i]![0]! < u) i++;
  const a = rows[i - 1]!,
    b = rows[i]!;
  return lerp(a[axis]!, b[axis]!, smooth(a[0]!, b[0]!, u)) * rad;
}

function foot(g: Cycle, phase: number, hip: number): FootAt {
  const { clip, mix, stance: s, span, value } = g;
  const r = phase - Math.floor(phase);
  const walk = clip === 'walk';
  const angle = (t: number) =>
    rad *
    (walk
      ? -15 * smooth(0.18, 0, t) + 38 * smooth(0.58, 1, t)
      : lerp(-3 * smooth(0.12, 0, t) + 46 * smooth(0.44, 1, t), 2 + 3 * smooth(0.32, 0, t) + 48 * smooth(0.32, 1, t), mix));
  const u = clamp((r - s) / (1 - s));
  let z = (0.5 * s - r) * span + span * smooth(0, 1, u);
  let y = 0,
    pitch = angle(r / s);
  if (r >= s) {
    const weight = smooth(0, 0.54, u) * smooth(1, 0.58, u);
    const joint = (k: number) =>
      walk ? knot(recovery.walk, u, k) : lerp(knot(recovery.run, u, k), knot(recovery.sprint, u, k), mix);
    const upper = joint(1),
      lower = upper - joint(2);
    z = lerp(z, 0.5 * (Math.sin(upper) + Math.sin(lower)), weight);
    y = Math.max(value('lift') * Math.sin(Math.PI * u) ** 2, weight * (hip + 1 - 0.5 * (Math.cos(upper) + Math.cos(lower))));
    pitch = lerp(lerp(angle(1), angle(0), smooth(0, 1, u)), -joint(3), weight);
  }
  const pivot = pitch > 0 ? BALL : HEEL;
  const rise = pivot.z * Math.sin(pitch) + pivot.y * (1 - Math.cos(pitch));
  const advance = pivot.z * (1 - Math.cos(pitch)) - pivot.y * Math.sin(pitch);
  return { at: [0, y + rise, z + advance], pitch, out: 0 };
}

export function travel(g: Cycle, p: number, held: Readonly<Record<Side, boolean>>, acceleration: number): Stance {
  const { value, rate, stance } = g;
  const w = tau * p,
    swing = Math.cos(w),
    phase = w - Math.PI * stance;
  const yaw = rad * value('pelvis'),
    roll = -0.55 * yaw * Math.cos(phase);
  const turn = -rad * value('chest') * Math.cos(w - rad * value('lag'));
  const lean = rad * (value('lean') + clamp(2.2 * acceleration, -6, 9));
  const running = g.clip === 'run';
  const hip = (running ? -0.145 : -0.045) + value('bob') * Math.cos(2 * phase) * (running ? -1 : 1);
  const feet = both((side) => foot(g, p + (side === 'Right' ? 0.5 : 0), hip));
  return {
    hip: [value('sway') * Math.cos(phase), hip, 0],
    hipTurn: [lean * 0.4, -yaw * swing, roll],
    chest: [lean, turn, -0.55 * roll],
    head: [0.1 * lean, 0.15 * turn, -0.066 * roll],
    feet,
    wind: (running ? 0.75 : 0.22) + 0.05 * Math.sin(2 * w),
    arms: both((side) => {
      const a = w + (side === 'Left' ? 0 : Math.PI),
        amp = rad * value('arm');
      const forward = -amp * Math.cos(a);
      if (held[side]) return carrying(0.12 * forward);
      const delayed = (ms: number) => Math.sin(a - (tau * rate * ms) / 1000);
      const elbow = rad * value('elbow') + 0.16 * amp * delayed(value('elbowMs'));
      const axis = forward + elbow * 0.47;
      const pole: Vec3 = [0.18, -Math.sin(axis), -Math.cos(axis)];
      return {
        ...hanging(forward, running ? 0.12 : 0.07, elbow, running ? 0.75 : 0.32),
        pole,
        wrist: 0.12 * amp * delayed(value('wristMs'))
      };
    })
  };
}

export function stationary(
  clip: Exclude<NpcClip, Travel | 'hurt' | 'fall'>,
  base: Stance,
  neutral: Stance,
  mean: number,
  width: number,
  lean: number
): Stance {
  const target = actions[clip];
  return {
    ...base,
    feet: neutral.feet,
    hip: [width < 1e-5 ? 0 : ((base.hip[0] - mean) * target[1]!) / width, base.hip[1], base.hip[2]],
    chest: [base.chest[0] - lean + target[0]! * rad, base.chest[1], base.chest[2]]
  };
}
