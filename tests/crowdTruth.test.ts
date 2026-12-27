import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { bakeMotion, buildMesh, moverOf, normalizeNpcRecipe, resolveBeing, skeletonOf, type BeingRecipe } from '../src/library/index';
import { bendMesh } from '../src/library/rig/checkRig';
import { BAKED_FRAMES, bakedTexels } from '../src/library/motion/bakeMotion';
import { motionBounds } from '../src/library/motion/motionBounds';
import { createNpcCrowd, type CrowdLook, type CrowdPerson, type NpcCrowd, type NpcCrowdOptions } from '../src/library/three/index';
import { BEASTS, TRADES, type Fixture } from './fixtures';

const lookOf = (recipe: BeingRecipe): CrowdLook => {
  const dna = resolveBeing(recipe);
  return { dna, middle: buildMesh(dna, 'middle'), far: buildMesh(dna, 'far'), motion: bakeMotion(dna) };
};
const of = (list: readonly Fixture[], id: string): CrowdLook => lookOf(list.find((fixture) => fixture.id === id)!.recipe);
const guard = of(TRADES, 'guard');

function cameraAt(x: number, y: number, z: number, to: readonly [number, number, number]): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(50, 1.6, 0.1, 500);
  camera.position.set(x, y, z);
  camera.lookAt(...to);
  camera.updateMatrixWorld();
  return camera;
}
const adds = ({ people, drawn: { middle, far, flat, hidden, culled, gone } }: NpcCrowd): void => expect(middle + far + flat + hidden + culled + gone).toBe(people.length);
const drawnOf = ({ drawn: { middle, far, flat } }: NpcCrowd): number => middle + far + flat;
const crowdOf = (looks: readonly CrowdLook[], options?: NpcCrowdOptions): NpcCrowd => createNpcCrowd(looks, { castShadow: false, ...options });

describe('the box of a body', () => {
  it.each([...TRADES.filter((_, i) => i % 8 === 0), ...TRADES.filter(({ id }) => id === 'guard'), ...BEASTS].map((fixture) => [fixture.id, fixture] as const))('holds every vertex of a %s in every clip, between baked moments too', (_, { recipe }) => {
    const { dna, far, motion } = lookOf(recipe);
    const { rig, joints } = skeletonOf(dna);
    const mover = moverOf(dna);
    const shared = { ...far, skinIndex: far.skinIndex.map((bone) => rig.levels.middle.indexOf(rig.levels.far[bone]!)) };
    const { min, max } = motionBounds(shared, motion, bakedTexels(rig) * 4, mover.clips.length);
    let out = 0;
    for (const clip of mover.clips) for (let frame = 0; frame < BAKED_FRAMES; frame += 4) {
      const [a, b] = [frame, frame + 1].map((at) => bendMesh(far, joints, rig, mover.at({ clip, time: 0, phase: (at % BAKED_FRAMES) / BAKED_FRAMES }))) as [Float32Array, Float32Array];
      a.forEach((value, i) => {
        const between = (value + b[i]!) / 2;
        out = Math.max(out, min[i % 3]! - Math.min(value, between), Math.max(value, between) - max[i % 3]!);
      });
    }
    expect(out).toBeLessThan(1e-4);
  });
});

describe('a crowd', () => {
  it('leaves nobody out who reaches into the picture, wyvern and spear included', () => {
    const looks = [of(BEASTS, 'wyvern'), of(BEASTS, 'drake'), guard];
    const crowd = crowdOf(looks);
    const bodies = looks.map((look, i) => {
      const person = crowd.join(i, 0, 0);
      const clip = person.motion.clips.includes('fly') ? 'fly' : 'walk';
      person.play(clip);
      person.advance(1);
      person.phase = 0.25;
      person.yaw = 0.8;
      const { rig, joints } = skeletonOf(look.dna);
      return { person, bent: bendMesh(look.far, joints, rig, person.motion.at({ clip, time: 0, phase: 0.25 })) };
    });
    const point = new THREE.Vector3();
    let edges = 0;
    for (const [reach, up] of [[33, 0], [33, 14], [60, 0]] as const) for (let step = -60; step <= 60; step += 1) {
      const camera = cameraAt(0, 1.7, 0, [0, 1.7 + up, -reach]);
      const seen = bodies.filter(({ person, bent }) => {
        person.x = step * reach * 0.02;
        person.z = -reach;
        for (let i = 0; i < bent.length; i += 3) {
          const [c, s] = [Math.cos(person.yaw), Math.sin(person.yaw)];
          point.set(bent[i]! * c + bent[i + 2]! * s + person.x, bent[i + 1]!, bent[i + 2]! * c - bent[i]! * s + person.z).project(camera);
          if (Math.abs(point.x) < 1 && Math.abs(point.y) < 1 && point.z < 1) return true;
        }
        return false;
      });
      crowd.update(0, camera);
      if (seen.length > 0 && seen.length < bodies.length) edges += 1;
      expect(drawnOf(crowd), `${reach} m, step ${step}`).toBeGreaterThanOrEqual(seen.length);
      adds(crowd);
    }
    expect(edges).toBeGreaterThan(4);
    crowd.dispose();
  });

  it('makes room for more than it was made for, a draw call at a time, and refuses past its limit', () => {
    const crowd = crowdOf([guard], { copies: 8, limit: 17 });
    const camera = cameraAt(0, 1.7, 8, [0, 1, 0]);
    const people = Array.from({ length: 9 }, () => crowd.join(0, 0, 0));
    crowd.update(0.1, camera);
    expect(crowd.drawn).toMatchObject({ middle: 9, draws: 2 });
    for (let i = 0; i < 8; i += 1) crowd.join(0);
    expect(() => crowd.join(0)).toThrow(/full/u);
    crowd.update(0.1, camera);
    expect(crowd.drawn).toMatchObject({ middle: 17, draws: 3 });
    adds(crowd);
    for (const person of people) person.hidden = true;
    crowd.update(0.1, camera);
    expect(crowd.drawn).toMatchObject({ middle: 8, hidden: 9, draws: 1 });
    adds(crowd);
    crowd.dispose();
  });

  it('finds people where they are drawn when the crowd itself is moved and turned', () => {
    const crowd = crowdOf([guard]);
    crowd.position.set(400, 0, -90);
    crowd.rotation.y = 2;
    const person = crowd.join(0, 0, 0);
    [person.x, person.z] = [5, 3];
    const at = new THREE.Vector3(5, 1, 3).applyMatrix4(crowd.matrixWorld.compose(crowd.position, crowd.quaternion, crowd.scale));
    crowd.update(0, cameraAt(at.x, 1.7, at.z + 6, [at.x, 1, at.z]));
    expect(crowd.drawn).toMatchObject({ middle: 1, culled: 0 });
    crowd.update(0, cameraAt(at.x, 1.7, at.z + 6, [at.x, 1, at.z + 20]));
    expect(crowd.drawn).toMatchObject({ middle: 0, culled: 1 });
    crowd.dispose();
  });

  it('changes a body once at a border, not to and fro', () => {
    const crowd = crowdOf([guard], { simpler: 13, band: 0.03 });
    const person = crowd.join(0, 0, 0);
    const tierAt = (distance: number): CrowdPerson['tier'] => {
      crowd.update(0, cameraAt(0, 1, distance, [0, 1, 0]));
      adds(crowd);
      return person.tier;
    };
    expect([12, 13.2, 12.9, 13.3, 13.5, 13.1, 12.8, 12.5].map(tierAt)).toEqual(['middle', 'middle', 'middle', 'middle', 'far', 'far', 'far', 'middle']);
    crowd.dispose();
  });

  it('refuses a clip a body has not got and goes on as before', () => {
    const crowd = crowdOf([guard]);
    const person = crowd.join(0);
    expect(() => person.play('fly')).toThrow(/no clip "fly"/u);
    expect(person.doing).toBe('idle');
    crowd.dispose();
  });
});

it('a person of another recipe takes the same path', () => {
  const crowd = crowdOf([lookOf(normalizeNpcRecipe({ npcId: 'x' }))]);
  crowd.join(0);
  crowd.update(0.1, cameraAt(0, 1.7, 5, [0, 1, 0]));
  expect(crowd.drawn.middle).toBe(1);
  crowd.dispose();
});
