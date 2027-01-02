import { usesAnatomy } from '../NpcRecipe';
import * as THREE from 'three/webgpu';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { braidShift } from '../motion/secondary';
import { restOffsets } from '../rig/Frame';
import { skeletonOf, buildMesh, isCreature, isCreatureRecipe, resolveBeing, serializeBeing, type BeingClip, type BeingRecipeInput } from '../Being';
import { NPC_MOODS, MOOD_BONES, closureShift, moodShift } from '../body/faceField';
import type { NpcDna } from '../NpcDna';
import type { NpcMesh } from '../NpcMesh';
import type { NpcLevel } from '../rig/bones';
import { createNpcClips } from './animation';
import { bakeTextures, type BakeOptions } from './bakeTextures';
import { acquireTiles } from './materialTiles';
import { stage } from './createNpc';

export interface ExportNpcOptions {
  readonly level?: NpcLevel;
  /** Pixels along a side of each of the three pictures. */
  readonly textureSize?: number;
  /** All of them unless named. */
  readonly clips?: readonly BeingClip[];
  /** Whether a person's expressions go along as morph targets. They do, unless told not to. */
  readonly moods?: boolean;
  /** The body, if it is built already: that of the same recipe and level. It is not written to. */
  readonly mesh?: NpcMesh | undefined;
  /** Gives up between two steps. Nothing is left behind. */
  readonly signal?: AbortSignal | undefined;
  /** Hears what is being done. */
  readonly progress?: ((doing: string) => void) | undefined;
  readonly finish?: BakeOptions['finish'];
}

/** Somebody as a GLB for any engine: skinned mesh, baked textures and clips. The recipe goes along in `extras`. */
export async function exportNpcGlb(renderer: THREE.WebGPURenderer, recipe: BeingRecipeInput, { level = 'near', textureSize = 2048, clips, moods = true, mesh: built, signal, progress = () => undefined, finish }: ExportNpcOptions = {}): Promise<ArrayBuffer> {
  const dna = resolveBeing(recipe);
  if (built && built.level !== level) throw new Error(`The body given is ${built.level}, not ${level}.`);
  const mesh = built ?? buildMesh(dna, level);
  progress('Baking');
  const tileLease = acquireTiles(renderer);
  let baked: Awaited<ReturnType<typeof bakeTextures>>;
  try {
    const tiles = await tileLease.ready;
    signal?.throwIfAborted();
    baked = await bakeTextures(renderer, dna, mesh, textureSize, { finish, signal, tiles });
  } finally {
    tileLease.release();
  }
  signal?.throwIfAborted();
  progress('Writing');
  const picture = (canvas: HTMLCanvasElement, colorSpace: string): THREE.CanvasTexture => {
    const texture = new THREE.CanvasTexture(canvas);
    texture.flipY = false;
    texture.colorSpace = colorSpace;
    return texture;
  };
  const surface = picture(baked.surface, THREE.NoColorSpace);
  const material = new THREE.MeshStandardMaterial({ name: 'npc', map: picture(baked.color, THREE.SRGBColorSpace), aoMap: surface, roughnessMap: surface, metalnessMap: surface, normalMap: picture(baked.normal, THREE.NoColorSpace), roughness: 1, metalness: 1 });
  if (baked.emissive) {
    material.emissive.set(0xffffff);
    material.emissiveIntensity = 2.6;
    material.emissiveMap = picture(baked.emissive, THREE.SRGBColorSpace);
  }
  const npc = stage(dna, mesh);
  const root = new THREE.Group();
  root.name = isCreatureRecipe(recipe) ? recipe.creatureId : recipe.npcId;
  const expressions = moods && !isCreature(dna) && level !== 'far' && (level === 'near' || !usesAnatomy(dna.appearance?.revision));
  root.userData = { ...(expressions ? { moodBones: MOOD_BONES } : {}), npcRecipe: JSON.parse(serializeBeing(recipe)) as unknown };
  try {
    const rest = new Float32Array(npc.bones.length * 4).map((_, i) => (i % 4 === 3 ? 1 : 0));
    npc.bones.forEach((bone, i) => bone.quaternion.fromArray(rest, i * 4));
    const { joints, rig } = skeletonOf(dna);
    npc.bones[rig.hips]!.position.fromArray(restOffsets(joints,rig),rig.hips*3);
    npc.mesh.material = material;
    npc.mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(baked.uv, 2));
    npc.mesh.geometry.computeTangents();
    npc.mesh.geometry.deleteAttribute('npcTissue');
    npc.mesh.geometry.deleteAttribute('traits');
    npc.mesh.geometry.deleteAttribute('npcDetail');
    if (expressions && !isCreature(dna)) addMoods(npc.mesh, dna, mesh);
    npc.mesh.name = 'body';
    npc.mesh.userData = {};
    root.add(npc.mesh);
    return (await new GLTFExporter().parseAsync(root, { binary: true, onlyVisible: false, animations: createNpcClips(dna, clips, npc.mesh.morphTargetDictionary) })) as ArrayBuffer;
  } finally {
    npc.dispose();
    for (const texture of [material.map, material.roughnessMap, material.normalMap, material.emissiveMap]) texture?.dispose();
    material.dispose();
  }
}

/** Expressions as morph targets, by name, all at nothing. What the jaw and lids do of them stays with the bones. */
function addMoods(body: THREE.SkinnedMesh, dna: NpcDna, mesh: NpcMesh): void {
  const names: (typeof NPC_MOODS[number] | 'blink' | 'tied')[] = NPC_MOODS.filter((mood) => mood !== 'calm');
  if (dna.appearance && mesh.level === 'near') names.push('blink');
  if (mesh.level === 'near' && mesh.charts.some(c=>c.role === 'tied')) names.push('tied');
  const targets = { position: [] as THREE.BufferAttribute[], normal: [] as THREE.BufferAttribute[] };
  for (const name of names) {
    const shift = name === 'tied' ? braidShift(mesh) : name === 'blink' ? closureShift(dna, mesh) : moodShift(dna, mesh, name);
    for (const key of ['position', 'normal'] as const) {
      const list = new Float32Array(mesh.position.length);
      shift.vertices.forEach((vertex, i) => list.set(shift[key].subarray(i * 3, i * 3 + 3), vertex * 3));
      const target = new THREE.BufferAttribute(list, 3);
      target.name = name;
      targets[key].push(target);
    }
  }
  body.geometry.morphAttributes = targets;
  body.geometry.morphTargetsRelative = true;
  body.morphTargetInfluences = names.map(() => 0);
  body.morphTargetDictionary = Object.fromEntries(names.map((name, i) => [name, i]));
}
