import { describe, it } from 'vitest';
import { NPC_PIECES, type NpcSlot } from '../src/library/catalog';
import { buildNpcMesh } from '../src/library/NpcMesh';
import { normalizeNpcRecipe } from '../src/library/NpcRecipe';
import { resolveNpc } from '../src/library/resolveNpc';
import { checkMesh } from './checkMesh';

describe('pieces', () => {
  it('has every piece of every slot', () => {
    for (const slot of Object.keys(NPC_PIECES) as NpcSlot[]) for (const piece of NPC_PIECES[slot]) {
      checkMesh(buildNpcMesh(resolveNpc(normalizeNpcRecipe({ npcId: 'piece', overrides: { wear: { [slot]: piece } } })), 'near'), `${slot} ${piece}`);
    }
  });
});
