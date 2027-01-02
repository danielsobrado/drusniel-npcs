import { usesAnatomy } from '../library/NpcRecipe';
import { STRESSES, creatureOf, dnaOf, lookOf, type Stress, type LineupKind, type Project } from '../app/Project';
import { LAB, type GroundId, type TimeId } from '../config/labConfig';
import { ALL_NPC_CLIPS, CLIMATES, CREATURE_CLIPS, CULTURES, CULTURE_IDS, NPC_BEARDS, NPC_EARS, NPC_EYES, NPC_HAIR, NPC_LIMITS, NPC_MOODS, NPC_PATTERNS, NPC_PIECES, NPC_SHOULDERS, NPC_SLOTS, NPC_TUSKS, PROFESSIONS, PROFESSION_IDS, RACES, RACE_IDS, normalizeNpcRecipe, type AnyNpcClip, type CreatureClip, type NpcDna, type NpcLevel, type NpcMood, type NpcRecipe, type NpcRecipeInput } from '../library/index';
import type { ChoiceControl, ColorControl, Control, ControlGroup, Option, RangeControl } from './controls';
import { creatureGroups, creatureManner } from './creatureParameters';
import { named, setting, toggle } from './makeControls';

type Section = keyof typeof NPC_LIMITS;

const withRecipe = (project: Project, change: Partial<NpcRecipe>): Project => ({ ...project, recipe: normalizeNpcRecipe({ ...project.recipe, ...change } as NpcRecipeInput) });
const withContext = (project: Project, change: Partial<NpcRecipe['context']>): Project => withRecipe(project, { context: { ...project.recipe.context, ...change } });

/** Fixes one detail by hand. What was drawn is not written down, so it can still change with the rest. */
function withDetail(project: Project, section: keyof NpcDna, key: string, value: unknown): Project {
  const drawn = dnaOf({ recipe: normalizeNpcRecipe({ ...project.recipe, overrides: {} }) });
  const all = project.recipe.overrides as Record<string, Record<string, unknown> | undefined>;
  const fields = { ...all[section], [key]: value };
  if ((drawn[section] as unknown as Record<string, unknown>)[key] === value) delete fields[key];
  const overrides = { ...all, [section]: fields };
  if (Object.keys(fields).length === 0) delete overrides[section];
  return withRecipe(project, { overrides: overrides as NpcRecipe['overrides'] });
}

const detail = <T>(project: Project, section: keyof NpcDna, key: string): T => (dnaOf(project)[section] as unknown as Record<string, T>)[key] as T;

function slider(section: Section, key: string, label: string, more = ''): RangeControl {
  const [min, max] = (NPC_LIMITS[section] as unknown as Record<string, readonly [number, number]>)[key]!;
  return {
    type: 'range', id: `${section}-${key}`, label, words: more, range: { min, max, step: 0.01 },
    read: (project) => Number(detail<number>(project, section, key).toFixed(2)),
    write: (project, value) => withDetail(project, section, key, value)
  };
}

const pick = (section: keyof NpcDna, key: string, label: string, options: readonly Option[], type: ChoiceControl['type'] = 'select'): ChoiceControl => ({
  type, id: `${section}-${key}`, label, options, read: (project) => detail(project, section, key), write: (project, value) => withDetail(project, section, key, value)
});

const color = (key: string, label: string): ColorControl => ({ type: 'color', id: `palette-${key}`, label, words: 'color colour dye', read: (project) => detail(project, 'palette', key), write: (project, value) => withDetail(project, 'palette', key, value) });

const tradesOf = (culture: string): Option[] => PROFESSION_IDS.filter((id) => !PROFESSIONS[id]!.culture || PROFESSIONS[id]!.culture === culture).map((id) => ({ id, label: PROFESSIONS[id]!.label }));

function personGroups({ recipe }: Project): ControlGroup[] {
  const [adult, old] = RACES[recipe.race].years;
  const outer = recipe.overrides.wear?.over;
  const conflict = (recipe.revision === 2 || usesAnatomy(recipe.revision)) && outer && dnaOf({recipe}).wear.over !== outer;
  const who: Control[] = [
    toggle('detailed', 'Detailed generator', project => (project.recipe.revision ?? 1) >= 2, (project, enabled) => withRecipe(project, { revision: enabled ? 2 : 1 })),
    toggle('realism', 'Procedural realism', project => project.recipe.revision === 4, (project, enabled) => withRecipe(project, { revision: enabled ? 4 : 3 })),
    toggle('anatomy', 'Anatomical head', project => usesAnatomy(project.recipe.revision), (project, enabled) => withRecipe(project, { revision: enabled ? 3 : 2 })),
    { type: 'number', id: 'salt', label: 'Variation', words: 'seed', range: { min: 0, max: 9999, step: 1 }, read: ({ recipe: { seedSalt } }) => seedSalt, write: (project, seedSalt) => withRecipe(project, { seedSalt }) },
    { type: 'chips', id: 'race', label: 'Race', fixed: true, options: RACE_IDS.map((id) => ({ id, label: RACES[id].label })), read: (project) => project.recipe.race, write: (project, race) => {
      // As old for their kind as they were.
      const [from, to] = RACES[project.recipe.race].years;
      const [young, aged] = RACES[race as NpcRecipe['race']].years;
      return withRecipe(project, { race: race as NpcRecipe['race'], ageYears: Math.round(young + ((project.recipe.ageYears - from) / (to - from)) * (aged - young)) });
    } },
    setting('sex', 'Masculine to feminine', 0, 1, 0.01, (project) => project.recipe.sexPresentation, (project, sexPresentation) => withRecipe(project, { sexPresentation }), 'sex man woman gender'),
    setting('age', 'Age', adult, Math.floor(old * 1.4), 1, (project) => Math.round(project.recipe.ageYears), (project, ageYears) => withRecipe(project, { ageYears }), 'years old')
  ];
  const life: Control[] = [
    { type: 'select', id: 'culture', label: 'Realm', fixed: true, options: CULTURE_IDS.map((id) => ({ id, label: CULTURES[id].label })), read: (project) => project.recipe.context.culture, write: (project, value) => {
      const culture = value as NpcRecipe['context']['culture'];
      const trade = PROFESSIONS[project.recipe.context.profession]!;
      return withContext(project, { culture, climate: CULTURES[culture].climate, ...(trade.culture && trade.culture !== culture ? { profession: 'neighbour' } : {}) });
    } },
    { type: 'select', id: 'profession', label: 'Trade', words: 'profession work', fixed: true, options: tradesOf(recipe.context.culture), read: (project) => project.recipe.context.profession, write: (project, profession) => withContext(project, { profession, wealth: PROFESSIONS[profession]!.wealth }) },
    setting('wealth', 'Wealth', 0, 1, 0.01, (project) => project.recipe.context.wealth, (project, wealth) => withContext(project, { wealth }), 'rich poor'),
    { type: 'chips', id: 'climate', label: 'Weather they dress for', fixed: true, options: named(Object.keys(CLIMATES)), read: (project) => project.recipe.context.climate, write: (project, climate) => withContext(project, { climate: climate as NpcRecipe['context']['climate'] }) }
  ];
  return [
    { id: 'who', tab: 'person', label: 'Who', controls: who },
    { id: 'life', tab: 'person', label: 'Life', note: 'Wealth decides how strong the dyes are and how worn the cloth.', controls: life },
    { id: 'build', tab: 'body', label: 'Build', controls: [slider('body', 'height', 'Height (m)', 'tall'), slider('body', 'build', 'Weight', 'thin fat'), slider('body', 'muscle', 'Muscle', 'strong'), slider('body', 'belly', 'Belly'), slider('body', 'chest', 'Chest')] },
    { id: 'proportions', tab: 'body', label: 'Proportions', note: 'Joints are moved, bones are never stretched, so every movement fits every body.', controls: [slider('body', 'head', 'Head'), slider('body', 'neck', 'Neck'), slider('body', 'shoulders', 'Shoulders'), slider('body', 'width', 'Breadth'), slider('body', 'hips', 'Hips'), slider('body', 'legs', 'Legs'), slider('body', 'arms', 'Arms'), slider('body', 'hands', 'Hands and feet')] },
    { id: 'posture', tab: 'body', label: 'Posture', controls: [slider('manner', 'stoop', 'Stoop', 'bent back'), slider('manner', 'crouch', 'Crouch', 'knees')] },
    { id: 'features', tab: 'face', label: 'Features', controls: [slider('face', 'width', 'Face width'), slider('face', 'jaw', 'Jaw'), slider('face', 'chin', 'Chin'), slider('face', 'cheeks', 'Cheekbones'), slider('face', 'brow', 'Brow'), slider('face', 'eyes', 'Eyes'), slider('face', 'nose', 'Nose'), slider('face', 'noseWidth', 'Nose width'), slider('face', 'mouth', 'Mouth'), slider('face', 'lips', 'Lips'), slider('face', 'ears', 'Pointed ears'), slider('face', 'earSpread', 'Ears spread'), slider('face', 'tusks', 'Tusks')] },
    { id: 'hair', tab: 'face', label: 'Hair', controls: [pick('hair', 'style', 'Hair', named(NPC_HAIR), 'chips'), pick('hair', 'beard', 'Beard', named(NPC_BEARDS), 'chips'), slider('hair', 'volume', 'Fullness'), slider('hair', 'brows', 'Eyebrows')] },
    { id: 'skin', tab: 'face', label: 'Skin', controls: [slider('skin', 'wrinkles', 'Wrinkles', 'age'), slider('skin', 'freckles', 'Freckles'), slider('skin', 'scars', 'Scar')] },
    { id: 'marks', tab: 'face', label: 'One side only', note: 'Nobody is the same on both sides.', controls: [slider('marks', 'uneven', 'Crooked face', 'asymmetry uneven'), pick('marks', 'eye', 'Eyes', named(NPC_EYES)), pick('marks', 'ear', 'Ears', named(NPC_EARS)), pick('marks', 'tusk', 'Tusks', named(NPC_TUSKS)), pick('marks', 'shoulder', 'Shoulder piece', named(NPC_SHOULDERS))] },
    { id: 'wear', tab: 'clothes', label: 'Worn and carried', note: conflict ? ('The ' + outer + ' conflicts with another locked item. It stays saved and hidden until the conflict is cleared.') : undefined, controls: NPC_SLOTS.map((slot) => pick('wear', slot, SLOT_LABELS[slot], named(NPC_PIECES[slot]))) },
    { id: 'cloth', tab: 'clothes', label: 'Cloth', controls: [pick('cloth', 'pattern', 'Pattern', named(NPC_PATTERNS), 'chips'), slider('cloth', 'patternSize', 'Pattern size'), slider('cloth', 'wear', 'Wear', 'old frayed'), slider('cloth', 'dirt', 'Mud', 'dirt')] },
    { id: 'dyes', tab: 'colour', label: 'Dyes', controls: [color('main', 'Main'), color('second', 'Second'), color('trim', 'Trimmings'), color('leather', 'Leather'), color('metal', 'Metal')] },
    { id: 'person-colours', tab: 'colour', label: 'Skin and hair', controls: [color('skin', 'Skin'), color('hair', 'Hair'), color('iris', 'Eyes')] }
  ];
}

const SLOT_LABELS: Readonly<Record<(typeof NPC_SLOTS)[number], string>> = { top: 'Body', legs: 'Legs', feet: 'Feet', over: 'Over it', back: 'Back', head: 'Head', waist: 'Waist', hands: 'Hands', right: 'Right hand', left: 'Left hand' };

const LEVELS: readonly Option[] = [{ id: 'near', label: 'Near' }, { id: 'middle', label: 'Middle' }, { id: 'far', label: 'Far' }];
const CREATURE_LINEUPS: readonly Option[] = [{ id: 'people', label: 'Variations' }, { id: 'races', label: 'Kinds' }, { id: 'levels', label: 'Detail' }];
const LINEUPS: readonly Option[] = [{ id: 'people', label: 'Variations' }, { id: 'races', label: 'Races' }, { id: 'ages', label: 'Ages' }, { id: 'wealth', label: 'Wealth' }, { id: 'levels', label: 'Detail' }];

function motionGroups(project: Project): ControlGroup[] {
  const playing = (project: Project, change: Partial<Project['playing']>): Project => ({ ...project, playing: { ...project.playing, ...change } });
  const creature = project.subject === 'creature';
  const doing: Control = creature
    ? { type: 'chips', id: 'clip', label: 'Clip', fixed: true, options: named(CREATURE_CLIPS.filter((clip) => clip !== 'fly' || creatureOf(project).body.wings > 0.05)), read: ({ playing: { creatureClip } }) => creatureClip, write: (next, clip) => playing(next, { creatureClip: clip as CreatureClip }) }
    : { type: 'chips', id: 'clip', label: 'Clip', fixed: true, options: named(ALL_NPC_CLIPS), read: (project) => project.playing.clip, write: (next, clip) => playing(next, { clip: clip as AnyNpcClip }) };
  return [
    { id: 'clip', tab: 'motion', label: 'Doing', controls: [
      doing,
      setting('speed', 'Speed', 0.3, 2, 0.01, (project) => project.playing.speed, (project, speed) => playing(project, { speed }), 'pace'),
      toggle('watch', 'Looks at the camera', (project) => project.playing.watch, (project, watch) => playing(project, { watch })),
      toggle('still', 'Stand still', (project) => project.playing.still, (project, still) => playing(project, { still })),
      setting('moment', 'Moment', 0, 1, 0.01, (project) => project.playing.moment, (project, moment) => playing(project, { moment, still: true }), 'phase pose')
    ] },
    ...(creature ? [] : [{ id: 'mood', tab: 'motion' as const, label: 'Expression', note: 'Every face can make them all. Go close to see them: V.', controls: [
      { type: 'chips', id: 'mood', label: 'Face', words: 'smile sad angry expression mood', fixed: true, options: named(NPC_MOODS), read: (next) => next.playing.mood, write: (next, mood) => playing(next, { mood: mood as NpcMood }) },
      setting('mood-strength', 'How much', 0, 1, 0.01, (next) => next.playing.moodStrength, (next, moodStrength) => playing(next, { moodStrength }), 'strength')
    ] } satisfies ControlGroup]),
    creature ? creatureManner() : { id: 'manner', tab: 'motion', label: 'Manner', note: 'Legs decide the natural pace: short ones take quick steps.', controls: [slider('manner', 'energy', 'Energy', 'brisk weary'), pick('manner', 'work', 'Work', named(['none', 'hammer', 'tend', 'pray', 'guard']), 'chips')] }
  ];
}

function sceneGroups({ mode, subject }: Project): ControlGroup[] {
  const scene = (project: Project, change: Partial<Project['scene']>): Project => ({ ...project, scene: { ...project.scene, ...change } });
  const plaza = (project: Project, change: Partial<Project['plaza']>): Project => ({ ...project, plaza: { ...project.plaza, ...change } });
  const [least, most] = LAB.limits.crowd;
  const own: ControlGroup[] = mode === 'plaza' ? [{ id: 'plaza', tab: 'scene', label: 'Crowd', controls: [
    { type: 'select', id: 'plaza-culture', label: 'Realm', fixed: true, options: CULTURE_IDS.map((id) => ({ id, label: CULTURES[id].label })), read: (project) => project.plaza.culture, write: (project, culture) => plaza(scene(project, { ground: CULTURES[culture as Project['plaza']['culture']].ground as GroundId }), { culture: culture as Project['plaza']['culture'] }) },
    setting('plaza-people', 'People', least, most, 1, (project) => project.plaza.people, (project, people) => plaza(project, { people }), 'crowd number'),
    setting('plaza-animals', 'Animals', 0, 60, 1, (project) => project.plaza.animals, (project, animals) => plaza(project, { animals }), 'dogs sheep horses'),
    setting('plaza-looks', 'Different bodies', 1, 32, 1, (project) => project.plaza.looks, (project, looks) => plaza(project, { looks })),
    setting('plaza-flat', 'Pictures from', 0, 140, 1, (project) => project.plaza.flat, (project, flat) => plaza(project, { flat }), 'impostor distance metres far'),
    { type: 'number', id: 'plaza-seed', label: 'Seed', range: { min: 0, max: 9999, step: 1 }, read: (project) => project.plaza.seed, write: (project, seed) => plaza(project, { seed }) }
  ] }] : mode === 'lineup' ? [{ id: 'lineup', tab: 'scene', label: 'Line-up', controls: [
    { type: 'chips', id: 'lineup-kind', label: 'Side by side', fixed: true, options: subject === 'creature' ? CREATURE_LINEUPS : LINEUPS, read: (project) => project.lineup.kind, write: (project, kind) => ({ ...project, lineup: { ...project.lineup, kind: kind as LineupKind } }) },
    setting('lineup-count', 'How many', 2, 12, 1, (project) => project.lineup.count, (project, count) => ({ ...project, lineup: { ...project.lineup, count } }))
  ] }] : [];
  return [...own,
    { id: 'lens', tab: 'scene', label: 'Lens', note: 'Long lenses flatten a face, short ones show more of what is round it.', controls: [
      { type: 'chips', id: 'lens', label: 'Focal length', fixed: true, options: LAB.lenses.map(({ mm, label }) => ({ id: String(mm), label })), read: (project) => String(project.scene.lens), write: (project, lens) => scene(project, { lens: Number(lens) }) }
    ] },
    { id: 'light', tab: 'scene', label: 'Light', controls: [
      { type: 'chips', id: 'time', label: 'Time of day', fixed: true, options: Object.entries(LAB.times).map(([id, { label }]) => ({ id, label })), read: (project) => project.scene.time, write: (project, time) => scene(project, lookOf(time as TimeId)) },
      setting('sun', 'Sun height', 2, 88, 1, (project) => project.scene.sun, (project, sun) => scene(project, { sun })),
      setting('turn', 'Sun direction', -180, 180, 1, (project) => project.scene.turn, (project, turn) => scene(project, { turn })),
      setting('power', 'Sun strength', 0, 3, 0.05, (project) => project.scene.power, (project, power) => scene(project, { power })),
      setting('exposure', 'Exposure', 0.2, 3, 0.05, (project) => project.scene.exposure, (project, exposure) => scene(project, { exposure })),
      setting('fog', 'Haze', 0, 1, 0.01, (project) => project.scene.fog, (project, fog) => scene(project, { fog }), 'fog')
    ] },
    { id: 'ground', tab: 'scene', label: 'Ground', controls: [
      { type: 'swatches', id: 'ground', label: 'Ground', fixed: true, options: Object.entries(LAB.grounds).map(([id, { label, color: swatch }]) => ({ id, label, swatch })), read: (project) => project.scene.ground, write: (project, ground) => scene(project, { ground: ground as GroundId }) }
    ] }
  ];
}

const STRESS_LABELS: Readonly<Record<Stress, string>> = { none: 'None', reach: 'Reach up', crouch: 'Crouch', bow: 'Bow', stride: 'Stride', twist: 'Twist', look: 'Look aside', fists: 'Fists' };

/** For whoever has to judge how somebody is made. */
function checkGroups({ subject }: Project): ControlGroup[] {
  const check = (project: Project, change: Partial<Project['check']>): Project => ({ ...project, check: { ...project.check, ...change } });
  return [
    { id: 'detail', tab: 'check', label: 'Detail', note: 'Lighter bodies are built anew with fewer points, never thinned out. Line-up, Detail shows all three.', controls: [
      { type: 'chips', id: 'level', label: 'Level of detail', fixed: true, options: LEVELS, read: (project) => project.level, write: (project, level) => ({ ...project, level: level as NpcLevel }) }
    ] },
    { id: 'overlay', tab: 'check', label: 'Show', controls: [
      toggle('wire', 'Wires', (project) => project.check.wire, (project, wire) => check(project, { wire })),
      toggle('bones', 'Bones', (project) => project.check.bones, (project, bones) => check(project, { bones }))
    ] },
    ...(subject === 'creature' ? [] : [{ id: 'stress', tab: 'check' as const, label: 'Hard poses', note: 'Where cloth cuts into cloth or a joint folds badly, it shows here first.', controls: [
      { type: 'chips', id: 'stress', label: 'Pose', words: 'clipping stress', fixed: true, options: STRESSES.map((id) => ({ id, label: STRESS_LABELS[id] })), read: (project) => project.check.stress, write: (project, stress) => check(project, { stress: stress as Stress }) }
    ] } satisfies ControlGroup])
  ];
}

/** Every setting that applies to what is on stage. */
export const controlGroups = (project: Project): ControlGroup[] => (project.mode === 'plaza' ? sceneGroups(project) : [...(project.subject === 'creature' ? creatureGroups() : personGroups(project)), ...motionGroups(project), ...sceneGroups(project), ...(project.mode === 'person' ? checkGroups(project) : [])]);
