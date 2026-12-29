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
  expect(() => normalizeNpcRecipe({ ...recipe, revision: 5 as 2 })).toThrow();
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
  const [upper,lower] = mesh.charts.filter(c => c.role === 'lip');
  const n = (upper!.columns!+1)*3;
  expect(mesh.position.slice(upper!.start*3,upper!.start*3+n)).toEqual(mesh.position.slice((lower!.start+lower!.count)*3-n,(lower!.start+lower!.count)*3));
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
    const lowerId = b!.start+b!.count-1-b!.columns!+i;
    const k = shift.vertices.indexOf(lowerId);
    expect(k).toBeGreaterThanOrEqual(0);
    expect(length(sub(q,add(xyz(mesh.position,lowerId),xyz(shift.position,k))))).toBeLessThan(0.0002);
  }
});

it('keeps detailed parts transferable and prioritizes portrait charts', async () => {
  const { packAtlas } = await import('../src/library/three/atlas');
  const { npcTransferables } = await import('../src/library/npcMessages');
  const mesh = buildNpcMesh(resolveNpc(fixture('smith')));
  const pack = packAtlas(mesh.charts,2048,true);
  expect(pack.scales[0]).toBeGreaterThan(packAtlas(mesh.charts,2048).scale*1.24);
  expect(mesh.detail?.length).toBe(mesh.traits.length);
  expect(npcTransferables({ meshes:[mesh], motion:null }).includes(mesh.detail!.buffer as ArrayBuffer)).toBe(true);
});

it('fits detailed trades into existing level budgets', async () => {
  const { TRADES, rankOf, QUALITY_TESTS } = await import('./fixtures');
  for (const level of ['near','middle','far'] as const) {
    const counts = TRADES.map(({id}) => {
      const dna = resolveNpc(fixture(id));
      const mesh = buildNpcMesh(dna,level);
      const { joints,rig } = skeletonOf(dna);
      expect(checkRig(mesh,joints,rig),id).toEqual([]);
      return mesh.index.length / 3;
    });
    const limits = QUALITY_TESTS.budgets.trade[level];
    expect.soft(rankOf(counts,0.95),level+' p95').toBeLessThanOrEqual(limits.p95);
    expect.soft(Math.max(...counts),level+' maximum').toBeLessThanOrEqual(limits.most);
  }
}, 180000);

it('plants a raised foot, rejects impossible samples and clears pins on discontinuity', async () => {
  const { NpcMotion, FootContacts } = await import('../src/library');
  const motion = new NpcMotion(resolveNpc(fixture('smith')));
  const contacts = new FootContacts();
  const sample = (height: number) => () => ({ height, normal: [0,1,0] as Vec3 });
  const state = { clip:'walk' as const, phase:0.25, time:0 };
  const walk = (height: number) => motion.at({ ...state, ground: { sample:sample(height),yaw:0,origin:[0,0,0],contacts } });
  expect(walk(0.1).hip[1]! - motion.at(state).hip[1]!).toBeCloseTo(0.1,5);
  contacts.reset();
  expect(walk(2)).toEqual(motion.at(state));
});

it.each(['smith','salvage-ironsmith','tunnel-mason'])('%s strikes at the low point of the hammer arc', async id => {
  const { hammerContact } = await import('../src/library');
  const dna = resolveNpc(fixture(id));
  const contact = hammerContact(dna)[1];
  expect(contact).toBeGreaterThan(0.2);
  expect(hammerContact(dna,art.motion.anticipation)[1]).toBeGreaterThan(contact+0.1);
  expect(hammerContact(dna,0.55)[1]).toBeGreaterThan(contact);
});

it('fits each digit independently to the carried handle', async () => {
  const { fitGrip } = await import('../src/library/rig/grip');
  const dna = resolveNpc(fixture('smith'));
  const { frame } = resolveHeadLandmarks(dna);
  const fitted = fitGrip(frame,dna,'Right')!;
  expect(fitted).toHaveLength(5);
  expect(new Set(fitted.slice(0,4).map(pair => pair.join())).size).toBeGreaterThan(1);
  expect(fitGrip(frame,dna,'Left')).toBeUndefined();
});

it('projects identical clothing wear at the same rest point across detail levels', async () => {
  const { Figure } = await import('../src/library/body/Figure');
  const { panelWear } = await import('../src/library/body/wear');
  const dna = resolveNpc(fixture('smith'));
  const samples = (['near','middle','far'] as const).map(level => {
    const figure = new Figure(dna,level);
    const wear = panelWear(figure);
    expect(wear(0,0.8,-0.1)).toBe(0);
    return Array.from({length:10},(_,i) => wear(0,figure.frame.height*(0.35+i*0.03),0.18));
  });
  expect(Math.max(...samples[0]!)).toBeGreaterThan(0);
  expect(samples[0]).toEqual(samples[1]);
  expect(samples[0]).toEqual(samples[2]);
});

it('respects explicit clothing choices and preserves both locks when incompatible', () => {
  const recipe = fixture('border-pikeman');
  const locked = normalizeNpcRecipe({...recipe, overrides:{wear:{over:'apron'}}});
  expect(resolveNpc(locked).wear).toMatchObject({over:'apron',left:'none'});
  const both = normalizeNpcRecipe({...recipe, overrides:{wear:{over:'apron',left:'shield'}}});
  expect(resolveNpc(both).wear).toMatchObject({over:'none',left:'shield'});
  expect(parseNpcRecipe(serializeNpcRecipe(both)).overrides).toEqual(both.overrides);
});

it('samples live corrective weights in the exported talk loop', async () => {
  const {createNpcClips} = await import('../src/library/three/animation');
  const {NpcMotion} = await import('../src/library');
  const dna = resolveNpc(fixture('smith'));
  const motion = new NpcMotion(dna);
  const clip = createNpcClips(dna,['talk'],{blink:0,round:1,wide:2})[0]!;
  const track = clip.tracks.find(t=>t.name==='body.morphTargetInfluences')!;
  expect(track.getValueSize()).toBe(3);
  expect(track.values.slice(0,3)).toEqual(track.values.slice(-3));
  expect(Math.max(...track.values)).toBeGreaterThan(0.35);
  track.times.forEach((time,i) => {
    expect(track.values[i*3]).toBeCloseTo(motion.closure(i===track.times.length-1 ? 0 : time,undefined),4);
  });
});

it('replays a speaking braid without moving the root, corrupting normals or mutating cached data', async () => {
  const { NpcObject } = await import('../src/library/three/NpcObject');
  const dna = resolveNpc(normalizeNpcRecipe({...fixture('smith'),overrides:{hair:{style:'braid'},wear:{head:'none'}}}));
  const mesh = buildNpcMesh(dna);
  const rest = mesh.position.slice();
  const tied = mesh.charts.find(c=>c.role==='tied')!;
  const body = new NpcObject(dna,mesh);
  try {
    const sample = (p:number) => {
      body.hold('talk',p);
      return Float32Array.from(body.mesh.geometry.getAttribute('position').array);
    };
    const first = sample(0.15);
    const second = sample(0.62);
    expect(first[tied.start*3]).toBe(rest[tied.start*3]);
    expect(first[(tied.start+tied.count-1)*3]).not.toBe(second[(tied.start+tied.count-1)*3]);
    expect(sample(0.15)).toEqual(first);
    expect(mesh.position).toEqual(rest);
    expect(body.mesh.geometry.getAttribute('normal').array.every(Number.isFinite)).toBe(true);
  } finally { body.dispose(); }
});
