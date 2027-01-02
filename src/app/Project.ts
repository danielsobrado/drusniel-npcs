import { LAB, type GroundId, type TimeId } from '../config/labConfig';
import { ALL_NPC_CLIPS, CREATURES, CREATURE_CLIPS, CULTURES, NPC_MOODS, PROFESSIONS, normalizeCreatureRecipe, normalizeNpcRecipe, resolveCreature, resolveNpc, type AnyNpcClip, type BeingRecipe, type CreatureClip, type CreatureDna, type CreatureKind, type CreatureRecipe, type CreatureRecipeInput, type CultureId, type NpcMood, type NpcDna, type NpcLevel, type NpcRecipe, type NpcRecipeInput } from '../library/index';
import { recipeWith, valueOf } from './traits';
import { NPC_PRESETS, presetRecipe } from '../library/presets';

export type StageMode = 'person' | 'lineup' | 'plaza';
/** Who is on stage when it is not a crowd. */
export type Subject = 'person' | 'creature';
export type LineupKind = 'people' | 'races' | 'ages' | 'wealth' | 'levels';

export interface SceneLook {
  readonly time: TimeId;
  readonly sun: number;
  readonly turn: number;
  readonly power: number;
  readonly exposure: number;
  readonly fog: number;
  readonly ground: GroundId;
  /** Millimetres on full frame. */
  readonly lens: number;
}

/** Poses in which cloth and joints give way first. */
export const STRESSES = ['none', 'reach', 'crouch', 'bow', 'stride', 'twist', 'look', 'fists'] as const;
export type Stress = (typeof STRESSES)[number];

/** What is laid over somebody to judge how they are made. */
export interface Check {
  readonly wire: boolean;
  readonly bones: boolean;
  readonly stress: Stress;
}

export interface Playing {
  readonly clip: AnyNpcClip;
  /** What a creature does instead. */
  readonly creatureClip: CreatureClip;
  /** Against their natural pace. */
  readonly speed: number;
  readonly still: boolean;
  /** Share of the clip shown while it stands still. */
  readonly moment: number;
  readonly mood: NpcMood;
  readonly moodStrength: number;
  /** Whether they look at the camera. */
  readonly watch: boolean;
}

export interface Plaza {
  readonly culture: CultureId;
  readonly people: number;
  /** Dogs, sheep and what else a realm keeps, among the people. */
  readonly animals: number;
  /** Metres from the camera to where people are drawn as pictures. */
  readonly flat: number;
  /** Different bodies among them. */
  readonly looks: number;
  readonly seed: number;
}

/** Everything a Lab shows: who, doing what, in what light. */
export interface Project {
  readonly mode: StageMode;
  readonly subject: Subject;
  readonly recipe: NpcRecipe;
  readonly creature: CreatureRecipe;
  readonly level: NpcLevel;
  readonly check: Check;
  readonly playing: Playing;
  readonly scene: SceneLook;
  readonly lineup: { readonly kind: LineupKind; readonly count: number };
  readonly plaza: Plaza;
}

export function lookOf(time: TimeId): Pick<SceneLook, 'time' | 'sun' | 'turn' | 'fog'> {
  const { sun, turn, fog } = LAB.times[time];
  return { time, sun, turn, fog };
}

const SCENE: SceneLook = { ...lookOf('studio'), power: 1, exposure: 1, ground: 'studio', lens: 50 };
const CHECK: Check = { wire: false, bones: false, stress: 'none' };
const PLAYING: Playing = { clip: 'idle', creatureClip: 'idle', speed: 1, still: false, moment: 0, mood: 'calm', moodStrength: 1, watch: true };
const PLAZA: Plaza = { culture: 'lumeshire', people: 120, animals: 8, flat: 45, looks: 14, seed: 1 };
const LINEUP: Project['lineup'] = { kind: 'people', count: 6 };

export const startProject = (): Project => ({
  mode: 'person', subject: 'person', recipe: normalizeNpcRecipe(presetRecipe(LAB.app.startPreset, 'drusniel-1')), creature: normalizeCreatureRecipe({ creatureId: 'drusniel-1', kind: 'wolf' }), level: 'near', check: CHECK, playing: PLAYING, scene: SCENE, lineup: LINEUP, plaza: PLAZA
});

/** Somebody of another trade in place of the present one: the same id, so a town keeps its people. */
export function withPreset(project: Project, id: string): Project {
  const { npcId, seedSalt, context } = project.recipe;
  return { ...project, subject: 'person', mode: project.mode === 'plaza' ? 'person' : project.mode, recipe: normalizeNpcRecipe({ ...presetRecipe(id, npcId, context.culture), revision: project.recipe.revision, seedSalt }) };
}

/** The same person in another trade: face, hair and body stay, clothes and dyes are drawn anew. */
export function withTrade(project: Project, id: string): Project {
  const { recipe } = project;
  const trade = PROFESSIONS[id];
  if (!trade) throw new Error(`Unknown trade: ${id}.`);
  const own = resolveNpc(recipe);
  const culture = trade.culture ?? recipe.context.culture;
  const next = normalizeNpcRecipe({ ...recipe, context: { profession: id, culture, wealth: trade.wealth, climate: trade.climate ?? CULTURES[culture].climate }, overrides: {} });
  const drawn = resolveNpc(next);
  const dressed = recipeWith(next, (field) => valueOf(WORN.includes(field.group) ? drawn : own, field));
  return { ...project, subject: 'person', mode: project.mode === 'plaza' ? 'person' : project.mode, recipe: dressed };
}

export const withCreature = (project: Project, change: Partial<CreatureRecipe>): Project => ({ ...project, creature: normalizeCreatureRecipe({ ...project.creature, ...change }) });

/** A creature of another kind on stage, with the measures of its own. */
export const withKind = (project: Project, kind: CreatureKind): Project => ({ ...withCreature(project, { kind, overrides: {} }), subject: 'creature', mode: project.mode === 'plaza' ? 'person' : project.mode });

/** Whoever is on stage: a person's recipe or a creature's. */
export const shownRecipe = ({ subject, recipe, creature }: Project): BeingRecipe => (subject === 'creature' ? creature : recipe);

const WORN: readonly string[] = ['wear', 'cloth', 'dyes'];

/** Another thing on stage. A square is not paved with studio floor, nor is it lit by lamps. */
export function withMode(project: Project, mode: StageMode): Project {
  const { scene, plaza } = project;
  const outdoors = mode === 'plaza' && scene.ground === 'studio';
  return { ...project, mode, scene: outdoors ? { ...scene, ...(scene.time === 'studio' ? lookOf('morning') : {}), ground: CULTURES[plaza.culture].ground as GroundId } : scene };
}

/** Where the controls go back to on a double tap. */
export const startingPoint = (project: Project): Project => ({
  ...project, recipe: withoutOverrides(project.recipe), creature: withoutOverrides(project.creature), playing: { ...PLAYING, clip: project.playing.clip, creatureClip: project.playing.creatureClip }, scene: { ...SCENE, ...lookOf(project.scene.time), ground: project.scene.ground },
  plaza: { ...PLAZA, culture: project.plaza.culture }, lineup: { ...LINEUP, kind: project.lineup.kind }
});

const bare = new WeakMap<BeingRecipe, BeingRecipe>();
function withoutOverrides<Recipe extends BeingRecipe>(recipe: Recipe): Recipe {
  let plain = bare.get(recipe) as Recipe | undefined;
  if (!plain) bare.set(recipe, plain = { ...recipe, overrides: {} });
  return plain;
}

const resolved = new WeakMap<NpcRecipe, NpcDna>();
/** The person of a project, worked out once. */
export function dnaOf({ recipe }: Pick<Project, 'recipe'>): NpcDna {
  let dna = resolved.get(recipe);
  if (!dna) resolved.set(recipe, dna = resolveNpc(recipe));
  return dna;
}

const resolvedCreatures = new WeakMap<CreatureRecipe, CreatureDna>();
/** The creature of a project, worked out once. */
export function creatureOf({ creature }: Pick<Project, 'creature'>): CreatureDna {
  let dna = resolvedCreatures.get(creature);
  if (!dna) resolvedCreatures.set(creature, dna = resolveCreature(creature));
  return dna;
}

export const presetLabel = ({ subject, recipe, creature }: Project): string => (subject === 'creature' ? CREATURES[creature.kind].label : NPC_PRESETS.find(({ id }) => id === recipe.context.profession)?.label ?? recipe.context.profession);

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Takes from `data` whatever fits the shape of `shape`: right names, right types. */
function fitted<T extends object>(shape: T, data: unknown): T {
  if (!isRecord(data)) return shape;
  return Object.fromEntries(Object.entries(shape).map(([key, value]) => {
    const given = data[key];
    const fits = typeof given === typeof value && (typeof given !== 'number' || Number.isFinite(given));
    return [key, fits ? given : value];
  })) as T;
}

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));
const oneOf = <T extends string>(list: readonly T[], value: unknown, otherwise: T): T => (list.includes(value as T) ? value as T : otherwise);

/** A project from a file, a link or storage, which may hold anything. Throws when its recipe makes no person. */
export function normalizeProject(data: unknown): Project {
  if (!isRecord(data)) throw new Error('This is not a project of the NPC Lab.');
  const start = startProject();
  const scene = fitted(SCENE, data.scene);
  const playing = fitted(PLAYING, data.playing);
  const check = fitted(CHECK, data.check);
  const plaza = fitted(PLAZA, data.plaza);
  const lineup = fitted(LINEUP, data.lineup);
  const [least, most] = LAB.limits.crowd;
  return {
    mode: oneOf(['person', 'lineup', 'plaza'], data.mode, 'person'),
    subject: oneOf(['person', 'creature'], data.subject, 'person'),
    creature: isRecord(data.creature) ? normalizeCreatureRecipe(data.creature as unknown as CreatureRecipeInput) : start.creature,
    recipe: isRecord(data.recipe) ? normalizeNpcRecipe(data.recipe as unknown as NpcRecipeInput) : start.recipe,
    level: oneOf(['near', 'middle', 'far'], data.level, 'near'),
    check: { ...check, stress: oneOf(STRESSES, check.stress, 'none') },
    playing: { ...playing, clip: oneOf(ALL_NPC_CLIPS, playing.clip, 'idle'), creatureClip: oneOf(CREATURE_CLIPS, playing.creatureClip, 'idle'), mood: oneOf(NPC_MOODS, playing.mood, 'calm'), moodStrength: clamp(playing.moodStrength, 0, 1), speed: clamp(playing.speed, 0.3, 2), moment: clamp(playing.moment, 0, 1) },
    scene: {
      ...scene, time: scene.time in LAB.times ? scene.time : SCENE.time, ground: scene.ground in LAB.grounds ? scene.ground : SCENE.ground,
      sun: clamp(scene.sun, 2, 88), power: clamp(scene.power, 0, 3), exposure: clamp(scene.exposure, 0.2, 3), fog: clamp(scene.fog, 0, 1),
      lens: LAB.lenses.some(({ mm }) => mm === scene.lens) ? scene.lens : SCENE.lens
    },
    lineup: { kind: oneOf(['people', 'races', 'ages', 'wealth', 'levels'], lineup.kind, 'people'), count: Math.round(clamp(lineup.count, 2, 12)) },
    plaza: { culture: plaza.culture in CULTURES ? plaza.culture : PLAZA.culture, people: Math.round(clamp(plaza.people, least, most)), animals: Math.round(clamp(plaza.animals, 0, 60)), flat: clamp(plaza.flat, 0, 140), looks: Math.round(clamp(plaza.looks, 1, 32)), seed: Math.round(clamp(plaza.seed, 0, 9999)) }
  };
}
