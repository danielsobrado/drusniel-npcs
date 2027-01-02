import type { NpcPalette } from './NpcDna';
import type { CultureRow, ProfessionRow, RaceRow } from './catalog';
import { fromOklch, mixOklch, rampAt, toOklch, type Oklch } from './color';
import type { RandomStream } from './random';

/** Hair has no more colour than this once it is white. */
const WHITE_HAIR: Oklch = { l: 0.86, c: 0.008, h: 80 };
const LEATHER = ['#3a2820', '#5a3c26', '#7a5434', '#8a6844'];
const METAL = ['#6a665e', '#8c8f92', '#b4b8ba'];
const GILT = '#c8a040';

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

/** The strongest colour that somebody of this wealth can pay for. */
const chromaFor = (wealth: number): number => 0.035 + 0.115 * clamp(wealth, 0, 1) ** 1.2;

/** Turns of hue from the first dye to the second: neighbours for the poor, opposites for the rich. */
function harmony(wealth: number, random: RandomStream): number {
  const side = random.next() < 0.5 ? -1 : 1;
  if (wealth < 0.3) return side * random.between(0, 24);
  if (wealth < 0.72) return side * (random.next() < 0.6 ? random.between(20, 50) : random.between(140, 165));
  return side * (random.next() < 0.5 ? random.between(165, 180) : random.between(110, 130));
}

export interface PaletteSource {
  readonly race: RaceRow;
  readonly culture: CultureRow;
  readonly trade: ProfessionRow;
  readonly wealth: number;
  /** Share of a life lived. */
  readonly age: number;
}

/** Skin, hair and eyes from the ramps of the race; clothes in dyes that go together, as strong as they can be paid for. */
export function choosePalette({ race, culture, trade, wealth, age }: PaletteSource, body: RandomStream, dyes: RandomStream): NpcPalette {
  const skin = rampAt(race.skin, clamp(body.around(0.42, 0.34), 0, 1));
  const natural = rampAt(race.hair, clamp(body.around(0.4, 0.4), 0, 1));
  const grey = clamp((age - body.between(0.45, 0.75)) * 3.2, 0, 1);
  const iris = rampAt(race.iris, body.next());

  const most = chromaFor(wealth);
  const anchor = toOklch(dyes.pick(trade.dyes ?? culture.dyes));
  const main: Oklch = { l: clamp(dyes.around(anchor.l, 0.05), 0.2, 0.9), c: Math.min(most, anchor.c * dyes.between(0.8, 1.15)), h: anchor.h + dyes.around(0, 7) };
  // Who lives hard wears what there is, near the first dye and dull.
  const dull = clamp((race.rough ?? 0) + (trade.rough ?? 0), 0, 1);
  const turned = main.h + harmony(culture.harmony === 'close' ? 0 : wealth, dyes) * (1 - dull);
  // The second dye stands apart in lightness as well, so that clothes read from afar.
  const lift = main.l > 0.5 ? -dyes.between(0.14, 0.24) : dyes.between(0.12, 0.24);
  const second: Oklch = { l: clamp(main.l + lift * (1 - dull) - 0.05 * dull, 0.22, 0.88), c: Math.min(most * 0.8, main.c * 0.75 + 0.012) * (1 - dull * 0.4), h: turned };
  const plainTrim = mixOklch(second, toOklch('#b8a888'), 0.5);
  const trim = mixOklch(plainTrim, toOklch(dyes.pick(trade.trims ?? culture.trims)), clamp(wealth * 1.5, 0, 1));
  const metal = trade.metal ?? fromOklch(mixOklch(rampAt(METAL, 0.15 + wealth * 0.75), toOklch(GILT), wealth > 0.88 ? 0.75 : 0));
  // Ground leather boots/belts slightly darker when the upper garment is light for clear top-to-bottom value hierarchy.
  const leatherRaw = rampAt(LEATHER, dyes.next());
  const leather: Oklch = main.l > 0.55 ? { ...leatherRaw, l: clamp(leatherRaw.l * 0.88, 0.16, 0.52) } : leatherRaw;
  return {
    skin: fromOklch({ ...skin, l: skin.l + body.around(0, 0.012) }),
    hair: fromOklch(mixOklch(natural, WHITE_HAIR, grey)),
    iris: fromOklch(iris),
    main: fromOklch(main),
    second: fromOklch(second),
    trim: fromOklch(trim),
    leather: fromOklch(leather),
    metal
  };
}
