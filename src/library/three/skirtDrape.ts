import * as THREE from 'three/webgpu';
import { Fn, attribute, clamp, dot, float, length, max, mix, normalize, positionLocal, select, uniform, vec2, vec3, vec4 } from 'three/tsl';
import type { Rig } from '../rig/Rig';
import type { NpcLevel } from '../rig/bones';

type Any = any;

/** Clearance margin outside each leg capsule (metres). */
const MARGIN = 0.012;
/** Smooth ease-in band for capsule push-off (metres). */
const SOFT = 0.006;

/** Per-character posed leg capsules in mesh local space, read by the shared TSL skirt-drape node. */
export interface SkirtCapsuleState {
  readonly lHip: THREE.Vector3;
  readonly lKnee: THREE.Vector3;
  readonly lAnkle: THREE.Vector3;
  readonly rHip: THREE.Vector3;
  readonly rKnee: THREE.Vector3;
  readonly rAnkle: THREE.Vector3;
  /** (thighRadius, kneeRadius, ankleRadius, active [0|1]). */
  readonly radii: THREE.Vector4;
  /** Level-local bone indices for (SkirtFront, SkirtBack), or (-1, -1). */
  readonly skirtBones: THREE.Vector2;
}

export interface SkirtRigBinding {
  readonly state: SkirtCapsuleState;
  readonly boneIndices: readonly [lHip: number, lKnee: number, lAnkle: number, rHip: number, rKnee: number, rAnkle: number];
}

const ZERO_VEC3 = new THREE.Vector3();
const INACTIVE_RADII = new THREE.Vector4(0, 0, 0, 0);
const NO_SKIRT_BONES = new THREE.Vector2(-1, -1);

/**
 * Creates a per-object leg-capsule binding for a humanoid rig at the given LOD level.
 * Returns `null` if the rig does not have both legs and skirt bones (e.g. creatures or coil/arachnid forms).
 */
export function createSkirtBinding(rig: Rig, level: NpcLevel, wide: number, active: boolean): SkirtRigBinding | null {
  const idx = (name: string): number => rig.names.indexOf(name);
  const lHip = idx('LeftUpLeg'), lKnee = idx('LeftLeg'), lAnkle = idx('LeftFoot');
  const rHip = idx('RightUpLeg'), rKnee = idx('RightLeg'), rAnkle = idx('RightFoot');
  const frontFull = idx('SkirtFront'), backFull = idx('SkirtBack');
  if (lHip < 0 || lKnee < 0 || lAnkle < 0 || rHip < 0 || rKnee < 0 || rAnkle < 0 || frontFull < 0 || backFull < 0) return null;

  const map = rig.maps[level];
  const frontLocal = map[frontFull] ?? -1;
  const backLocal = map[backFull] ?? -1;
  if (frontLocal < 0 && backLocal < 0) return null;

  return {
    boneIndices: [lHip, lKnee, lAnkle, rHip, rKnee, rAnkle],
    state: {
      lHip: new THREE.Vector3(),
      lKnee: new THREE.Vector3(),
      lAnkle: new THREE.Vector3(),
      rHip: new THREE.Vector3(),
      rKnee: new THREE.Vector3(),
      rAnkle: new THREE.Vector3(),
      radii: new THREE.Vector4(0.088 * wide, 0.062 * wide, 0.044 * wide, active ? 1 : 0),
      skirtBones: new THREE.Vector2(frontLocal, backLocal)
    }
  };
}

const _invRoot = new THREE.Matrix4();

/** Updates the posed leg-capsule endpoints in mesh-local space from the skeleton's current bone world matrices. */
export function updateSkirtCapsules(binding: SkirtRigBinding, mesh: THREE.Object3D, bones: readonly THREE.Bone[]): void {
  if (binding.state.radii.w <= 0) return;
  mesh.updateMatrixWorld(true);
  _invRoot.copy(mesh.matrixWorld).invert();
  const [lH, lK, lA, rH, rK, rA] = binding.boneIndices;
  const targets = [
    [lH, binding.state.lHip],
    [lK, binding.state.lKnee],
    [lA, binding.state.lAnkle],
    [rH, binding.state.rHip],
    [rK, binding.state.rKnee],
    [rA, binding.state.rAnkle]
  ] as const;
  for (const [bi, out] of targets) {
    out.setFromMatrixPosition(bones[bi]!.matrixWorld).applyMatrix4(_invRoot);
  }
}

/** Smoothly pushes a skinned point outside a tapered capsule (A -> B, radius rA -> rB + margin). */
const pushOffCapsule = Fn(([posed, A, B, rA, rB]: Any) => {
  const ab = B.sub(A);
  const abLenSq = max(dot(ab, ab), float(1e-6));
  const t = clamp(dot(posed.sub(A), ab).div(abLenSq), float(0), float(1));
  const closest = A.add(ab.mul(t));
  const delta = posed.sub(closest);
  const dist = length(delta);
  const dir = select(dist.greaterThan(1e-5), delta.div(max(dist, float(1e-5))), vec3(0, 0, 1));
  const targetR = mix(rA, rB, t).add(float(MARGIN));
  const x = targetR.sub(dist);
  const push = select(
    x.greaterThanEqual(float(SOFT)),
    x.sub(float(SOFT * 0.5)),
    select(x.greaterThan(float(0)), x.mul(x).div(float(2 * SOFT)), float(0))
  );
  return posed.add(dir.mul(push));
}) as Any;

/**
 * Attaches a WebGPU TSL skirt/robe leg-capsule push-off node to a shared `MeshPhysicalNodeMaterial`.
 * Reads per-mesh `userData.npcLegCapsules` on draw, so one shared material serves crowds and solo NPCs alike.
 * When a mesh has no active `npcLegCapsules` (creatures, trousers, etc.), vertex positions pass through unchanged.
 *
 * Adapted from Ara 3D Gen (`src/three/skirt-legs.ts`, MIT) for Three.js WebGPU TSL.
 */
export function applySkirtDrape(material: THREE.MeshPhysicalNodeMaterial): THREE.MeshPhysicalNodeMaterial {
  const stateOf = (object: THREE.Object3D | null): SkirtCapsuleState | undefined =>
    object?.userData.npcLegCapsules as SkirtCapsuleState | undefined;

  const uLHip = uniform(new THREE.Vector3()).onObjectUpdate(({ object }) => (stateOf(object)?.lHip ?? ZERO_VEC3));
  const uLKnee = uniform(new THREE.Vector3()).onObjectUpdate(({ object }) => (stateOf(object)?.lKnee ?? ZERO_VEC3));
  const uLAnkle = uniform(new THREE.Vector3()).onObjectUpdate(({ object }) => (stateOf(object)?.lAnkle ?? ZERO_VEC3));
  const uRHip = uniform(new THREE.Vector3()).onObjectUpdate(({ object }) => (stateOf(object)?.rHip ?? ZERO_VEC3));
  const uRKnee = uniform(new THREE.Vector3()).onObjectUpdate(({ object }) => (stateOf(object)?.rKnee ?? ZERO_VEC3));
  const uRAnkle = uniform(new THREE.Vector3()).onObjectUpdate(({ object }) => (stateOf(object)?.rAnkle ?? ZERO_VEC3));
  const uRadii = uniform(new THREE.Vector4()).onObjectUpdate(({ object }) => (stateOf(object)?.radii ?? INACTIVE_RADII));
  const uSkirtBones = uniform(new THREE.Vector2(-1, -1)).onObjectUpdate(({ object }) => (stateOf(object)?.skirtBones ?? NO_SKIRT_BONES));

  const basePosition = material.positionNode as Any;

  material.positionNode = Fn(() => {
    const start: Any = basePosition ?? positionLocal;
    const active: Any = uRadii.w;

    const si: Any = attribute('skinIndex', 'uvec4');
    const sw: Any = attribute('skinWeight', 'vec4');
    const frontB: Any = uSkirtBones.x;
    const backB: Any = uSkirtBones.y;

    const matchBone = (j: Any): Any => {
      const jf = float(j);
      const isFront = frontB.greaterThanEqual(0).and(jf.sub(frontB).abs().lessThan(0.5));
      const isBack = backB.greaterThanEqual(0).and(jf.sub(backB).abs().lessThan(0.5));
      return select(isFront.or(isBack), float(1), float(0));
    };

    const skirtWeight: Any = clamp(
      sw.x.mul(matchBone(si.x))
        .add(sw.y.mul(matchBone(si.y)))
        .add(sw.z.mul(matchBone(si.z)))
        .add(sw.w.mul(matchBone(si.w))),
      float(0),
      float(1)
    ).mul(active);

    const rThigh: Any = uRadii.x;
    const rKnee: Any = uRadii.y;
    const rAnkle: Any = uRadii.z;

    let p: Any = pushOffCapsule(start, uLHip, uLKnee, rThigh, rKnee);
    p = pushOffCapsule(p, uLKnee, uLAnkle, rKnee, rAnkle);
    p = pushOffCapsule(p, uRHip, uRKnee, rThigh, rKnee);
    p = pushOffCapsule(p, uRKnee, uRAnkle, rKnee, rAnkle);

    return mix(start, p, skirtWeight);
  })();

  return material;
}
