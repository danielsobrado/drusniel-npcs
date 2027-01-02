import { buildCreatureFrame } from './creatures/CreatureFrame';
import type { CreatureDna } from './creatures/CreatureDna';
import { buildCreatureMesh } from './creatures/CreatureMesh';
import { CreatureMotion, type CreatureClip } from './creatures/CreatureMotion';
import { CREATURE_DOCUMENT, normalizeCreatureRecipe, parseCreatureRecipe, resolveCreature, serializeCreatureRecipe, type CreatureRecipe, type CreatureRecipeInput } from './creatures/CreatureRecipe';
import type { NpcClip } from './motion/clips';
import type { Mover } from './motion/Mover';
import { NpcMotion } from './motion/NpcMotion';
import type { NpcDna } from './NpcDna';
import { buildNpcMesh, type NpcMesh } from './NpcMesh';
import { normalizeNpcRecipe, parseNpcRecipe, serializeNpcRecipe, type NpcRecipe, type NpcRecipeInput } from './NpcRecipe';
import { resolveNpc } from './resolveNpc';
import { rigOf } from './rig/rigOf';
import { resolveHeadLandmarks } from './body/landmarks';
import type { NpcLevel, Rig } from './rig/Rig';
import type { Vec3 } from './vec';

/** People and creatures alike: what is built, moved and drawn in the same way. Only this file asks which of the two it has. */
export type BeingDna = NpcDna | CreatureDna;
export type BeingClip = NpcClip | CreatureClip;
export type BeingRecipe = NpcRecipe | CreatureRecipe;
export type BeingRecipeInput = NpcRecipeInput | CreatureRecipeInput;
export type DnaOf<Recipe extends BeingRecipeInput> = Recipe extends CreatureRecipeInput ? CreatureDna : NpcDna;

export const isCreature = (dna: BeingDna): dna is CreatureDna => 'kind' in dna;
export const isCreatureRecipe = (recipe: BeingRecipeInput): recipe is CreatureRecipeInput => 'creatureId' in recipe;

export interface Skeleton {
  readonly rig: Rig;
  readonly joints: readonly Vec3[];
}

export const skeletonOf = (dna: BeingDna): Skeleton => (isCreature(dna) ? buildCreatureFrame(dna) : { rig: rigOf(dna.body.form), joints: resolveHeadLandmarks(dna).frame.joints });
export const moverOf = (dna: BeingDna, mesh?: NpcMesh): Mover => (isCreature(dna) ? new CreatureMotion(dna) : new NpcMotion(dna, mesh));
export const buildMesh = (dna: BeingDna, level: NpcLevel): NpcMesh => (isCreature(dna) ? buildCreatureMesh(dna, level) : buildNpcMesh(dna, level));

export const resolveBeing = (recipe: BeingRecipeInput): BeingDna => (isCreatureRecipe(recipe) ? resolveCreature(normalizeCreatureRecipe(recipe)) : resolveNpc(normalizeNpcRecipe(recipe)));
export const serializeBeing = (recipe: BeingRecipeInput): string => (isCreatureRecipe(recipe) ? serializeCreatureRecipe(normalizeCreatureRecipe(recipe)) : serializeNpcRecipe(normalizeNpcRecipe(recipe)));

/** Reads a recipe of either kind. Its `format` says which it is. */
export function parseBeing(text: string): BeingRecipe {
  const document = JSON.parse(text) as { format?: unknown } | null;
  return document?.format === CREATURE_DOCUMENT ? parseCreatureRecipe(text) : parseNpcRecipe(text);
}
