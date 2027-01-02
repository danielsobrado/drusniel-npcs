import * as THREE from 'three/webgpu';
import { Fn, attribute, cross, dot, float, int, length, max, normalLocal, positionLocal, select, uniformArray } from 'three/tsl';
import { computeCentersOfRotation } from '../rig/corSkin';
import type { NpcMesh } from '../NpcMesh';

type Any = any;

/**
 * Attaches precomputed Centers of Rotation (Le & Hodgins 2016) as a `cor` vec3 attribute on a hero geometry.
 * Use together with `applyCoRSkinning()` on a `MeshPhysicalNodeMaterial` for GPU-native CoR skinning.
 */
export function attachCentersOfRotation(geometry: THREE.BufferGeometry, mesh: NpcMesh): Float32Array {
  const cors = computeCentersOfRotation(mesh);
  geometry.setAttribute('cor', new THREE.BufferAttribute(cors, 3));
  return cors;
}

/**
 * Packs a skeleton's current bone skinning matrices into a flat array of unit quaternions (xyzw)
 * and translations (xyz0) for TSL CoR/DQS hero skinning.
 */
export interface HeroCoRState {
  readonly quats: THREE.Vector4[];
  readonly trans: THREE.Vector4[];
}

export function createHeroCoRState(boneCount: number): HeroCoRState {
  return {
    quats: Array.from({ length: boneCount }, () => new THREE.Vector4(0, 0, 0, 1)),
    trans: Array.from({ length: boneCount }, () => new THREE.Vector4(0, 0, 0, 0))
  };
}

const _mat = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scl = new THREE.Vector3();

/** Updates `HeroCoRState` from a `THREE.Skeleton`'s live `boneMatrices` (after `skeleton.update()`). */
export function updateHeroCoRState(state: HeroCoRState, skeleton: THREE.Skeleton): void {
  skeleton.update();
  const mats = skeleton.boneMatrices;
  if (!mats) return;
  const count = Math.min(state.quats.length, skeleton.bones.length);
  for (let i = 0; i < count; i += 1) {
    _mat.fromArray(mats, i * 16);
    _mat.decompose(_pos, _quat, _scl);
    const s = _quat.w < 0 ? -1 : 1;
    state.quats[i]!.set(_quat.x * s, _quat.y * s, _quat.z * s, _quat.w * s);
    state.trans[i]!.set(_pos.x, _pos.y, _pos.z, 0);
  }
}

/**
 * TSL GPU implementation of Optimized Centers of Rotation Skinning (Le & Hodgins 2016) for hero `SkinnedMesh`es.
 * Reads `cor` attribute + `HeroCoRState` uniform arrays to eliminate both LBS elbow collapse and DQS joint bulging.
 */
export function applyCoRSkinning(material: THREE.MeshPhysicalNodeMaterial, state: HeroCoRState): THREE.MeshPhysicalNodeMaterial {
  const uQuats = uniformArray(state.quats, 'vec4') as Any;
  const uTrans = uniformArray(state.trans, 'vec4') as Any;
  const basePosition = material.positionNode as Any;

  material.positionNode = Fn(() => {
    const p: Any = basePosition ?? positionLocal;
    const n: Any = normalLocal;
    const cor: Any = attribute('cor', 'vec3');
    const si: Any = attribute('skinIndex', 'uvec4');
    const sw: Any = attribute('skinWeight', 'vec4');

    const q0 = uQuats.element(int(si.x));
    const q1 = uQuats.element(int(si.y));
    const q2 = uQuats.element(int(si.z));
    const q3 = uQuats.element(int(si.w));

    const t0 = uTrans.element(int(si.x)).xyz;
    const t1 = uTrans.element(int(si.y)).xyz;
    const t2 = uTrans.element(int(si.z)).xyz;
    const t3 = uTrans.element(int(si.w)).xyz;

    // Branchless antipodal hemisphere alignment anchored to primary influence.
    const s1 = select(dot(q0, q1).lessThan(0), float(-1), float(1));
    const s2 = select(dot(q0, q2).lessThan(0), float(-1), float(1));
    const s3 = select(dot(q0, q3).lessThan(0), float(-1), float(1));

    const qSum = q0.mul(sw.x)
      .add(q1.mul(sw.y.mul(s1)))
      .add(q2.mul(sw.z.mul(s2)))
      .add(q3.mul(sw.w.mul(s3)))
      .toVar();
    const qUnit = qSum.div(max(length(qSum), float(1e-6))).toVar();

    const rotVec = (q: Any, v: Any): Any => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));
    // LBS transform of the precomputed CoR point.
    const corLbs = rotVec(q0, cor).add(t0).mul(sw.x)
      .add(rotVec(q1, cor).add(t1).mul(sw.y))
      .add(rotVec(q2, cor).add(t2).mul(sw.z))
      .add(rotVec(q3, cor).add(t3).mul(sw.w));

    normalLocal.assign(rotVec(qUnit, n).normalize());
    return corLbs.add(rotVec(qUnit, p.sub(cor)));
  })();

  return material;
}
