import type * as THREE from 'three/webgpu';
import { attribute, cross, dot, float, int, ivec2, length, max, mix, normalGeometry, positionGeometry, select, textureLoad } from 'three/tsl';

type Any = any;

/** Texture rows on a page: old graphics cards end at 8192. */
export const PAGE = 8192;

/**
 * Dual Quaternion Skinning (2x4 texels per bone) with branchless antipodal sign alignment
 * across both frame interpolation and up to 4 bone influences.
 */
export function bentByBones(bones: THREE.DataTexture, texels: number, first: Any, second: Any, share: Any): { readonly p: Any; readonly n: Any } {
  const [skin, weight] = [attribute('skinIndex', 'vec4'), attribute('skinWeight', 'vec4')] as Any[];
  const texel = (index: Any, bone: Any, half: number): Any => {
    const at = int(index);
    return textureLoad(bones, ivec2(at.div(PAGE).mul(texels).add(int(bone).mul(2)).add(half), at.mod(PAGE)));
  };
  const blended = (bone: Any): readonly [Any, Any] => {
    const rA = texel(first, bone, 0);
    const dA = texel(first, bone, 1);
    const rB = texel(second, bone, 0);
    const dB = texel(second, bone, 1);
    const sign = select(dot(rA, rB).lessThan(0), float(-1), float(1));
    return [mix(rA, rB.mul(sign), share).toVar(), mix(dA, dB.mul(sign), share).toVar()];
  };

  const [r0, d0] = blended(skin.x);
  const [r1, d1] = blended(skin.y);
  const [r2, d2] = blended(skin.z);
  const [r3, d3] = blended(skin.w);

  // Branchless antipodal hemisphere alignment anchored to the first bone influence.
  const s1 = select(dot(r0, r1).lessThan(0), float(-1), float(1));
  const s2 = select(dot(r0, r2).lessThan(0), float(-1), float(1));
  const s3 = select(dot(r0, r3).lessThan(0), float(-1), float(1));

  const b0 = r0.mul(weight.x)
    .add(r1.mul(weight.y.mul(s1)))
    .add(r2.mul(weight.z.mul(s2)))
    .add(r3.mul(weight.w.mul(s3)))
    .toVar();
  const be = d0.mul(weight.x)
    .add(d1.mul(weight.y.mul(s1)))
    .add(d2.mul(weight.z.mul(s2)))
    .add(d3.mul(weight.w.mul(s3)))
    .toVar();

  const invLen = float(1).div(max(length(b0), float(1e-6)));
  const c0 = b0.mul(invLen).toVar();
  const ce = be.mul(invLen).toVar();

  // Extract rigid translation t' = 2 * (w0 * re - we * r0 + r0 x re) and rotate v, n directly.
  const rVec = c0.xyz;
  const eVec = ce.xyz;
  const trans = c0.w.mul(eVec).sub(ce.w.mul(rVec)).add(cross(rVec, eVec)).mul(2);
  const v = positionGeometry as Any;
  const n = normalGeometry as Any;
  const pRot = v.add(cross(rVec, cross(rVec, v).add(v.mul(c0.w))).mul(2));
  const nRot = n.add(cross(rVec, cross(rVec, n).add(n.mul(c0.w))).mul(2));
  return { p: pRot.add(trans), n: nRot };
}
