import type * as THREE from 'three/webgpu';
import { attribute, float, int, ivec2, mix, normalGeometry, positionGeometry, textureLoad, vec3, vec4 } from 'three/tsl';

type Any = any;

/** Texture rows on a page: old graphics cards end at 8192. */
export const PAGE = 8192;

/** A vertex and its normal bent by the bones of a motion texture, `share` of the way from one row to another. */
export function bentByBones(bones: THREE.DataTexture, texels: number, first: Any, second: Any, share: Any): { readonly p: Any; readonly n: Any } {
  const [skin, weight] = [attribute('skinIndex', 'vec4'), attribute('skinWeight', 'vec4')] as Any[];
  const row = (index: Any, bone: Any, line: number): Any => {
    const at = int(index);
    return textureLoad(bones, ivec2(at.div(PAGE).mul(texels).add(int(bone).mul(3)).add(line), at.mod(PAGE)));
  };
  const line = (n: number): Any => {
    let sum: Any = vec4(0);
    for (const k of ['x', 'y', 'z', 'w']) sum = sum.add(mix(row(first, skin[k], n), row(second, skin[k], n), share).mul(weight[k]));
    return sum.toVar();
  };
  const [a, b, c] = [line(0), line(1), line(2)];
  const p = vec4(positionGeometry, float(1));
  const n = vec4(normalGeometry, float(0));
  return { p: vec3(a.dot(p), b.dot(p), c.dot(p)), n: vec3(a.dot(n), b.dot(n), c.dot(n)) };
}
