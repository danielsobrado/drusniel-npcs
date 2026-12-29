import type { NpcMood } from '../body/faceField';
import { WIDEST, type FaceMoves } from './moves';
import { boneIndex } from '../rig/bones';
import { clamp, rotate } from '../vec';
import type { MotionState, NpcMotion } from '../motion/NpcMotion';
import { speech } from './speech';

/** Sample the same time and head-relative eye turn as the body without advancing either clock. */
export function performanceOf(id: string, motion: NpcMotion, state: MotionState): FaceMoves {
  const { turns } = motion.at(state);
  const at = boneIndex('LeftEye') * 4;
  const [lx, ly, lz] = rotate([turns[at]!, turns[at + 1]!, turns[at + 2]!, turns[at + 3]!], [0, 0, 1]);
  const right=boneIndex('RightEye')*4;
  const [rx,ry,rz]=motion.locomotion?rotate([turns[right]!,turns[right+1]!,turns[right+2]!,turns[right+3]!],[0,0,1]):[lx,ly,lz];
  const [x,y,z]=[lx+rx,ly+ry,lz+rz];
  const talking = state.speaking ?? state.clip === 'talk';
  const mouth = talking ? speech(id, state.time) : undefined;
  const weight = (name: NpcMood) => clamp(state.moods?.get(name) ?? 0);
  const jaw = boneIndex('Jaw') * 4;
  const aperture = 2 * Math.atan2(turns[jaw]!, turns[jaw + 3]!) / WIDEST;
  return {
    gaze: [Math.atan2(x, z), Math.atan2(y, Math.hypot(x, z))],
    blink: motion.closure(state.time, undefined),
    open: clamp(state.aperture === undefined && mouth ? mouth.open : aperture),
    round: Math.max(mouth?.round ?? 0, weight('round')),
    wide: Math.max(mouth?.wide ?? 0, weight('wide')),
    smile: weight('smile'), sad: weight('sad'), angry: weight('angry'),
    surprised: weight('surprised'), pained: weight('pained')
  };
}
