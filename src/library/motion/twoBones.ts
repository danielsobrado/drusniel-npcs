import { add, along, clamp, dot, length, normalize, scale, sub, type Vec3 } from '../vec';
import { reachFor } from './jointLimits';

const X: Vec3 = [1, 0, 0];
const Z: Vec3 = [0, 0, 1];

/** Two bones that reach a point: which way each of them points. The joint between them goes toward `pole`. */
export function bend(target: Vec3, pole: Vec3, first: number, second: number, hinge?:'elbow'|'knee'): { upper: Vec3; lower: Vec3; toward: Vec3 } {
  const far = hinge ? reachFor(hinge,first,second,length(target)) : clamp(length(target), Math.abs(first - second) + 0.02, (first + second) * 0.9995);
  const way = normalize(target);
  let projected=along(pole,way,-dot(pole,way));
  if (hinge && length(projected)<1e-5) {
    const fallback=Math.abs(way[2])<0.9?Z:X;
    projected=along(fallback,way,-dot(fallback,way));
  }
  const toward=normalize(projected);
  const cos = clamp((first * first + far * far - second * second) / (2 * first * far), -1, 1);
  const joint = add(scale(way, first * cos), scale(toward, first * Math.sqrt(1 - cos * cos)));
  return { upper: normalize(joint), lower: normalize(sub(scale(way, far), joint)), toward };
}
