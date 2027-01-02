import { buildParts } from '../src/library/buildParts';
import { npcTransferables } from '../src/library/npcMessages';
import { createNpcClips } from '../src/library/three/animation';
import { NpcMotion } from '../src/library/motion/NpcMotion';
import { expect, it } from 'vitest';
import { buildNpcMesh, checkRig, moodShift, normalizeNpcRecipe, parseNpcRecipe, resolveNpc, serializeNpcRecipe, shapeKey, skeletonOf } from '../src/library';
import { closureShift } from '../src/library/body/faceField';
import { SURFACE } from '../src/library/body/detail';
import { portraitOf } from '../src/library/face/portrait';
import { checkMesh } from './checkMesh';

it.each(['goblin','orc'] as const)('builds one rigged %s identity across three levels', race => {
  const recipe = normalizeNpcRecipe({ npcId: 'anatomy', race, revision: 3, ageYears: 65,
    overrides: { marks: { ear: 'tornLeft', tusk: 'brokenRight' }, hair: { style: 'swept', beard: 'short' } } });
  expect(parseNpcRecipe(serializeNpcRecipe(recipe))).toEqual(recipe);
  const dna = resolveNpc(recipe);
  expect(shapeKey(dna)).not.toBe(shapeKey(resolveNpc({ ...recipe, revision: 2 })));
  const { joints, rig } = skeletonOf(dna);
  const near = buildNpcMesh(dna);
  let last = Infinity;
  for (const mesh of [near,buildNpcMesh(dna,'middle'),buildNpcMesh(dna,'far')]) {
    checkMesh(mesh,race,rig);
    expect(checkRig(mesh,joints,rig)).toEqual([]);
    expect(mesh.index.length).toBeLessThan(last);
    last = mesh.index.length;
    expect(mesh.charts.some(c => c.role === 'teeth')).toBe(mesh.level === 'near');
    expect(mesh.charts.some(c => c.portrait)).toBe(mesh.level === 'near');
    if (race === 'orc') expect(mesh.charts.some(c => c.role === 'tusk')).toBe(true);
    expect(mesh.detail!.some((kind,i) => i%4 === 0 && kind === SURFACE.portrait && mesh.detail![i+3]! > 0)).toBe(true);
    if (mesh.level !== 'near') expect(closureShift(dna,mesh).vertices.length).toBe(0);
  }
  const blink = closureShift(dna,near);
  const closed = near.position.slice();
  blink.vertices.forEach((v,i) => {
    for (let k=0;k<3;k++) closed[v*3+k]! += blink.position[i*3+k]!;
  });
  const point = new Map<number,number>();
  for (const chart of near.charts) if (chart.portrait?.piece === 0) {
    chart.portrait.points.forEach((id,i) => point.set(id,3*(chart.start+i)));
  }
  for (const lid of portraitOf(dna).rest.lids) {
    const rim = lid.skin.at(-1)!;
    for (let i=1;i<rim.length/2;i++) {
      const a = point.get(rim[i]!)!, b = point.get(rim[rim.length-i]!)!;
      for (let k=0;k<3;k++) expect(closed[a+k]).toBeCloseTo(closed[b+k]!,5);
    }
  }
  const rigid = new Set<number>();
  for (const { role, start, count } of near.charts) if (['tusk','teeth','eye','headwear'].includes(role!)) {
    for (let i=0;i<count;i++) rigid.add(start+i);
  }
  for (const mood of ['round','wide','angry','smile'] as const) {
    const shift = moodShift(dna,near,mood);
    expect(shift.position.some(v => Math.abs(v)>0.0001)).toBe(true);
    expect(shift.vertices.some(v => rigid.has(v))).toBe(false);
    expect(shift.normal.every(Number.isFinite)).toBe(true);
  }
});

it('exports a looping jaw track with the same speech samples as the skinned rig', () => {
  const dna = resolveNpc(normalizeNpcRecipe({ npcId: 'speaker', revision: 3, race: 'orc' }));
  const [talk] = createNpcClips(dna,['talk'],{ round: 0, wide: 1 });
  const jaw = talk!.tracks.find(t => t.name === 'Jaw.position')!;
  const mouth = talk!.tracks.find(t => t.name === 'body.morphTargetInfluences')!;
  expect(jaw.values.slice(0,3)).toEqual(jaw.values.slice(-3));
  expect(mouth.values.slice(0,2)).toEqual(mouth.values.slice(-2));
  expect(mouth.values.some(value => value > 0.1)).toBe(true);
  const motion = new NpcMotion(dna);
  const { joints,rig } = skeletonOf(dna);
  const bone = rig.index('Jaw');
  const rest = joints[bone]![2]-joints[rig.parents[bone]!]![2];
  jaw.times.slice(0,-1).forEach((time,i) => {
    const pose = motion.at({ clip: 'talk', time });
    expect(jaw.values[i*3+2]).toBeCloseTo(rest+pose.jawSlide!,5);
  });
});

it('transfers close-up expression buffers with a worker-built mesh', () => {
  const recipe = normalizeNpcRecipe({ npcId: 'worker', race: 'goblin', revision: 3 });
  const parts = buildParts({ recipe: serializeNpcRecipe(recipe), levels: ['near','far'], motion: false });
  const { meshes } = structuredClone(parts, { transfer: npcTransferables(parts) });
  const dna = resolveNpc(recipe);
  expect(meshes[0]!.charts.some(c => c.portrait)).toBe(false);
  expect(meshes[1]!.expressions).toBeUndefined();
  expect(closureShift(dna,meshes[0]!).vertices.length).toBeGreaterThan(0);
  expect(moodShift(dna,meshes[0]!,'wide').vertices.length).toBeGreaterThan(0);
});
