import * as THREE from 'three/webgpu';
import { Fn, clamp, dot, float, int, ivec2, length, max, normalLocal, positionLocal, select, textureLoad, uniform, vec3, vertexIndex } from 'three/tsl';
import type { FaceShift } from '../body/faceField';
import type { NpcMesh } from '../NpcMesh';
import { normalPatch } from './faceNormals';

type Any = any;

/** Maximum sparse morph channels evaluated per draw call (avoids looping inactive layers). */
export const MAX_ACTIVE_MORPHS = 8;

export interface MorphAtlas {
  /** Stride-2 RGBA16F DataArrayTexture: texel `2*v` = position delta, texel `2*v+1` = precomputed normal delta. */
  readonly texture: THREE.DataArrayTexture;
  readonly width: number;
  readonly height: number;
  readonly layers: readonly string[];
  readonly indexByName: ReadonlyMap<string, number>;
  /** Static GPU memory footprint in bytes (`width * height * layers * 8`). */
  readonly bytes: number;
  dispose(): void;
}

export interface ActiveMorphState {
  /** Up to `MAX_ACTIVE_MORPHS` layer indices (-1 = inactive). */
  readonly layers: THREE.Vector4[];
  /** Matching scalar weights for each active slot. */
  readonly weights: THREE.Vector4[];
}

export function createActiveMorphState(): ActiveMorphState {
  return {
    layers: [new THREE.Vector4(-1, -1, -1, -1), new THREE.Vector4(-1, -1, -1, -1)],
    weights: [new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(0, 0, 0, 0)]
  };
}

/** Updates up to `MAX_ACTIVE_MORPHS` highest-weight active channels into `state` (zero allocations). */
export function setActiveMorphs(state: ActiveMorphState, atlas: MorphAtlas, weights: ReadonlyMap<string, number>): void {
  const active: [number, number][] = [];
  for (const [name, w] of weights) {
    if (Math.abs(w) <= 1e-4) continue;
    const layer = atlas.indexByName.get(name);
    if (layer !== undefined) active.push([layer, w]);
  }
  active.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  for (let slot = 0; slot < MAX_ACTIVE_MORPHS; slot += 1) {
    const group = slot >> 2;
    const comp = slot & 3;
    const pair = active[slot];
    state.layers[group]!.setComponent(comp, pair ? pair[0] : -1);
    state.weights[group]!.setComponent(comp, pair ? pair[1] : 0);
  }
}

/**
 * Packs named `FaceShift` morph targets into a stride-2 RGBA16F `THREE.DataArrayTexture`.
 * Precomputes exact smoothed normal deltas once at build/load time via `normalPatch`,
 * eliminating per-frame CPU vertex mutation and `normalPatch` execution.
 */
export function createMorphAtlas(mesh: NpcMesh, targets: ReadonlyMap<string, FaceShift>): MorphAtlas {
  const vertexCount = mesh.position.length / 3;
  const texelsPerLayer = vertexCount * 2;
  const width = Math.min(2048, Math.max(2, Math.ceil(Math.sqrt(texelsPerLayer) / 2) * 2));
  const height = Math.max(1, Math.ceil(texelsPerLayer / width));
  const layers = [...targets.keys()];
  const depth = Math.max(1, layers.length);
  const layerStride = width * height * 4;
  const data = new Uint16Array(layerStride * depth);
  const indexByName = new Map<string, number>();

  const scratchPos = new Float32Array(mesh.position.length);
  const scratchNorm = new Float32Array(mesh.normal.length);

  layers.forEach((name, layerIdx) => {
    indexByName.set(name, layerIdx);
    const shift = targets.get(name)!;
    scratchPos.set(mesh.position);
    scratchNorm.set(mesh.normal);
    for (let i = 0; i < shift.vertices.length; i += 1) {
      const v = shift.vertices[i]!;
      scratchPos[v * 3]! += shift.position[i * 3]!;
      scratchPos[v * 3 + 1]! += shift.position[i * 3 + 1]!;
      scratchPos[v * 3 + 2]! += shift.position[i * 3 + 2]!;
    }
    // Precompute exact smoothed normal deltas once for this target.
    const patch = normalPatch(mesh, [shift]);
    patch(scratchPos, scratchNorm, false);

    const base = layerIdx * layerStride;
    for (let i = 0; i < shift.vertices.length; i += 1) {
      const v = shift.vertices[i]!;
      const pTexel = v * 2;
      const nTexel = pTexel + 1;
      const pDst = base + pTexel * 4;
      const nDst = base + nTexel * 4;
      data[pDst] = THREE.DataUtils.toHalfFloat(shift.position[i * 3]!);
      data[pDst + 1] = THREE.DataUtils.toHalfFloat(shift.position[i * 3 + 1]!);
      data[pDst + 2] = THREE.DataUtils.toHalfFloat(shift.position[i * 3 + 2]!);
      data[pDst + 3] = 0;
      data[nDst] = THREE.DataUtils.toHalfFloat(scratchNorm[v * 3]! - mesh.normal[v * 3]!);
      data[nDst + 1] = THREE.DataUtils.toHalfFloat(scratchNorm[v * 3 + 1]! - mesh.normal[v * 3 + 1]!);
      data[nDst + 2] = THREE.DataUtils.toHalfFloat(scratchNorm[v * 3 + 2]! - mesh.normal[v * 3 + 2]!);
      data[nDst + 3] = 0;
    }
  });

  const texture = new THREE.DataArrayTexture(data, width, height, depth);
  texture.format = THREE.RGBAFormat;
  texture.type = THREE.HalfFloatType;
  texture.minFilter = texture.magFilter = THREE.NearestFilter;
  texture.needsUpdate = true;

  return {
    texture,
    width,
    height,
    layers,
    indexByName,
    bytes: data.byteLength,
    dispose() {
      texture.dispose();
    }
  };
}

/**
 * Attaches GPU stride-2 `DataArrayTexture` morph evaluation (indexed by `vertexIndex`, zero extra vertex buffers)
 * to a `MeshPhysicalNodeMaterial`. Reads per-mesh `userData.npcMorphs` (`ActiveMorphState`) on draw.
 */
export function applyMorphAtlas(material: THREE.MeshPhysicalNodeMaterial, atlas: MorphAtlas): THREE.MeshPhysicalNodeMaterial {
  const empty = createActiveMorphState();
  const stateOf = (object: THREE.Object3D | null): ActiveMorphState =>
    (object?.userData.npcMorphs as ActiveMorphState | undefined) ?? empty;

  const uLayers0 = uniform(new THREE.Vector4(-1, -1, -1, -1)).onObjectUpdate(({ object }) => stateOf(object).layers[0]!);
  const uLayers1 = uniform(new THREE.Vector4(-1, -1, -1, -1)).onObjectUpdate(({ object }) => stateOf(object).layers[1]!);
  const uWeights0 = uniform(new THREE.Vector4(0, 0, 0, 0)).onObjectUpdate(({ object }) => stateOf(object).weights[0]!);
  const uWeights1 = uniform(new THREE.Vector4(0, 0, 0, 0)).onObjectUpdate(({ object }) => stateOf(object).weights[1]!);

  const basePosition = material.positionNode as Any;
  const wInt = int(atlas.width);

  material.positionNode = Fn(() => {
    const pAcc = (basePosition ?? positionLocal).toVar() as Any;
    const nAcc = normalLocal.toVar() as Any;
    const pIdx = int(vertexIndex).mul(2);
    const nIdx = pIdx.add(1);
    const pCoord = ivec2(pIdx.mod(wInt), pIdx.div(wInt));
    const nCoord = ivec2(nIdx.mod(wInt), nIdx.div(wInt));

    const addSlot = (layerF: Any, weight: Any): void => {
      const active = layerF.greaterThanEqual(0).and(weight.abs().greaterThan(1e-4));
      const layer = int(max(layerF, float(0)));
      const dp = textureLoad(atlas.texture, pCoord).depth(layer).xyz;
      const dn = textureLoad(atlas.texture, nCoord).depth(layer).xyz;
      pAcc.addAssign(select(active, dp.mul(weight), vec3(0)));
      nAcc.addAssign(select(active, dn.mul(weight), vec3(0)));
    };

    addSlot(uLayers0.x, uWeights0.x);
    addSlot(uLayers0.y, uWeights0.y);
    addSlot(uLayers0.z, uWeights0.z);
    addSlot(uLayers0.w, uWeights0.w);
    addSlot(uLayers1.x, uWeights1.x);
    addSlot(uLayers1.y, uWeights1.y);
    addSlot(uLayers1.z, uWeights1.z);
    addSlot(uLayers1.w, uWeights1.w);

    normalLocal.assign(nAcc.normalize());
    return pAcc;
  })();

  return material;
}

/**
 * Analytical GPU-native tapered-capsule push-out for tusk-lip sliding (`yieldTo` in TSL).
 * Slides masked lip vertices smoothly outside a rigid tusk capsule `(base, tip, rBase, rTip)`.
 */
export const pushOffTuskCapsule = Fn(([p, base, tip, rBase, rTip, mask]: Any) => {
  const ab = tip.sub(base);
  const t = clamp(dot(p.sub(base), ab).div(max(dot(ab, ab), float(1e-6))), float(0), float(1));
  const closest = base.add(ab.mul(t));
  const delta = p.sub(closest);
  const dist = length(delta);
  const radius = rBase.add(rTip.sub(rBase).mul(t));
  const push = max(radius.sub(dist), float(0)).mul(mask);
  const dir = select(dist.greaterThan(1e-5), delta.div(max(dist, float(1e-5))), vec3(0, 0, 1));
  return p.add(dir.mul(push));
}) as Any;
