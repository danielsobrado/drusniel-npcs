import * as THREE from 'three/webgpu';
import { uniform, vec3 } from 'three/tsl';
import { npcLooks } from '../library/three/material';
import { bumped, npcSurface } from '../library/three/surface';

export type ReviewPass = 'shaded' | 'clay' | 'colour' | 'roughness' | 'normals' | 'silhouette';

/** Replace only the inspected mesh, leaving the shared material and other actors untouched. */
export function reviewMaterial(mesh: THREE.SkinnedMesh, pass: ReviewPass): () => void {
  if (pass === 'shaded') return () => {};
  const old = mesh.material;
  const material = pass === 'clay'
    ? new THREE.MeshStandardNodeMaterial({ color:0xaaaaaa, roughness:0.76 })
    : new THREE.MeshBasicNodeMaterial({ toneMapped:false, fog:false });
  if (pass !== 'clay') {
    const surface = npcSurface(npcLooks().texture,uniform(mesh.userData.npcRow as number));
    material.colorNode = pass === 'colour' ? surface.color : pass === 'roughness' ? vec3(surface.roughness) :
      pass === 'normals' ? bumped(surface.height).mul(0.5).add(0.5) : vec3(0);
  }
  mesh.material = material;
  return () => {
    mesh.material = old;
    material.dispose();
  };
}
