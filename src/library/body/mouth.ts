import { boneIndex } from '../rig/bones';
import type { Figure } from './Figure';
import type { Weights } from './MeshDraft';
import { clamp, mix3, type Vec3 } from '../vec';

const upper: Weights = [['Head', 1]];
const lower: Weights = [['Jaw', 1]];

/** Replace one row of skin cells with a continuous folded lining, using the original seam positions. */
export function openMouth({ head, draft, frame }: Figure, cols: number, rows: number): void {
  const { mouthHalf, mouthY } = head.marks;
  const stride = cols + 1;
  const mid = cols / 2;
  const point = (i: number): Vec3 => [draft.position[i*3]!, draft.position[i*3+1]!, draft.position[i*3+2]!];
  let bottom = mid;
  while (bottom + stride < rows * stride && head.local(point(bottom + stride))[1] < mouthY) bottom += stride;
  let half = 1;
  while (half < mid / 2 && head.local(point(bottom + half))[0] < mouthHalf) half++;
  const start = bottom - half;
  const width = 2 * half;
  const inside = (i: number) => i >= start && i <= start + width || i >= start + stride && i <= start + stride + width;
  let write = 0;
  for (let i = 0; i < draft.index.length; i += 3) {
    const a = draft.index[i]!, b = draft.index[i+1]!, c = draft.index[i+2]!;
    if (inside(a) && inside(b) && inside(c)) continue;
    draft.index[write++] = a;
    draft.index[write++] = b;
    draft.index[write++] = c;
  }
  draft.index.length = write;
  const jawAt = (id: number): number => {
    const jaw = draft.skinWeight[id*4]! * Number(draft.skinIndex[id*4] === boneIndex('Jaw')) + draft.skinWeight[id*4+1]! * Number(draft.skinIndex[id*4+1] === boneIndex('Jaw'));
    return jaw;
  };
  const lip = (u: number, top: boolean, t: number) => {
    const i = start + Math.round(u * width);
    const id = top ? i + stride : i;
    const edge = point(id);
    const span = Math.sin(Math.PI * u);
    const centre = mix3(point(i), point(i + stride), 0.5);
    const sign = top ? 1 : -1;
    const end = head.world([head.local(centre)[0], mouthY, 0.334 - 0.045 * (1 - span)]);
    const target = mix3(centre, end, clamp(span * 3));
    const p = mix3(edge, target, t);
    const roll = Math.sin(Math.PI * t) * span * frame.headHeight;
    const corner = (jawAt(i)+jawAt(i+stride))*0.5;
    const blend = clamp(3*span);
    const jaw = (1-t)*jawAt(id) + t*(corner*(1-blend) + (top ? 0 : blend));
    const w: Weights = [['Jaw',jaw], ['Head',1-jaw]];
    return { p: [p[0], p[1] + sign * roll * 0.004, p[2] + roll * 0.012] as Vec3,
      w, flush: 0.93, shade: 0.96 - t * t * 0.23 };
  };
  draft.role = 'lip';
  for (const top of [true, false]) {
    // Both run upward, so they look out of the face without a point inside: the lower one rolls away from any.
    draft.grid({ zone: 'skin', cols: width, rows: 4 }, (u,v) => lip(u, top, top ? 1-v : v));
  }
  draft.role = 'mouth';
  draft.grid({ zone: 'dark', cols: width, rows: 6, inside: frame.headCentre }, (u,v) => {
    const p = mix3(lip(u,false,1).p, lip(u,true,1).p, v);
    const depth = frame.headHeight*Math.sin(Math.PI*u)*Math.sin(Math.PI*v);
    return { p:[p[0],p[1]+(v-0.5)*depth*0.12,p[2]-depth*0.103], w:lip(u,v>=0.5,1).w, shade:0.46 };
  });
  draft.role = 'teeth';
  for (const top of [false, true]) {
    draft.grid({ zone: 'eye', cols: width, rows: 2, inside: frame.headCentre }, (u,v) => {
      const x = 2*u-1;
      return { p: head.world([mouthHalf * x * 0.76, mouthY + (top ? 0.024 : -0.024) + (v-0.5)*0.041, 0.288 - x*x*0.036 + Math.sin(Math.PI*v)*0.004]), w: top ? upper : lower, shade: 0.54 - x*x*0.17 };
    });
  }
  draft.role = 'mouth';
  draft.grid({ zone: 'skin', cols: width, rows: 3, inside: frame.headCentre }, (u,v) => {
    const x = 2*u-1;
    return { p: head.world([mouthHalf*x*0.6, mouthY-0.019 + (1-x*x)*0.012 + v*0.01, 0.273-v*0.056]), w: lower, flush: 1, shade: 0.33 };
  });
}
