import { expect, it } from 'vitest';
import {
  buildMesh,
  normalizeNpcRecipe,
  parseNpcRecipe,
  resolveNpc,
  serializeNpcRecipe,
  shapeKey,
  RACE_IDS
} from '../src/library';
import { formOf } from '../src/library/face/identity';
import { buildParts } from '../src/library/buildParts';
import { npcTransferables } from '../src/library/npcMessages';

it('keeps base identities stable and sculpts all six anatomies after overrides', () => {
  for (const race of RACE_IDS) {
    const recipe = normalizeNpcRecipe({ race, npcId: 'subject', revision: 4 });
    const base = resolveNpc({ ...recipe, revision: 3 }),
      dna = resolveNpc(recipe);
    expect(dna.appearance?.identity).toBe(base.appearance?.identity);
    expect(formOf(dna)?.anatomy).not.toEqual(formOf(base)?.anatomy);
    expect(formOf(dna)?.anatomy.eye.radius).toBe(formOf(base)?.anatomy.eye.radius);
    expect(shapeKey(dna)).toBe(shapeKey(resolveNpc(parseNpcRecipe(serializeNpcRecipe(recipe)))));
    expect(shapeKey(base)).not.toBe(shapeKey(dna));
  }
  expect(() => normalizeNpcRecipe({ npcId: 'x', revision: 4.5 as 4 })).toThrow();
});

it('keeps masks on the near mesh and transfers them with the dialogue result', () => {
  const recipe = normalizeNpcRecipe({ npcId: 'realism-orc-0', race: 'orc', revision: 4 });
  const dna = resolveNpc(recipe);
  const standard = buildMesh(dna, 'near');
  expect(standard.tissue?.some((v) => v > 0)).toBe(true);
  expect(buildMesh(dna, 'middle').tissue).toBeUndefined();
  const parts = buildParts({
    recipe: serializeNpcRecipe(recipe),
    levels: ['near'],
    motion: false,
    dialogue: true,
    buildProfile: 'dialogue'
  });
  const mesh = parts.meshes[0]!;
  expect(parts.buildProfile).toBe('dialogue');
  expect(npcTransferables(parts)).toContain(mesh.tissue!.buffer);
  expect(mesh.index.length).toBeGreaterThan(standard.index.length);
  expect(mesh.index.length / 3).toBeLessThanOrEqual(72000);
  expect(mesh.position.every(Number.isFinite)).toBe(true);
  expect(mesh.normal.every(Number.isFinite)).toBe(true);
}, 30000);
