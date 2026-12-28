import { seedStream } from '../random';
import type { FaceMoves } from './moves';

/** Lips for a, e, i, o and u. */
const VOWELS = [{ open: 0.62 }, { open: 0.38, wide: 0.55 }, { open: 0.2, wide: 0.85 }, { open: 0.46, round: 0.75 }, { open: 0.26, round: 1 }] as const satisfies readonly FaceMoves[];
/** Seconds to a syllable, and syllables to a breath, the last of them silent. */
const BEAT = 0.2;
const BREATH = 11;

interface Syllable { readonly open: number; readonly round: number; readonly wide: number; /** How far the mouth shuts before it: all the way for m, b and p. */ readonly shut: number }
const SILENT: Syllable = { open: 0, round: 0, wide: 0, shut: 1 };

function syllable(id: string, index: number): Syllable {
  if (index < 0) return SILENT;
  const breath = Math.floor(index / BREATH);
  if (index % BREATH >= seedStream(id, 'speech.breath', breath).between(6, BREATH - 1)) return SILENT;
  const draw = seedStream(id, 'speech.syllable', index);
  const { open, round = 0, wide = 0 }: FaceMoves & { readonly open: number } = draw.pick(VOWELS);
  const loud = draw.between(0.65, 1.1);
  return { open: open * loud, round: round * loud, wide: wide * loud, shut: draw.next() < 0.3 ? 1 : draw.between(0.25, 0.7) };
}

/**
 * The mouth of somebody who talks, `time` seconds after they began. It says nothing in particular, but as mouths do: one vowel
 * runs into the next, lips close between some of them, and there is a breath after every few. The same person always says the same.
 */
export function speech(id: string, time: number): Required<Pick<FaceMoves, 'open' | 'round' | 'wide'>> {
  const beat = time / BEAT;
  const here = Math.floor(beat);
  const sum = { open: 0, round: 0, wide: 0 };
  let shut = 0;
  for (let k = here - 1; k <= here + 1; k += 1) {
    const one = syllable(id, k);
    const far = Math.abs(beat - k - 0.5);
    // The shares of two neighbours add up to one at any time.
    const share = far < 1 ? Math.cos((far * Math.PI) / 2) ** 2 : 0;
    sum.open += one.open * share;
    sum.round += one.round * share;
    sum.wide += one.wide * share;
    shut = Math.max(shut, one.shut * Math.exp(-(((beat - k) / 0.28) ** 2)));
  }
  return { open: sum.open * (1 - shut), round: sum.round, wide: sum.wide };
}
