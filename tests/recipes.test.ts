import { describe, expect, it } from 'vitest';
import { normalizeProject, startProject } from '../src/app/Project';
import { CULTURE_IDS, NPC_LIMITS, RACES, RACE_IDS, normalizeNpcRecipe, parseNpcRecipe, recipeOfResident, resolveNpc, serializeNpcRecipe } from '../src/library/index';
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
