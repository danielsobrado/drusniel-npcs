import * as THREE from 'three/webgpu';
import { vec3 } from 'three/tsl';
import { describe, expect, it } from 'vitest';
import { BLOW, NpcMotion, PROFESSIONS, RACE_IDS, bakeMotion, buildMesh, normalizeNpcRecipe, resolveNpc, skeletonOf, type NpcClip, type NpcDna, type NpcRevision, type RaceId } from '../src/library';
import { BAKED_FRAMES, bakedRow } from '../src/library/motion/bakeMotion';
import { placeBones } from '../src/library/motion/skin';
import { NPC_PRESETS, townsfolk } from '../src/library/presets';
import { bendMesh } from '../src/library/rig/checkRig';
import { boneIndex } from '../src/library/rig/bones';
import { CrowdPerson, createNpc, createNpcClips, createNpcCrowd } from '../src/library/three';

const OUTLAWS = Object.keys(PROFESSIONS).filter((id) => PROFESSIONS[id]!.outlaw);
const fighter = (profession: string, race: RaceId = 'human', revision: NpcRevision = 2): NpcDna => resolveNpc(normalizeNpcRecipe({ npcId: 'fighter', race, revision, context: { profession } }));
const boneAt = (dna: NpcDna, clip: NpcClip, phase: number, bone: string) => placeBones(skeletonOf(dna).joints, new NpcMotion(dna).at({ clip, phase, time: 0 }))[boneIndex(bone)]!.at;

describe('somebody slain', () => {
  it.each(RACE_IDS.flatMap((race) => [...OUTLAWS, 'guard'].map((trade) => [race, trade] as const)))('lies on the ground with what they held: %s %s', (race, trade) => {
    const dna = fighter(trade, race), { joints, rig } = skeletonOf(dna), motion = new NpcMotion(dna);
    for (const level of ['middle', 'far'] as const) {
      const bent = bendMesh(buildMesh(dna, level), joints, rig, motion.at({ clip: 'fall', phase: 1, time: 0 }));
      const heights = Float32Array.from({ length: bent.length / 3 }, (_, i) => bent[i * 3 + 1]!).sort(), at = (share: number): number => heights[Math.floor(share * (heights.length - 1))]!;
      expect(at(0), level).toBeGreaterThan(-0.12 * dna.body.height);
      expect(Math.abs(at(0.04)), level).toBeLessThan((dna.body.form ? 0.07 : 0.05) * dna.body.height);
      // Who has an abdomen or a tail lies on their chest, and the knees of eight legs stay up.
      expect(at(1), level).toBeLessThan((dna.body.form ? 0.45 : 0.38) * dna.body.height);
    }
  });

  it.each([1, 2, 3, 4] as const)('goes over backwards and stays down, eyes shut: revision %i', (revision) => {
    const dna = fighter('bandit-bruiser', 'orc', revision), standing = boneAt(dna, 'fall', 0, 'Head'), lying = boneAt(dna, 'fall', 1, 'Head');
    expect(standing[1]).toBeGreaterThan(0.75 * dna.body.height);
    expect(lying[1]).toBeLessThan(0.2 * dna.body.height);
    expect(lying[2]).toBeLessThan(-0.6 * dna.body.height);
    expect(boneAt(dna, 'fall', 7, 'Head')).toEqual(lying);
    const body = createNpc({ npcId: 'fighter', race: 'orc', revision }, { level: 'far' });
    body.play({ clip: 'fall' });
    for (let i = 0; i < 60; i += 1) body.update(0.1);
    expect(body.bones[0]!.quaternion.x).toBeCloseTo(-Math.SQRT1_2, 3);
    body.dispose();
  });
});

it('a blow is drawn back and lands at the shares it says, whoever strikes', () => {
  for (const npcId of ['a', 'b', 'c']) {
    const dna = resolveNpc(normalizeNpcRecipe({ npcId, revision: 2, context: { profession: 'bandit-chief' } }));
    const reach = Array.from({ length: 101 }, (_, i) => boneAt(dna, 'strike', i / 100, 'RightHand')[2]);
    expect(Math.abs(reach.indexOf(Math.max(...reach)) / 100 - BLOW.lands)).toBeLessThanOrEqual(0.02);
    expect(reach[Math.round(BLOW.drawn * 100)]).toBeLessThan(reach[0]!);
  }
});

it('a hit throws somebody back and lets them stand again', () => {
  const dna = fighter('bandit-cutthroat'), head = (phase: number) => boneAt(dna, 'hurt', phase, 'Head');
  expect(head(0.2)[2]).toBeLessThan(head(0)[2] - 0.1);
  expect(Math.hypot(...head(1).map((value, k) => value - head(0)[k]!))).toBeLessThan(0.02);
});

describe('a clip that is done once', () => {
  const dna = fighter('bandit-chief'), motion = new NpcMotion(dna);

  it('begins at its beginning, ends, and is held without coming round', () => {
    const person = new CrowdPerson(0, 0, motion, 0.7), base = bakedRow(motion, 'fall'), out = new Float32Array(3);
    person.play('fall');
    expect(person.phase).toBe(0);
    expect(person.done).toBe(false);
    for (let i = 0; i < 40; i += 1) person.advance(0.1);
    expect(person.done).toBe(true);
    person.frames(out, 0, 0);
    expect([...out.subarray(0, 2)]).toEqual([base + BAKED_FRAMES - 1, base + BAKED_FRAMES - 1]);
    person.play('idle');
    person.advance(20);
    expect(person.done).toBe(false);
  });

  it('is baked and written to files up to its last pose', () => {
    const head = boneIndex('Root') * 4, [clip] = createNpcClips(dna, ['fall']), { values } = clip!.tracks.find(({ name }) => name === 'Root.quaternion')!;
    const last = motion.at({ clip: 'fall', phase: 1, time: 0 }).turns;
    expect(values[values.length - 4]).toBeCloseTo(last[head]!, 4);
    const baked = bakeMotion(dna), row = baked.length / (motion.clips.length * BAKED_FRAMES), at = (bakedRow(motion, 'fall') + BAKED_FRAMES - 1) * row;
    // The hips have gone over with the body.
    expect(Math.abs(baked[at + 5]!)).toBeLessThan(0.2);
  });
});

it('a host that keeps the time of a fight puts somebody at any moment of it', () => {
  const person = new CrowdPerson(0, 0, new NpcMotion(fighter('bandit-chief')), 0.7);
  person.pose('strike', BLOW.lands);
  person.advance(0.4);
  expect([person.doing, person.phase]).toEqual(['strike', BLOW.lands]);
  person.pose('strike', 1.25);
  expect(person.phase).toBeCloseTo(0.25);
  expect(() => person.pose('strike', NaN)).toThrow();
  person.play('strike');
  person.advance(0.1);
  expect(person.phase).toBeGreaterThan(0.25);
});

it('outlaws are there for who asks for them, and in no town', () => {
  expect(OUTLAWS).toHaveLength(5);
  for (const id of OUTLAWS) expect(NPC_PRESETS.some((preset) => preset.id === id)).toBe(true);
  expect(townsfolk('any', 'grukmar', 400).filter(({ context }) => OUTLAWS.includes(context!.profession!))).toEqual([]);
});

it('a crowd without lamps carries the light of each person', () => {
  const dna = fighter('guard'), look = { dna, middle: buildMesh(dna, 'middle'), far: buildMesh(dna, 'far'), motion: bakeMotion(dna) };
  const crowd = createNpcCrowd([look], { copies: 2, castShadow: false, lighting: ({ color, light }) => ({ color: color.mul(light[0].xyz.add(vec3(light[1].x))) }) });
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 500), light = Float32Array.from([1, 2, 3, 4, 5, 6, 7, 8]);
  camera.position.set(0, 1.5, 0);
  camera.updateMatrixWorld();
  Object.assign(crowd.join(0, 0, 0), { z: -4, light });
  Object.assign(crowd.join(0, 0, 0), { z: -5 });
  crowd.update(0, camera);
  const [body] = crowd.children.filter((child): child is THREE.Mesh => child instanceof THREE.Mesh && child.visible);
  const [first, second] = ['npcLight', 'npcLight2'].map((name) => body!.geometry.getAttribute(name) as THREE.InterleavedBufferAttribute);
  expect([0, 1, 2, 3].map((k) => [first!.getComponent(0, k), second!.getComponent(0, k)]).flat().sort()).toEqual([...light]);
  expect([first!.getX(1), second!.getW(1)]).toEqual([0, 0]);
  expect(first!.data).toBe((body!.geometry.getAttribute('npcPlace') as THREE.InterleavedBufferAttribute).data);
  crowd.dispose();
});
