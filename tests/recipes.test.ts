import { describe, expect, it } from 'vitest';
import { normalizeProject, startProject } from '../src/app/Project';
import { CULTURE_IDS, NPC_LIMITS, PROFESSION_IDS, RACES, RACE_IDS, normalizeNpcRecipe, parseNpcRecipe, recipeOfResident, resolveNpc, serializeNpcRecipe } from '../src/library/index';
import { NPC_PRESETS, presetRecipe, townsfolk } from '../src/library/presets';

const dna = (more: object) => resolveNpc(normalizeNpcRecipe({ npcId: 'anna', ...more }));

describe('recipes', () => {
  it('give the same person every time, and another for another id', () => {
    expect(dna({})).toEqual(dna({}));
    expect(dna({}).face).not.toEqual(dna({ npcId: 'berta' }).face);
  });

  it('survive being written and read', () => {
    const recipe = normalizeNpcRecipe({ ...presetRecipe('smith', 'x'), overrides: { face: { nose: 0.9 } } });
    expect(parseNpcRecipe(serializeNpcRecipe(recipe))).toEqual(recipe);
    expect(resolveNpc(recipe).face.nose).toBe(0.9);
  });

  it('change only what they are told to: a face keeps its shape in other clothes', () => {
    const [smith, healer] = ['smith', 'healer'].map((profession) => dna({ race: 'human', ageYears: 40, sexPresentation: 0, context: { profession } }));
    expect(smith!.face).toEqual(healer!.face);
    expect(smith!.hair).toEqual(healer!.hair);
    expect(smith!.wear).not.toEqual(healer!.wear);
  });

  it('keep every measure within its limits', () => {
    for (const race of RACE_IDS) for (let i = 0; i < 40; i += 1) {
      const person = dna({ npcId: `${race}-${i}`, race }) as unknown as Record<string, Record<string, number>>;
      for (const [section, limits] of Object.entries(NPC_LIMITS)) for (const [key, [low, high]] of Object.entries(limits as unknown as Record<string, [number, number]>)) {
        expect(person[section]![key], `${race} ${section}.${key}`).toBeGreaterThanOrEqual(low);
        expect(person[section]![key], `${race} ${section}.${key}`).toBeLessThanOrEqual(high);
      }
    }
  });
});

describe('towns', () => {
  it('have the asked number of people, the same ones each time', () => {
    for (const culture of CULTURE_IDS) {
      const people = townsfolk('Test', culture, 12);
      expect(people).toHaveLength(12);
      expect(people).toEqual(townsfolk('Test', culture, 12));
      expect(new Set(people.map(({ npcId }) => npcId)).size).toBe(12);
      // Stratified cohort: avoid trade clumping, balance sex, and span adult ages.
      const trades = people.map((p) => p.context!.profession!);
      expect(new Set(trades).size).toBeGreaterThanOrEqual(8);
      for (let i = 1; i < trades.length; i += 1) expect(trades[i]).not.toBe(trades[i - 1]);
      const sexes = people.filter((p) => p.sexPresentation === 1).length;
      expect(sexes).toBeGreaterThanOrEqual(4);
      expect(sexes).toBeLessThanOrEqual(8);
    }
  });

  it('take residents of the World Simulator', () => {
    const recipe = recipeOfResident({ id: 'r1', sex: 'male', age: 50, role: 'trader', profession: 'caravan master', tier: 'major', identity: { ancestryId: 'darkElf' } }, 'umbrakor')!;
    expect(recipe.race).toBe('darkElf');
    expect(recipe.sexPresentation).toBe(0);
    const [adult, old] = RACES.darkElf.years;
    expect(recipe.ageYears).toBeGreaterThan(adult);
    expect(recipe.ageYears).toBeLessThan(old);
    const wealth = (tier: string) => recipeOfResident({ id: 'r1', role: 'trader', tier }, 'lumeshire')!.context!.wealth!;
    expect(wealth('basic')).toBeLessThan(wealth('standard'));
    expect(wealth('standard')).toBeLessThan(wealth('major'));
    expect(recipeOfResident({ id: 1, identity: { ancestryId: 'merfolk' } }, 'lumeshire')).toBeNull();
  });

  it('answer as before for a resident without options, and with empty ones', () => {
    const resident = { id: 7, sex: 'f', age: 40, role: 'trader', tier: 'basic', identity: { ancestryId: 'dwarf' } };
    const recipe = recipeOfResident(resident, 'stonehold')!;
    expect(Object.keys(recipe)).toEqual(['revision', 'npcId', 'race', 'sexPresentation', 'ageYears', 'context']);
    expect(recipe).toMatchObject({ revision: 1, npcId: '7', race: 'dwarf', sexPresentation: 1 });
    expect(recipeOfResident(resident, 'stonehold', {})).toEqual(recipe);
    expect(recipeOfResident({ ...resident, revision: 3 }, 'stonehold')!.revision).toBe(3);
  });

  it('take what a town has settled about a resident', () => {
    const resident = { id: 7, sex: 'male', age: 70, tier: 'major', revision: 1, identity: { ancestryId: 'orc' } } as const;
    expect(recipeOfResident(resident, 'lumeshire', { profession: 'smith', revision: 3, tool: 'axe', shared: true })).toEqual({
      revision: 3, npcId: '7', race: 'orc', sexPresentation: 0, context: { profession: 'smith', culture: 'lumeshire' }, overrides: { wear: { right: 'axe', left: 'none' } }
    });
    const old = recipeOfResident(resident, 'lumeshire', { profession: 'smith' })!;
    expect(old.context!.profession).toBe('smith');
    expect(old.ageYears).toBeGreaterThan(0);
    expect(old).not.toHaveProperty('overrides');
    const young = { ...resident, age: 20, tier: 'basic' };
    const shared = (one: object) => normalizeNpcRecipe(recipeOfResident(one as typeof resident, 'lumeshire', { profession: 'smith', shared: true })!);
    expect(shared(young)).toEqual(shared(resident));
    expect(() => recipeOfResident(resident, 'lumeshire', { profession: 'astronaut' })).toThrow('Unknown profession');
    for (const profession of PROFESSION_IDS) expect(recipeOfResident(resident, 'lumeshire', { profession })!.context!.profession).toBe(profession);
  });

  it('take seed for seedSalt, and refuse two that differ', () => {
    const [seed, salt] = [normalizeNpcRecipe({ npcId: 'anna', seed: 5 }), normalizeNpcRecipe({ npcId: 'anna', seedSalt: 5 })];
    expect(seed).toEqual(salt);
    expect(JSON.parse(serializeNpcRecipe(seed))).toMatchObject({ format: 'drusniel-npc', schemaVersion: 1, seedSalt: 5 });
    expect(JSON.parse(serializeNpcRecipe(seed))).not.toHaveProperty('seed');
    expect(normalizeNpcRecipe({ npcId: 'anna', seed: 5, seedSalt: 5 })).toEqual(salt);
    expect(() => normalizeNpcRecipe({ npcId: 'anna', seed: 5, seedSalt: 6 })).toThrow('have to be equal');
  });
});

describe('projects', () => {
  it('come back as they were saved', () => {
    const project = startProject();
    expect(normalizeProject(JSON.parse(JSON.stringify(project)))).toEqual(project);
  });

  it('are mended when a file holds nonsense', () => {
    const project = normalizeProject({ mode: 'moon', playing: { clip: 'fly', speed: 99 }, scene: { ground: 'lava', exposure: -4 }, plaza: { people: 1e9, culture: 'x' } });
    expect(project.mode).toBe('person');
    expect(project.playing.clip).toBe('idle');
    expect(project.playing.speed).toBeLessThanOrEqual(2);
    expect(project.scene.ground).toBe('studio');
    expect(project.plaza.people).toBeLessThanOrEqual(1000);
    expect(() => normalizeProject('text')).toThrow();
  });

  it('have a trade for every library entry', () => {
    for (const { id } of NPC_PRESETS) expect(() => resolveNpc(normalizeNpcRecipe(presetRecipe(id, 'p')))).not.toThrow();
  });
});
