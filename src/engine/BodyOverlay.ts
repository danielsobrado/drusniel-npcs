import * as THREE from 'three/webgpu';
import { normalView, positionViewDirection } from 'three/tsl';
import type { NpcObject } from '../library/three/index';
import { BodyZones, type Zone } from './bodyZones';

/** Colours of Okabe and Ito, told apart by everybody. Words and shapes always say the same as well. */
const COLOURS = { chosen: '#0072b2', hover: '#e69f00', wire: '#56b4e9' } as const;

function glow(colour: string, strength: number): THREE.MeshBasicNodeMaterial {
  const material = new THREE.MeshBasicNodeMaterial({ color: colour, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: false, toneMapped: false });
  const rim = normalView.dot(positionViewDirection).abs().oneMinus();
  material.opacityNode = rim.pow(1.6).mul(0.75).add(0.16).mul(strength);
  return material;
}

let materials: { readonly chosen: THREE.Material; readonly hover: THREE.Material; readonly wire: THREE.Material } | null = null;
const shared = (): NonNullable<typeof materials> => (materials ??= {
  chosen: glow(COLOURS.chosen, 1), hover: glow(COLOURS.hover, 0.8),
  wire: new THREE.MeshBasicNodeMaterial({ color: COLOURS.wire, wireframe: true, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, fog: false, toneMapped: false })
});

/** What is laid over one person: a chosen part, the part under the pointer, the wires and the bones. */
export class BodyOverlay {
  public readonly zones: BodyZones;
  private readonly glows: Partial<Record<'chosen' | 'hover', THREE.SkinnedMesh>> = {};
  private ranges: ReadonlyMap<Zone, readonly [start: number, count: number]> | null = null;
  private sorted: THREE.BufferAttribute | null = null;
  private wire: THREE.SkinnedMesh | null = null;
  private skeleton: THREE.SkeletonHelper | null = null;

  public constructor(public readonly npc: NpcObject, public readonly close: boolean) {
    this.zones = new BodyZones(npc, close);
  }

  public show(kind: 'chosen' | 'hover', zone: Zone | null): void {
    const present = this.glows[kind];
    if (!zone) {
      if (present) present.visible = false;
      return;
    }
    const [start, count] = this.sort().get(zone) ?? [0, 0];
    const mesh = present ?? (this.glows[kind] = this.over(this.part(), shared()[kind]));
    mesh.geometry.setDrawRange(start, count);
    mesh.visible = count > 0;
  }

  public check(wire: boolean, bones: boolean): void {
    if (wire) this.wire ??= this.over(this.npc.mesh.geometry, shared().wire);
    if (this.wire) this.wire.visible = wire;
    if (bones && !this.skeleton) {
      this.skeleton = new THREE.SkeletonHelper(this.npc.bones[0] as THREE.Bone);
      const material = this.skeleton.material as THREE.LineBasicMaterial;
      Object.assign(material, { depthTest: false, transparent: true, toneMapped: false });
      this.skeleton.renderOrder = 10;
      this.skeleton.frustumCulled = false;
      this.npc.parent?.add(this.skeleton);
    }
    if (this.skeleton) this.skeleton.visible = bones;
  }

  /** Goes with the person: their geometry, which this shares, is theirs to dispose of. */
  public dispose(): void {
    for (const mesh of Object.values(this.glows)) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    this.wire?.removeFromParent();
    this.skeleton?.removeFromParent();
    this.skeleton?.dispose();
  }

  private over(geometry: THREE.BufferGeometry, material: THREE.Material): THREE.SkinnedMesh {
    const { mesh } = this.npc;
    const next = new THREE.SkinnedMesh(geometry, material);
    next.bind(mesh.skeleton, mesh.bindMatrix);
    next.frustumCulled = false;
    next.renderOrder = 5;
    this.npc.add(next);
    return next;
  }

  /** The same points with the triangles sorted by zone, so that a zone is a range of them. */
  private part(): THREE.BufferGeometry {
    const { geometry } = this.npc.mesh;
    const part = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'skinIndex', 'skinWeight']) part.setAttribute(name, geometry.getAttribute(name));
    part.setIndex(this.sorted);
    return part;
  }

  private sort(): ReadonlyMap<Zone, readonly [number, number]> {
    if (this.ranges) return this.ranges;
    const { geometry } = this.npc.mesh;
    const index = (geometry.index as THREE.BufferAttribute).array;
    const { zones } = this.zones;
    const [bones, shares] = [geometry.getAttribute('skinIndex').array, geometry.getAttribute('skinWeight').array];
    const arms = this.npc.mesh.skeleton.bones.map(({ name }) => /ForeArm|Hand/u.test(name));
    const onArm = (v: number): boolean => [0, 1, 2, 3].reduce((sum, i) => sum + (arms[bones[v * 4 + i]!] ? shares[v * 4 + i]! : 0), 0) > 0.6;
    const of = this.zones.zonesOf(geometry.getAttribute('position').array, onArm);
    const counts = new Uint32Array(zones.length + 2);
    for (let i = 0; i < index.length; i += 3) counts[of[index[i]!]! + 1]! += 3;
    for (let i = 1; i < counts.length; i += 1) counts[i]! += counts[i - 1]!;
    const next = counts.slice();
    const sorted = new Uint32Array(index.length);
    for (let i = 0; i < index.length; i += 3) {
      const at = next[of[index[i]!]!]!;
      sorted[at] = index[i]!;
      sorted[at + 1] = index[i + 1]!;
      sorted[at + 2] = index[i + 2]!;
      next[of[index[i]!]!] = at + 3;
    }
    this.sorted = new THREE.BufferAttribute(sorted, 1);
    this.ranges = new Map(zones.map((zone, i) => [zone, [counts[i]!, counts[i + 1]! - counts[i]!] as const]));
    return this.ranges;
  }
}
