import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { LookTable } from './LookTable';
import { bumped, npcSurface } from './surface';

let table: LookTable | null = null;
let shared: THREE.MeshPhysicalNodeMaterial | null = null;

/** The looks of all people. One table for the page, so that they share one material and one pipeline. */
export function npcLooks(): LookTable {
  table ??= new LookTable();
  return table;
}

/** Puts the surface of a person on a material. `row` is the person's row in the look table. */
export function dressMaterial(material: THREE.MeshPhysicalNodeMaterial, row: unknown): THREE.MeshPhysicalNodeMaterial {
  const surface = npcSurface(npcLooks().texture, row);
  material.colorNode = surface.color;
  material.roughnessNode = surface.roughness;
  material.metalnessNode = surface.metalness;
  material.emissiveNode = surface.emissive;
  material.normalNode = bumped(surface.height);
  material.diffuseRoughnessNode = surface.nap;
  return material;
}

/** The material of everybody who has a skeleton of their own. The row is read from `userData.npcRow` of the mesh. */
export function npcMaterial(): THREE.MeshPhysicalNodeMaterial {
  if (shared) return shared;
  const row = uniform(0).onObjectUpdate(({ object }: { object: THREE.Object3D | null }) => (object?.userData.npcRow as number | undefined) ?? 0);
  shared = dressMaterial(new THREE.MeshPhysicalNodeMaterial(), row);
  shared.name = 'npc';
  return shared;
}
