import * as THREE from 'three/webgpu';
import type { NpcMesh } from '../NpcMesh';

/** The mesh as Three.js wants it. Traits go along as an attribute of four. */
export function createNpcGeometry(mesh: NpcMesh): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(mesh.position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(mesh.normal, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(mesh.uv, 2));
  geometry.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(mesh.skinIndex, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(mesh.skinWeight, 4));
  geometry.setAttribute('traits', new THREE.BufferAttribute(mesh.traits, 4));
  if (mesh.tissue) geometry.setAttribute('npcTissue', new THREE.BufferAttribute(mesh.tissue,4,true));
  geometry.setAttribute('npcDetail', new THREE.BufferAttribute(mesh.detail ?? new Uint8Array(mesh.traits.length), 4, true));
  geometry.setIndex(new THREE.BufferAttribute(mesh.index, 1));
  geometry.boundingBox = new THREE.Box3(new THREE.Vector3(...mesh.bounds.min), new THREE.Vector3(...mesh.bounds.max));
  // Room for arms that are raised and steps that are taken.
  geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new THREE.Sphere());
  geometry.boundingSphere.radius *= 1.25;
  return geometry;
}
