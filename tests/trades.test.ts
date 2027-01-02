import { rigOf } from '../src/library/rig/rigOf';
import { describe, it } from 'vitest';
import { PROFESSION_IDS } from '../src/library/catalog';
import { buildNpcMesh } from '../src/library/NpcMesh';
import { normalizeNpcRecipe } from '../src/library/NpcRecipe';
import { resolveNpc } from '../src/library/resolveNpc';
import { checkMesh } from './checkMesh';

describe('trades', () => {
  it('dresses every trade', () => {
    for (const profession of PROFESSION_IDS) {
      const dna = resolveNpc(normalizeNpcRecipe({ npcId: 'trade', context: { profession } }));
      checkMesh(buildNpcMesh(dna, 'middle'), profession, rigOf(dna.body.form));
    }
  });
});
