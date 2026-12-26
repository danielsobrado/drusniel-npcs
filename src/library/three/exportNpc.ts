import * as THREE from 'three/webgpu';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { NPC_CLIPS, type NpcClip } from '../motion/clips';
import { buildNpcMesh } from '../NpcMesh';
import { normalizeNpcRecipe, serializeNpcRecipe, type NpcRecipeInput } from '../NpcRecipe';
import { resolveNpc } from '../resolveNpc';
import type { NpcLevel } from '../rig/bones';
import { createNpcClips } from './animation';
import { bakeTextures } from './bakeTextures';
import { NpcObject } from './NpcObject';

export interface ExportNpcOptions {
  readonly level?: NpcLevel;
  /** Pixels along a side of each of the three pictures. */
  readonly textureSize?: number;
  readonly clips?: readonly NpcClip[];
}

/** Somebody as a GLB for any engine: skinned mesh, baked textures and clips. The recipe goes along in `extras`. */
export async function exportNpcGlb(renderer: THREE.WebGPURenderer, input: NpcRecipeInput, { level = 'near', textureSize = 2048, clips = NPC_CLIPS }: ExportNpcOptions = {}): Promise<ArrayBuffer> {
  const recipe = normalizeNpcRecipe(input);
  const dna = resolveNpc(recipe);
  const mesh = buildNpcMesh(dna, level);
  const baked = await bakeTextures(renderer, dna, mesh, textureSize);
  const picture = (canvas: HTMLCanvasElement, colorSpace: string): THREE.CanvasTexture => {
    const texture = new THREE.CanvasTexture(canvas);
    texture.flipY = false;
    texture.colorSpace = colorSpace;
    return texture;
  };
  const surface = picture(baked.surface, THREE.NoColorSpace);
  const material = new THREE.MeshStandardMaterial({ name: 'npc', map: picture(baked.color, THREE.SRGBColorSpace), roughnessMap: surface, metalnessMap: surface, normalMap: picture(baked.normal, THREE.NoColorSpace), roughness: 1, metalness: 1 });
  const npc = new NpcObject(dna, mesh);
  const root = new THREE.Group();
  root.name = recipe.npcId;
  root.userData = { npcRecipe: JSON.parse(serializeNpcRecipe(recipe)) as unknown };
  try {
    const rest = new Float32Array(npc.bones.length * 4).map((_, i) => (i % 4 === 3 ? 1 : 0));
    npc.bones.forEach((bone, i) => bone.quaternion.fromArray(rest, i * 4));
    npc.mesh.material = material;
    npc.mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(baked.uv, 2));
    npc.mesh.geometry.deleteAttribute('traits');
    npc.mesh.name = 'body';
    npc.mesh.userData = {};
    root.add(npc.mesh);
    return (await new GLTFExporter().parseAsync(root, { binary: true, onlyVisible: false, animations: createNpcClips(dna, clips) })) as ArrayBuffer;
  } finally {
    npc.dispose();
    for (const texture of [material.map, material.roughnessMap, material.normalMap]) texture?.dispose();
    material.dispose();
  }
}
