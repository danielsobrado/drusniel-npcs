import { usesAnatomy } from './NpcRecipe';
import { appearanceOf, sculptFace } from './appearance';
import { CLIMATES, CULTURES, NPC_PIECES, NPC_SLOTS, PROFESSIONS, RACES, type BeardStyle, type Choice, type ClothPattern, type FaceShape, type HairStyle, type NpcSlot, type NpcWear } from './catalog';
import { mergeDna, pieceIn, type NpcDna } from './NpcDna';
import type { NpcRecipe } from './NpcRecipe';
import { choosePalette } from './palette';
import { seedStream, type RandomStream } from './random';

const clamp = (value: number, low = 0, high = 1): number => Math.min(high, Math.max(low, value));
/** Short ears stray less, so that a race with modest ones keeps them. */
const FACE_SPREAD = 0.25;
/** Hair this long needs years to grow and hangs out from under a hat. */
const BALDING = 0.25;

/** Share of a grown life lived: 0 just grown, 1 old, a little more for the very old. */
export function lifeShare({ race, ageYears }: Pick<NpcRecipe, 'race' | 'ageYears'>): number {
  const [adult, old] = RACES[race].years;
  return clamp((ageYears - adult) / (old - adult), 0, 1.3);
}

/** What somebody without legs cannot wear: it would hang into the body under them. */
function footed(dna: NpcDna): NpcDna {
  const { wear } = dna;
  return !dna.body.form ? dna : { ...dna, wear: { ...wear, legs: 'bare', feet: 'bare', back: wear.back === 'cape' ? 'none' : wear.back, over: wear.over === 'tabard' || wear.over === 'apron' ? 'none' : wear.over } };
}

/** One piece for every slot, each drawn from a stream of its own. */
function dress({ npcId, seedSalt, context }: NpcRecipe): NpcWear {
  const trade = PROFESSIONS[context.profession] as (typeof PROFESSIONS)[string];
  const weather = CLIMATES[context.climate];
  const wear: Record<string, string> = {};
  for (const slot of NPC_SLOTS) {
    const choice: Choice = trade.wear[slot] ?? weather[slot] ?? NPC_PIECES[slot][0];
    wear[slot] = pieceIn(slot, typeof choice === 'string' ? choice : seedStream(npcId, `wardrobe.${slot}`, seedSalt).weighted(choice));
  }
  return settle(wear as NpcWear);
}

/** What cannot be worn together gives way. */
export function settle(wear: NpcWear, locks: Partial<NpcWear> = {}): NpcWear {
  const next: { -readonly [Slot in NpcSlot]: NpcWear[Slot] } = { ...wear };
  // Straps and a cloak ask for the same shoulders as a fur collar does; the collar goes over the cloak, not over a pack.
  if (next.over === 'mantle' && (next.back === 'backpack' || next.back === 'quiver')) {
    if (locks.over && !locks.back) next.back = 'none';
    else next.over = 'none';
  }
  // A shield hides what an apron is for.
  if (next.over === 'apron' && next.left === 'shield') {
    if (locks.over && !locks.left) next.left = 'none';
    else next.over = 'none';
  }
  return next;
}

function faceOf(middle: FaceShape, feminine: number, age: number, random: RandomStream): FaceShape {
  const face = Object.fromEntries(Object.entries(middle).map(([name, value]) => [name, random.around(value, name === 'tusks' ? 0.1 : name === 'ears' ? Math.min(0.16, value * 0.4) : name === 'earSpread' ? 0.14 : FACE_SPREAD)])) as { -readonly [Key in keyof FaceShape]: number };
  if (middle.ears === 0) face.ears = 0;
  if (middle.tusks === 0) face.tusks = 0;
  face.jaw += (0.5 - feminine) * 0.32;
  face.brow += (0.5 - feminine) * 0.34;
  face.chin += (0.5 - feminine) * 0.14;
  face.lips += (feminine - 0.5) * 0.36 - age * 0.12;
  face.eyes += (feminine - 0.5) * 0.24 - age * 0.12;
  face.tusks *= 1 - feminine * 0.45;
  // Noses and ears never stop growing.
  face.nose += (0.5 - feminine) * 0.14 + age * 0.08;
  return Object.fromEntries(Object.entries(face).map(([name, value]) => [name, clamp(value)])) as unknown as FaceShape;
}

function hairOf(recipe: NpcRecipe, age: number, random: RandomStream): NpcDna['hair'] {
  const race = RACES[recipe.race];
  const woman = recipe.sexPresentation > 0.5;
  const styles = { ...race.styles };
  if (woman) {
    for (const long of ['bob', 'long', 'braid', 'bun', 'ponytail']) if (styles[long]) styles[long] *= 3;
    styles.bald = 0;
  } else {
    for (const long of ['bob', 'bun']) if (styles[long]) styles[long] *= 0.15;
    styles.bald = (styles.bald ?? 0) + (styles.bald ? age * race.years[0] * BALDING : 0);
  }
  const bearded = !woman || random.next() < race.beardedWomen;
  return {
    style: random.weighted(styles) as HairStyle,
    beard: (bearded ? seedStream(recipe.npcId, 'beard', recipe.seedSalt).weighted(race.beards) : 'none') as BeardStyle,
    brows: clamp(random.around(woman ? 0.38 : 0.6, 0.18) + age * 0.12),
    volume: clamp(random.around(1, 0.18), 0.5, 1.6)
  };
}

/** Nobody is the same on both sides, and a hard life leaves more behind on one of them. */
function marksOf({ npcId, seedSalt }: NpcRecipe, fights: boolean, age: number, face: FaceShape, random: RandomStream): NpcDna['marks'] {
  const hard = (fights ? 0.09 : 0.018) + age * 0.02;
  const lost = <T extends string>(whole: T, sides: readonly T[], share: number): T => {
    const own = seedStream(npcId, `marks.${whole}.${sides[0]}`, seedSalt);
    return own.next() < share ? own.pick(sides) : whole;
  };
  return {
    uneven: clamp(Math.abs(random.around(0.2, 0.16))),
    eye: lost('both', ['patchLeft', 'patchRight', 'blindLeft', 'blindRight'], hard * 0.6),
    ear: lost('whole', ['tornLeft', 'tornRight'], hard),
    tusk: face.tusks > 0 ? lost('whole', ['brokenLeft', 'brokenRight'], hard + 0.08) : 'whole',
    shoulder: fights ? lost('none', ['left', 'right'], 0.22) : 'none'
  };
}

/** From who somebody is to how they look, down to the last button. A pure function of the recipe. */
export function resolveNpc(recipe: NpcRecipe): NpcDna {
  const { npcId, seedSalt, sexPresentation: feminine, context } = recipe;
  const race = RACES[recipe.race];
  const trade = PROFESSIONS[context.profession] as (typeof PROFESSIONS)[string];
  const culture = CULTURES[context.culture];
  const age = lifeShare(recipe);
  const stream = (name: string): RandomStream => seedStream(npcId, name, seedSalt);

  const shape = stream('proportions');
  const [man, woman, spread] = race.height;
  const height = shape.around(man + (woman - man) * feminine, spread) * (1 - Math.max(0, age - 0.7) * 0.06);
  const build = clamp(shape.around(race.build[0], race.build[1]) + (trade.build ?? 0) + (context.wealth - 0.45) * 0.3, -1, 1);
  const muscle = clamp(shape.around(trade.muscle ?? race.muscle[0], race.muscle[1]) - feminine * 0.18 - Math.max(0, age - 0.5) * 0.4);
  const cloth = stream('wear');
  const manner = stream('manner');

  const dna: NpcDna = {
    race: recipe.race,
    seed: stream('seed').next(),
    body: {
      ...(race.form ? { form: race.form } : {}),
      height, build, muscle, feminine,
      width: race.width * (1 + shape.around(0, 0.03)),
      shoulders: race.shoulders * (1 + (0.5 - feminine) * 0.1 + (muscle - 0.5) * 0.08) * (1 + shape.around(0, 0.03)),
      hips: 1 + (feminine - 0.5) * 0.12 + shape.around(0, 0.03),
      belly: clamp(Math.max(0, build) * 0.8 + age * 0.22 * (1 - feminine * 0.4) + shape.around(0, 0.08)),
      chest: clamp(0.35 + build * 0.25 + shape.around(0.1, 0.15)),
      legs: race.legs * (1 + shape.around(0, 0.018)),
      arms: race.arms * (1 + shape.around(0, 0.018)),
      hands: race.hands * (1 - feminine * 0.08),
      head: race.head,
      neck: race.neck * (1 - feminine * 0.16)
    },
    face: faceOf(race.face, feminine, age, stream('face')),
    skin: {
      wrinkles: clamp((age - 0.3) * 1.25 + stream('skin').around(0, 0.08)),
      freckles: clamp(stream('freckles').around(-0.1, 0.4)),
      scars: clamp(stream('scars').around(trade.work === 'guard' ? 0.25 : -0.35, 0.4))
    },
    hair: hairOf(recipe, age, stream('hair')),
    wear: dress(recipe),
    palette: choosePalette({ race, culture, trade, wealth: context.wealth, age }, stream('palette.body'), stream('palette.dyes')),
    cloth: {
      pattern: stream('pattern').weighted(culture.patterns) as ClothPattern,
      patternSize: clamp(cloth.around(1, 0.35), 0.4, 2.5),
      wear: clamp(cloth.around(0.62 - context.wealth * 0.6, 0.14)),
      dirt: clamp(cloth.around(0.42 - context.wealth * 0.45, 0.14))
    },
    manner: {
      stoop: clamp(race.stoop + Math.max(0, age - 0.62) * 0.9 + manner.around(0.03, 0.06)),
      crouch: clamp(race.crouch + Math.max(0, age - 0.8) * 0.12, 0, 0.6),
      energy: clamp(manner.around(1.04 - age * 0.2, 0.08), 0.6, 1.4),
      work: trade.work ?? 'none',
      phase: manner.next()
    },
    marks: marksOf(recipe, trade.work === 'guard', age, race.face, stream('marks'))
  };
  if (recipe.revision !== 2 && !usesAnatomy(recipe.revision)) return footed(mergeDna(dna, recipe.overrides));
  const appearance = appearanceOf(recipe, age);
  const result = mergeDna({ ...dna, appearance, face: sculptFace(dna.face, appearance) }, recipe.overrides);
  return footed({ ...result, wear: settle(result.wear,recipe.overrides.wear) });
}
