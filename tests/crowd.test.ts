import * as THREE from 'three/webgpu';
import { expect, it } from 'vitest';
import { bakeMotion, buildNpcMesh, normalizeNpcRecipe, resolveNpc } from '../src/library/index';
import { townsfolk } from '../src/library/presets';
import { createNpcCrowd } from '../src/library/three/index';

it('a crowd draws near people finer than far ones, and nobody who is hidden or gone', () => {
  const dna = resolveNpc(normalizeNpcRecipe(townsfolk('Crowd', 'lumeshire', 1)[0]!));
  const look = { dna, middle: buildNpcMesh(dna, 'middle'), far: buildNpcMesh(dna, 'far'), motion: bakeMotion(dna) };
  const crowd = createNpcCrowd([look], { copies: 8, simpler: 13, gone: 60 });
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 500);
  camera.position.set(0, 1.5, 0);
  camera.lookAt(0, 1.5, -10);
  camera.updateMatrixWorld();
  const people = [-5, -30, -100, 20].map((z) => {
    const person = crowd.join(0, 0, 0);
    person.z = z;
    return person;
  });
  crowd.update(0.1, camera);
  expect(crowd.drawn).toMatchObject({ middle: 1, far: 1 });
  people[0]!.hidden = true;
  crowd.update(0.1, camera);
  expect(crowd.drawn).toMatchObject({ middle: 0, far: 1 });
  expect(() => crowd.join(0, 3)).toThrow(/colours/u);
  expect(() => crowd.join(4)).toThrow(/look/u);
  crowd.leave(people[1]!);
  crowd.update(0.1, camera);
  expect(crowd.drawn).toMatchObject({ middle: 0, far: 0 });
  expect(crowd.people).toHaveLength(3);
  crowd.dispose();
});
