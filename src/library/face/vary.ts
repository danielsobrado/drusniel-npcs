import rows from '../../config/head-variation.generated.json';
import { seedStream } from '../random';
import { clamp } from '../vec';
import { ANATOMIES, type Anatomy, type AnatomyId } from './Anatomy';

export interface HeadTraits {
  /** 0 a man to 1 a woman. */
  readonly woman: number;
  /** 0 grown to 1 old. */
  readonly age: number;
  /** -1 thin to 1 heavy. */
  readonly weight: number;
  /** Who it is. Left out, it is the middle of the race. */
  readonly id?: string;
}

type Measures = Readonly<Record<string, number>>;
interface Change { readonly times: Measures; readonly plus: Measures }
const { woman, old, heavy, people, either, spread, uneven } = rows as unknown as { woman: Change; old: Change; heavy: Change; people: Record<string, Measures>; either: Measures; spread: number; uneven: Measures };

/** One head of a race: the middle of it, moved by sex, age and weight, and by what is this person's own. */
export function anatomyOf(race: AnatomyId, { woman: female = 0, age = 0, weight = 0, id }: Partial<HeadTraits> = {}): Anatomy {
  const head = structuredClone(ANATOMIES[race]) as unknown as Record<string, unknown>;
  const change = (path: string, by: (value: number) => number): void => {
    const steps = path.split('.');
    const last = steps.pop()!;
    const place = steps.reduce<Record<string, unknown>>((at, step) => at[step] as Record<string, unknown>, head);
    place[last] = by(place[last] as number);
  };
  const apply = ({ times, plus }: Change, share: number): void => {
    if (share === 0) return;
    for (const [path, factor] of Object.entries(times)) change(path, (value) => value * (1 + (factor - 1) * share));
    for (const [path, more] of Object.entries(plus)) change(path, (value) => value + more * share);
  };
  if (id !== undefined) {
    // Every trait has a stream of its own, so that one added later changes nobody.
    const draw = (trait: string): number => seedStream(id, `head.${trait}`).around(0, spread);
    for (const [trait, measures] of Object.entries(people)) {
      const far = draw(trait);
      for (const [path, share] of Object.entries(measures)) change(path, (value) => value * (1 + share * far));
    }
    for (const [path, more] of Object.entries(either)) change(path, (value) => value + more * draw(path));
    for (const [part, most] of Object.entries(uneven)) change(`uneven.${part}`, () => most * draw(`uneven.${part}`));
  }
  apply(woman, female);
  apply(old, age);
  apply(heavy, weight);
  change('cheek.hollow', (value) => clamp(value));
  change('skull.flat', (value) => Math.max(0, value));
  change('soft.fat', () => clamp(weight, -1, 1));
  change('soft.sag', () => clamp(age));
  return head as unknown as Anatomy;
}
