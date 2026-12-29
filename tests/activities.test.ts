import { expect, it } from 'vitest';
import settings from '../src/config/activities.generated.json';
import { ACTIVITIES, RACE_IDS, toolContact, NPC_CLIPS, NpcMotion, bakeMotion, normalizeNpcRecipe, resolveNpc, skeletonOf } from '../src/library';
import { BAKED_FRAMES, bakedRow, bakedTexels } from '../src/library/motion/bakeMotion';
import { CrowdPerson, TownActivities, TownRoutine, createNpcClips } from '../src/library/three';
import { createPlazaProps } from '../src/engine/plazaProps';
import { Strollers } from '../src/engine/Strollers';
import type { NpcCrowd } from '../src/library/three';

const resident = (npcId:string,energy:number) => resolveNpc(normalizeNpcRecipe({npcId, revision:2,
  overrides:{wear:{left:'none',right:'none'},manner:{energy}}}));
const one = resident('customer',0.79);
const two = resident('shopkeeper',1.25);
const actor = (look:number) => new CrowdPerson(look,0,new NpcMotion(look ? two : one),0);

it('bakes and exports a distinct, finite pose for each activity after the legacy rows', () => {
  const motion = new NpcMotion(one);
  const baked = bakeMotion(one);
  const stride = 4*bakedTexels(skeletonOf(one).rig);
  expect(baked.length).toBe(NPC_CLIPS.length*BAKED_FRAMES*stride);
  expect(baked.every(Number.isFinite)).toBe(true);
  const poses = new Set<string>();
  for (const clip of ACTIVITIES) {
    const first = stride*bakedRow(motion,clip);
    expect(first).toBeGreaterThanOrEqual(8*BAKED_FRAMES*stride);
    const middle = first+stride*BAKED_FRAMES/2;
    const pose = baked.slice(middle,middle+stride);
    expect(pose).not.toEqual(baked.slice(first,first+stride));
    poses.add(pose.join(','));
  }
  expect(poses.size).toBe(ACTIVITIES.length);
  expect(createNpcClips(one,ACTIVITIES).map(c=>c.name)).toEqual(ACTIVITIES);
});

it.each(['market','practice'] as const)('synchronizes %s partners across cadence differences and long frames', name => {
  const a=actor(0), b=actor(1);
  const routine = new TownRoutine(name,[a,b]);
  const seen = new Set<string>();
  for (const delta of [0.1,54.2,...Array<number>(120).fill(0.25)]) {
    routine.step(delta);
    a.advance(delta);
    b.advance(delta);
    expect(a.phase).toBeCloseTo(b.phase,7);
    seen.add(a.doing+'/'+b.doing);
  }
  expect(seen.has(name==='market' ? 'buy/sell' : 'strike/block')).toBe(true);
  routine.release();
  expect(a.doing).toBe('idle');
  expect(()=>new TownRoutine(name,[a])).toThrow();
});

it('keeps the requested population and assigns paired and solo work in the square', () => {
  const people: CrowdPerson[] = [];
  const crowd = { join(look:number) { const person = actor(look); people.push(person); return person; } } as unknown as NpcCrowd;
  const props = createPlazaProps('test',17,['#335577'],[one,two]);
  try {
    const town = new Strollers(crowd,[one,two],()=>0,props.obstacles,props.posts,
      {people:120,animals:0,breeds:0,radius:17,stand:0.3,work:0.16,seed:'test'});
    expect(people).toHaveLength(120);
    const seen = new Set<string>();
    for (let i=0;i<60;i++) {
      town.step(0.4,null);
      for (const person of people) {person.advance(0.4); seen.add(person.doing);}
    }
    for (const clip of ['harvest','sow','craft','buy','sell','strike','block','dodge']) expect(seen.has(clip),clip).toBe(true);
  } finally {props.dispose();}
});

it.each(RACE_IDS)('adapts tool contact to %s proportions',race=>{
  for (const [clip,right] of [['dig','fork'],['chop','axe']] as const) {
    const dna = resolveNpc(normalizeNpcRecipe({npcId:'check',race,revision:2,overrides:{wear:{right}}}));
    const {soil,penetration,stumpShare} = settings.contact;
    const target = clip==='dig' ? soil-penetration : dna.body.height*stumpShare;
    expect(toolContact(dna,clip)[1]).toBeCloseTo(target,3);
    expect(toolContact(dna,clip,0.27)[1]).toBeGreaterThan(target);
  }
});

it('matches only stopped neighbours and releases both on departure',()=>{
  const town = new TownActivities(), a = actor(0), b = actor(1);
  b.x = 1.5;
  town.set(a,'buy',one.wear);
  town.set(b,'sell',two.wear);
  town.step(0.1);
  expect([a.doing,b.doing]).toEqual(['greet','greet']);
  expect(a.yaw).toBeGreaterThan(0);
  town.set(a,'walk',one.wear);
  expect([a.doing,b.doing]).toEqual(['walk','inspect']);
  town.set(a,'guard',one.wear);
  town.set(b,'guard',two.wear);
  town.step(3);
  expect([a.doing,b.doing]).toEqual(['strike','block']);
  town.remove(b);
  expect(a.doing).toBe('guard');
  town.set(a,'farm',{left:'none',right:'fork'});
  expect(a.doing).toBe('dig');
});

it('transfers once per market cycle, restores the displayed owner on seek and clears on release', () => {
  const buyer=actor(0),seller=actor(1);
  const routine=new TownRoutine('market',[buyer,seller]);
  const events:number[]=[];
  routine.onTransfer=cycle=>events.push(cycle);
  const {greet,inspect,sell,buy}=settings.seconds;
  const midpoint=greet+Math.max(inspect,sell)+Math.max(buy,sell)/2;
  expect(seller.marketHand).toBe('Left');
  routine.step(midpoint);
  expect(buyer.marketHand).toBe('Right');
  expect(seller.marketHand).toBeUndefined();
  expect(events).toEqual([0]);
  routine.seekSeconds(0);
  expect(seller.marketHand).toBe('Left');
  routine.step(midpoint);
  expect(events).toEqual([0]);
  routine.step(32);
  expect(events).toEqual([0,1]);
  routine.seekSeconds(100);
  expect(events).toEqual([0,1]);
  routine.release();
  expect([buyer.marketHand,seller.marketHand]).toEqual([undefined,undefined]);
});
