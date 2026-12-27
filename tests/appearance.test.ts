import { expect, it } from 'vitest';
import { buildNpcMesh, checkRig, moodShift, normalizeNpcRecipe, NPC_MOODS, parseNpcRecipe, resolveNpc, serializeNpcRecipe, shapeKey, skeletonOf } from '../src/library';
import { presetRecipe } from '../src/library/presets';
import { closureShift } from '../src/library/body/faceField';
import { jointOf } from '../src/library/rig/Frame';
import { resolveHeadLandmarks, globe } from '../src/library/body/landmarks';
import { axisAngle, add, length, rotate, sub, type Vec3 } from '../src/library/vec';
import art from '../src/config/appearance.generated.json';

const fixture = (id: string) => normalizeNpcRecipe({ ...presetRecipe(id, 'audit-' + id), revision: 2 });

it('keeps the original recipe distinct and changes no facial traits with a new trade', () => {
  const recipe = fixture('smith');
  expect(parseNpcRecipe(serializeNpcRecipe(recipe))).toEqual(recipe);
  const dna = resolveNpc(recipe);
  expect(shapeKey(resolveNpc({ ...recipe, revision: 1 }))).not.toEqual(shapeKey(dna));
  expect(resolveNpc({ ...recipe, context: { ...recipe.context, profession: 'guard' } }).face).toEqual(dna.face);
  expect(() => normalizeNpcRecipe({ ...recipe, revision: 3 as 2 })).toThrow();
});

it.each(['depth-warden','matron','border-pikeman','smith'])('%s has rigid eyes and gear, closing lids and a lined mouth', id => {
  const dna = resolveNpc(fixture(id));
  const mesh = buildNpcMesh(dna);
  const { joints, rig } = skeletonOf(dna);
  expect(checkRig(mesh,joints,rig)).toEqual([]);
  const { frame, head } = resolveHeadLandmarks(dna);
  const pivot = jointOf(frame,'LeftEye');
  expect(pivot).toEqual(head.world(globe(head,1)));
  const blocked = new Set<number>();
  for (const chart of mesh.charts) if (['headwear','teeth','eye','tusk','tool'].includes(chart.role!)) {
    for (let i=0; i<chart.count; i++) blocked.add(chart.start+i);
  }
  expect(mesh.charts.some(c => c.role === 'lip')).toBe(true);
  if (dna.wear.head === 'helmet') expect(mesh.charts.some(c=>c.role === 'headwear')).toBe(true);
  for (const mood of NPC_MOODS) expect(moodShift(dna,mesh,mood).vertices.some(v=>blocked.has(v))).toBe(false);
  const shift = closureShift(dna,mesh);
  const [a,b] = mesh.charts.filter(c=>c.role==='lid');
  const xyz = (v: Float32Array, i: number) => Array.from(v.slice(3*i,3*i+3)) as unknown as Vec3;
  for (let i=0;i<=a!.columns!;i++) {
    const j = shift.vertices.indexOf(a!.start+i);
    expect(j).toBeGreaterThanOrEqual(0);
    const p = add(xyz(mesh.position,a!.start+i),xyz(shift.position,j));
    const q = add(pivot,rotate(axisAngle([1,0,0],art.face.lidArc),sub(p,pivot)));
    expect(length(sub(q,xyz(mesh.position,b!.start+b!.count-1-b!.columns!+i)))).toBeLessThan(0.0002);
  }
});
