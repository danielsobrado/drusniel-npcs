import { creatureOf, withCreature, type Project } from '../app/Project';
import { CREATURES, CREATURE_KINDS, CREATURE_LIMITS, creatureNames, resolveCreature, type CreatureDna, type CreatureKind, type CreatureOverrides } from '../library/index';
import type { ChoiceControl, ColorControl, ControlGroup, RangeControl } from './controls';
import { named } from './makeControls';

type Section = keyof typeof CREATURE_LIMITS;
type Fields = Readonly<Record<string, unknown>>;

/** Fixes one detail by hand, or lets go of it again where it is what was drawn. */
function withDetail(project: Project, section: keyof CreatureOverrides, key: string, value: unknown): Project {
  const { creature } = project;
  const drawn = resolveCreature({ ...creature, overrides: {} })[section] as unknown as Fields;
  const all = creature.overrides as Record<string, Fields | undefined>;
  const { [key]: _, ...others } = all[section] ?? {};
  const fields = drawn[key] === value ? others : { ...others, [key]: value };
  const { [section]: __, ...rest } = all;
  return withCreature(project, { overrides: (Object.keys(fields).length === 0 ? rest : { ...rest, [section]: fields }) as CreatureOverrides });
}

const detail = <T>(project: Project, section: keyof CreatureDna, key: string): T => (creatureOf(project)[section] as unknown as Record<string, T>)[key] as T;

function slider(section: Section, key: string, label: string, more = ''): RangeControl {
  const [min, max] = (CREATURE_LIMITS[section] as unknown as Record<string, readonly [number, number]>)[key]!;
  const step = max - min > 10 ? 1 : 0.01;
  return {
    type: 'range', id: `${section}-${key}`, label, words: more, range: { min, max, step },
    read: (project) => Number(detail<number>(project, section, key).toFixed(step === 1 ? 0 : 2)), write: (project, value) => withDetail(project, section, key, value)
  };
}

const pick = (section: 'form' | 'marks' | 'manner', key: string, label: string, type: ChoiceControl['type'] = 'chips'): ChoiceControl => ({
  type, id: `${section}-${key}`, label, options: named(creatureNames(`${section}.${key}`)), read: (project) => detail(project, section, key), write: (project, value) => withDetail(project, section, key, value)
});
const color = (key: string, label: string): ColorControl => ({ type: 'color', id: `palette-${key}`, label, words: 'color colour', read: (project) => detail(project, 'palette', key), write: (project, value) => withDetail(project, 'palette', key, value) });

/** What can be set on an animal or a monster. */
export const creatureGroups = (): ControlGroup[] => [
  { id: 'kind', tab: 'person', label: 'Kind', note: 'Another kind keeps nothing but the name: every kind has measures of its own.', controls: [
    { type: 'number', id: 'salt', label: 'Variation', words: 'seed', range: { min: 0, max: 9999, step: 1 }, read: ({ creature }) => creature.seedSalt, write: (project, seedSalt) => withCreature(project, { seedSalt }) },
    { type: 'chips', id: 'kind', label: 'Kind', words: 'animal monster', fixed: true, options: CREATURE_KINDS.map((id) => ({ id, label: CREATURES[id].label })), read: ({ creature }) => creature.kind, write: (project, kind) => withCreature(project, { kind: kind as CreatureKind, overrides: {} }) }
  ] },
  { id: 'creature-form', tab: 'person', label: 'Form', controls: [pick('form', 'stands', 'Legs'), pick('form', 'foot', 'Feet'), pick('form', 'tail', 'Tail'), pick('form', 'coat', 'Hide'), pick('form', 'mane', 'Mane')] },
  { id: 'creature-build', tab: 'body', label: 'Build', controls: [slider('body', 'height', 'Height (m)', 'tall shoulder'), slider('body', 'length', 'Length'), slider('body', 'chest', 'Chest'), slider('body', 'belly', 'Belly'), slider('body', 'width', 'Breadth'), slider('body', 'rump', 'Haunches'), slider('body', 'hump', 'Withers', 'hump'), slider('body', 'legs', 'Leg strength'), slider('body', 'hock', 'Heel height', 'hock')] },
  { id: 'creature-neck', tab: 'body', label: 'Neck and tail', controls: [slider('body', 'neck', 'Neck length'), slider('body', 'neckRise', 'Neck rise'), slider('body', 'neckThick', 'Neck thickness'), slider('body', 'tail', 'Tail length'), slider('body', 'tailRise', 'Tail rise'), slider('body', 'tailThick', 'Tail thickness')] },
  { id: 'creature-growths', tab: 'body', label: 'Wings and thorns', note: 'A wing folds along the flank unless it flies, stands alert or attacks.', controls: [slider('body', 'wings', 'Wings', 'reach'), slider('features', 'spikes', 'Thorns', 'spikes'), slider('features', 'mane', 'Mane')] },
  { id: 'creature-head', tab: 'face', label: 'Head', controls: [slider('body', 'head', 'Head size'), slider('body', 'nod', 'Nose down'), slider('body', 'muzzle', 'Muzzle length'), slider('body', 'snout', 'Muzzle breadth'), slider('features', 'ears', 'Ears'), pick('form', 'ear', 'Shape of the ears'), slider('features', 'tusks', 'Teeth', 'tusks fangs')] },
  { id: 'creature-horns', tab: 'face', label: 'Horns', controls: [pick('form', 'horn', 'Horns'), slider('features', 'horns', 'Size of the horns')] },
  { id: 'creature-marks', tab: 'face', label: 'One side only', controls: [pick('marks', 'ear', 'Ears', 'select'), pick('marks', 'horn', 'Horn', 'select'), pick('marks', 'eye', 'Eye', 'select')] },
  { id: 'creature-colours', tab: 'colour', label: 'Coat', controls: [color('coat', 'Coat'), color('belly', 'Belly'), color('mark', 'Markings and mane'), pick('form', 'pattern', 'Markings'), slider('hide', 'patternSize', 'Size of the markings')] },
  { id: 'creature-parts', tab: 'colour', label: 'Skin, horn and eyes', controls: [color('skin', 'Nose'), color('horn', 'Horn and claws'), color('eye', 'Eyes'), color('wing', 'Wings')] },
  { id: 'creature-hide', tab: 'colour', label: 'Traces of life', controls: [slider('hide', 'dirt', 'Mud'), slider('hide', 'scars', 'Scars')] }
];

export const creatureManner = (): ControlGroup => ({ id: 'creature-manner', tab: 'motion', label: 'Manner', note: 'Legs decide the natural pace, by the root of their length.', controls: [slider('manner', 'energy', 'Energy', 'brisk weary'), pick('manner', 'run', 'Fast gait')] });

