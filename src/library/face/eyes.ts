import { eyes, moods } from '../../config/face-motion.generated.json';
import { add, axisAngle, clamp, lerp, mix3, multiply, rotate, smooth, sub, type Vec3 } from '../vec';
import type { FaceForm } from './FaceForm';
import type { LidRings } from './faceNet';
import type { FaceMoves } from './moves';
import type { Net } from './Net';

type Mood = keyof typeof moods;
const expressions = Object.keys(moods) as Mood[];

function expression(moves: FaceMoves) {
  let inner = 0, outer = 0, pinch = 0, closure = 0, total = 0;
  for (const name of expressions) {
    const share = clamp(moves[name] ?? 0);
    const pose = moods[name];
    total += share;
    inner += share * pose.inner;
    outer += share * pose.outer;
    pinch += share * pose.pinch;
    closure += share * pose.closure;
  }
  const weight = 1 / Math.max(1, total);
  return { inner: inner * weight, outer: outer * weight, pinch: pinch * weight,
    closure: lerp(closure * weight, 1, clamp(moves.blink ?? 0)) };
}

function sight(globe: Vec3, { target, gaze = [0, 0] }: FaceMoves) {
  let [yaw, pitch] = gaze;
  if (target) {
    const [x, y, z] = sub(target, globe);
    const forward = Math.max(eyes.closest, z);
    yaw = Math.atan2(x, forward);
    pitch = Math.atan2(y, Math.hypot(x, forward));
  }
  yaw = clamp(yaw, -eyes.yaw, eyes.yaw);
  pitch = clamp(pitch, -eyes.pitch, eyes.pitch);
  const turn = multiply(axisAngle([0, 1, 0], yaw), axisAngle([1, 0, 0], -pitch));
  return { pitch, rotatePoint: (p: Vec3) => add(globe, rotate(turn, sub(p, globe))) };
}

/** Lift the ridge and forehead together, fading to zero at the eyelid. */
function brows({ anatomy: { brow, eye } }: FaceForm, { inner, outer, pinch }: ReturnType<typeof expression>, net: Net): void {
  if (!inner && !outer && !pinch) return;
  const [cx, cy, cz] = eye.at;
  net.move((p) => {
    const [x, y, z] = p;
    const s = (Math.abs(x) - cx) / eye.long;
    if (y <= cy || z < cz * 0.5 || Math.abs(s) > 2) return p;
    const inside = smooth(0.9, -0.85, s);
    const centre = brow.y - brow.drop * inside;
    const reach = 1 - smooth(0, brow.thick * 2.6, Math.abs(y - centre));
    const weight = reach * smooth(cy + eye.open, centre, y) * smooth(2, 1, Math.abs(s)) * smooth(cz * 0.5, cz, z);
    return [x - pinch * Math.tanh(x / eye.long) * inside * weight, y + lerp(outer, inner, inside) * weight, z];
  });
}

/** Move matching upper and lower columns to a common seam, following the arc of the globe. */
function blink(net: Net, rings: LidRings, centre: Vec3, r: number, close: number, pitch: number): void {
  const rim = rings.skin.at(-1)!;
  const follow = Math.sin(pitch) * r * eyes.follow * (1 - Math.max(0, close));
  if (!close && !follow) return;
  const [cx, cy, cz] = centre;
  const points = net.points;
  const slide = (p: Vec3, dy: number, dx = 0): Vec3 => {
    const x = p[0] + dx, y = p[1] + dy;
    // Keep the vertex's own radius through the turn. Near the corner blend to a tangent.
    const delta = (p[0] - cx) ** 2 + (p[1] - cy) ** 2 - (x - cx) ** 2 - (y - cy) ** 2;
    const front = p[2] - cz;
    const depth = Math.sqrt(Math.max(0, (r * eyes.clearance) ** 2 - (x - cx) ** 2 - (y - cy) ** 2));
    const z = p[2] + delta / Math.max(r, front + Math.sqrt(Math.max(0, front * front + delta)));
    return [x, y, Math.max(cz + depth, z)];
  };
  for (let i = 1; i < rim.length / 2; i++) {
    const j = rim.length - i;
    const top = points[rim[i]!]!, bottom = points[rim[j]!]!;
    const seam = mix3(bottom, top, eyes.lowerShare);
    const lift = follow * Math.sin(i * 2 * Math.PI / rim.length);
    const meet = (p: Vec3) => slide(p, seam[1] - p[1] + lift, seam[0] - p[0]);
    const touch = mix3(meet(top), meet(bottom), 0.5);
    // Both rims turn in a little where they meet, or shut lids would read as bare skin.
    const shut: Vec3 = [touch[0], touch[1], touch[2] - eyes.crease * r * Math.min(1, 2.5 * Math.sin(i * 2 * Math.PI / rim.length))];
    for (const k of [i, j]) {
      const start = points[rim[k]!]!;
      const dy = (seam[1] - start[1]) * close + lift;
      const moved = slide(start, dy, (seam[0] - start[0]) * close);
      // The seam inherits the common depth of the two rims at full contact.
      const end: Vec3 = close === 1 ? shut : [moved[0], moved[1], lerp(moved[2], shut[2], Math.max(0, close) ** 3)];
      points[rim[k]!] = end;
      for (let row = 1; row < rings.skin.length - 1; row++) {
        const index = rings.skin[row]![k]!;
        const amount = row / (rings.skin.length - 1);
        points[index] = slide(points[index]!, dy * amount);
      }
      for (const row of rings.lining) {
        const id = row[k]!;
        points[id] = add(points[id]!, sub(end, start));
      }
    }
  }
}

export function eyePose(form: FaceForm, lids: readonly LidRings[], moves: FaceMoves) {
  const pose = expression(moves);
  const eyesAt = lids.map((rings, index) => {
    const [x, y, z] = form.globe;
    const centre: Vec3 = [index === 0 ? x : -x, y, z];
    return { rings, centre, ...sight(centre, moves) };
  });
  return {
    skin(net: Net) {
      brows(form, pose, net);
      for (const eye of eyesAt) blink(net, eye.rings, eye.centre, form.anatomy.eye.radius, pose.closure, eye.pitch);
    },
    globe(net: Net) {
      if (!moves.target && !moves.gaze) return;
      net.move(eyesAt[net.points[0]![0] > 0 ? 0 : 1]!.rotatePoint);
    }
  };
}
