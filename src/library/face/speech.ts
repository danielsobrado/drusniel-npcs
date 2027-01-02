import { seedStream } from '../random';
import { clamp } from '../vec';
import type { FaceMoves } from './moves';

/** Standard 15-viseme MPEG-4 inventory with JALI jaw/lip/tongue coarticulation semantics. */
export const VISEMES = ['sil', 'PP', 'FF', 'TH', 'DD', 'kk', 'CH', 'SS', 'nn', 'RR', 'aa', 'E', 'ih', 'oh', 'ou'] as const;
export type VisemeId = (typeof VISEMES)[number];

export interface VisemeTarget {
  readonly open: number;
  readonly round: number;
  readonly wide: number;
  /** Tongue articulation channel: 0 = neutral, 1 = dental (TH), 2 = alveolar (LNTD), 3 = velar (GK). */
  readonly tongue: number;
  /** JALI coarticulation class: closure overrides lips; sibilant narrows jaw; lipHeavy dominates neighbors; tongueOnly leaves lips free. */
  readonly kind: 'silence' | 'closure' | 'sibilant' | 'tongueOnly' | 'lipHeavy' | 'vowel';
}

export const VISEME_TABLE: Readonly<Record<VisemeId, VisemeTarget>> = {
  sil: { open: 0, round: 0, wide: 0, tongue: 0, kind: 'silence' },
  PP: { open: 0, round: 0.08, wide: 0, tongue: 0, kind: 'closure' },
  FF: { open: 0.05, round: 0.06, wide: 0.24, tongue: 0, kind: 'closure' },
  TH: { open: 0.16, round: 0, wide: 0.18, tongue: 1, kind: 'tongueOnly' },
  DD: { open: 0.14, round: 0, wide: 0.16, tongue: 2, kind: 'tongueOnly' },
  kk: { open: 0.22, round: 0, wide: 0.12, tongue: 3, kind: 'tongueOnly' },
  CH: { open: 0.14, round: 0.52, wide: 0, tongue: 2, kind: 'sibilant' },
  SS: { open: 0.09, round: 0, wide: 0.48, tongue: 2, kind: 'sibilant' },
  nn: { open: 0.12, round: 0, wide: 0.14, tongue: 2, kind: 'tongueOnly' },
  RR: { open: 0.24, round: 0.62, wide: 0, tongue: 2, kind: 'lipHeavy' },
  aa: { open: 0.68, round: 0, wide: 0.12, tongue: 0, kind: 'vowel' },
  E: { open: 0.4, round: 0, wide: 0.56, tongue: 0, kind: 'vowel' },
  ih: { open: 0.22, round: 0, wide: 0.85, tongue: 0, kind: 'vowel' },
  oh: { open: 0.46, round: 0.78, wide: 0, tongue: 0, kind: 'lipHeavy' },
  ou: { open: 0.26, round: 1, wide: 0, tongue: 0, kind: 'lipHeavy' }
};

export interface VisemeSpan {
  readonly start: number;
  readonly end: number;
  readonly viseme: VisemeId;
}

export interface SpeechPose extends Required<Pick<FaceMoves, 'open' | 'round' | 'wide'>> {
  readonly viseme: VisemeId;
  readonly tongue: number;
}

/** Lips for a, e, i, o and u. */
const VOWEL_IDS: readonly VisemeId[] = ['aa', 'E', 'ih', 'oh', 'ou'];
const ONSET_IDS: readonly VisemeId[] = ['PP', 'FF', 'TH', 'DD', 'kk', 'CH', 'SS', 'nn', 'RR'];
/** Seconds to a syllable, and syllables to a breath, the last of them silent. */
const BEAT = 0.2;
const BREATH = 11;

interface Syllable {
  readonly viseme: VisemeId;
  readonly onset: VisemeId;
  readonly open: number;
  readonly round: number;
  readonly wide: number;
  readonly tongue: number;
  /** How far the mouth shuts before it: all the way for m, b and p. */
  readonly shut: number;
}
const SILENT: Syllable = { viseme: 'sil', onset: 'sil', open: 0, round: 0, wide: 0, tongue: 0, shut: 1 };

function syllable(id: string, index: number): Syllable {
  if (index < 0) return SILENT;
  const breath = Math.floor(index / BREATH);
  if (index % BREATH >= seedStream(id, 'speech.breath', breath).between(6, BREATH - 1)) return SILENT;
  const draw = seedStream(id, 'speech.syllable', index);
  const viseme = draw.pick(VOWEL_IDS);
  const onset = draw.next() < 0.65 ? draw.pick(ONSET_IDS) : 'sil';
  const target = VISEME_TABLE[viseme];
  const onsetTarget = VISEME_TABLE[onset];
  const loud = draw.between(0.65, 1.1);
  const shut = onsetTarget.kind === 'closure' ? 1 : onsetTarget.kind === 'sibilant' ? 0.72 : draw.between(0.2, 0.55);
  return {
    viseme,
    onset,
    open: target.open * loud,
    round: Math.max(target.round, onsetTarget.kind === 'lipHeavy' ? onsetTarget.round * 0.7 : 0) * loud,
    wide: Math.max(target.wide, onsetTarget.kind === 'sibilant' ? onsetTarget.wide * 0.6 : 0) * loud,
    tongue: onsetTarget.tongue,
    shut
  };
}

/**
 * Evaluates a timed 15-viseme MPEG-4 cue track using JALI-decoupled Jaw (JA) and Lip (LI) intensity
 * with coarticulation priority (mandatory closures, sibilant jaw-narrowing, tongue-only lip transparency).
 */
export function speechAt(cues: readonly VisemeSpan[], time: number, ja = 1, li = 1): SpeechPose {
  if (cues.length === 0) return { open: 0, round: 0, wide: 0, viseme: 'sil', tongue: 0 };
  let active = cues.findIndex((c) => time >= c.start && time < c.end);
  if (active < 0) return { open: 0, round: 0, wide: 0, viseme: 'sil', tongue: 0 };
  const cue = cues[active]!;
  const cur = VISEME_TABLE[cue.viseme];
  const prev = active > 0 ? VISEME_TABLE[cues[active - 1]!.viseme] : VISEME_TABLE.sil;
  const next = active + 1 < cues.length ? VISEME_TABLE[cues[active + 1]!.viseme] : VISEME_TABLE.sil;
  const span = Math.max(1e-3, cue.end - cue.start);
  const u = clamp((time - cue.start) / span, 0, 1);
  const anticipate = Math.max(0, (u - 0.6) / 0.4);
  const carry = Math.max(0, (0.35 - u) / 0.35);

  let open = cur.open;
  let round = cur.round;
  let wide = cur.wide;

  // JALI coarticulation rules:
  // 1. Tongue-only visemes (TH, DD, nn, kk) inherit surrounding lip shapes.
  if (cur.kind === 'tongueOnly') {
    round = Math.max(prev.round * (1 - u), next.round * u);
    wide = Math.max(prev.wide * (1 - u), next.wide * u);
  }
  // 2. Lip-heavy neighbors anticipate early and release late across non-closure vowels.
  if (cur.kind !== 'closure') {
    if (next.kind === 'lipHeavy') round = Math.max(round, next.round * anticipate * 0.75);
    if (prev.kind === 'lipHeavy') round = Math.max(round, prev.round * carry * 0.65);
  }
  // 3. Sibilants narrow jaw early; closures enforce mandatory seal.
  if (cur.kind === 'closure') open = cur.open;
  else if (next.kind === 'sibilant') open *= 1 - anticipate * 0.55;

  return {
    open: clamp(open * ja, 0, 1),
    round: clamp(round * li, 0, 1),
    wide: clamp(wide * li, 0, 1),
    viseme: cue.viseme,
    tongue: cur.tongue
  };
}

/**
 * Full 15-viseme JALI speech sample at `time` seconds, including active viseme ID and tongue channel.
 */
export function speechPose(id: string, time: number, ja = 1, li = 1): SpeechPose {
  const beat = time / BEAT;
  const here = Math.floor(beat);
  const sum = { open: 0, round: 0, wide: 0 };
  let shut = 0;
  let dominant: Syllable = SILENT;
  let bestShare = 0;
  for (let k = here - 1; k <= here + 1; k += 1) {
    const one = syllable(id, k);
    const far = Math.abs(beat - k - 0.5);
    // The shares of two neighbours add up to one at any time.
    const share = far < 1 ? Math.cos((far * Math.PI) / 2) ** 2 : 0;
    if (share > bestShare) {
      bestShare = share;
      dominant = one;
    }
    sum.open += one.open * share;
    sum.round += one.round * share;
    sum.wide += one.wide * share;
    shut = Math.max(shut, one.shut * Math.exp(-(((beat - k) / 0.28) ** 2)));
  }
  return {
    open: clamp(sum.open * (1 - shut) * ja, 0, 1),
    round: clamp(sum.round * li, 0, 1),
    wide: clamp(sum.wide * li, 0, 1),
    viseme: shut > 0.65 && dominant.onset !== 'sil' ? dominant.onset : dominant.viseme,
    tongue: dominant.tongue
  };
}

/**
 * The mouth of somebody who talks, `time` seconds after they began. It says nothing in particular, but as mouths do: one vowel
 * runs into the next, lips close between some of them, and there is a breath after every few. The same person always says the same.
 */
export function speech(id: string, time: number, ja = 1, li = 1): Required<Pick<FaceMoves, 'open' | 'round' | 'wide'>> {
  const { open, round, wide } = speechPose(id, time, ja, li);
  return { open, round, wide };
}
