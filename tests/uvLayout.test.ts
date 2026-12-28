import { expect, it } from 'vitest';
import { buildNpcMesh, normalizeNpcRecipe, resolveNpc } from '../src/library';
import { closureShift } from '../src/library/body/faceField';

it('retains the rest position and blink deformation on both sides of each seam', () => {
  const dna = resolveNpc(normalizeNpcRecipe({npcId:'uv-audit-1',race:'orc',revision:3}));
  const mesh = buildNpcMesh(dna);
  const blink = closureShift(dna,mesh);
  const shifts = new Map(Array.from(blink.vertices,(id,i)=>[id,blink.position.slice(3*i,3*i+3)] as const));
  let duplicates = 0;
  const seen = new Map<string,number>();
  for (const {start,portrait} of mesh.charts) if (portrait) {
    portrait.points.forEach((point,i)=>{
      const key = portrait.piece+'/'+point, id = start+i, previous = seen.get(key);
      if (previous !== undefined) {
        duplicates++;
        expect(mesh.position.slice(id*3,id*3+3)).toEqual(mesh.position.slice(previous*3,previous*3+3));
        expect(shifts.get(id)).toEqual(shifts.get(previous));
      }
      seen.set(key,id);
    });
  }
  expect(duplicates).toBeGreaterThan(0);
});
