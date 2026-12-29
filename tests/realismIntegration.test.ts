import { expect, it, vi } from 'vitest';
import { Group, PerspectiveCamera } from 'three/webgpu';
import { NpcMotion, resolveNpc, normalizeNpcRecipe } from '../src/library';
import { createNpc, CrowdPerson, ResidentDetail, type NpcBuilder } from '../src/library/three';

it('swaps a resident on the crowd clock and disposes a cancelled promotion', async () => {
  const recipe = { npcId: 'realism-orc-0', revision: 4, race: 'orc' } as const;
  const body = createNpc(recipe);
  const camera = new PerspectiveCamera();
  const parent = new Group();
  const member = new CrowdPerson(0, 0, new NpcMotion(resolveNpc(normalizeNpcRecipe(recipe))), 0.3);
  const build = vi.fn(async () => body);
  const detail = new ResidentDetail({ build } as unknown as NpcBuilder);
  const dispose = vi.spyOn(body, 'dispose');
  detail.watch({ parent, id: 'a', recipe, member });
  member.play('walk');
  detail.update(0.02, camera);
  expect(member.hidden).toBe(false);
  await vi.waitFor(() => expect(build).toHaveBeenCalledOnce());
  member.advance(0.02);
  expect(member.hidden).toBe(true);
  expect(body.doing.phase).toBe(member.phase);
  camera.position.z = 9;
  detail.update(0.2, camera);
  expect(dispose).toHaveBeenCalledOnce();
  expect(member.hidden).toBe(false);
  const late = createNpc(recipe, { level: 'middle' });
  const cleanup = vi.spyOn(late, 'dispose');
  build.mockResolvedValueOnce(late);
  camera.position.z = 1;
  detail.update(0.2, camera);
  detail.dispose();
  await vi.waitFor(() => expect(cleanup).toHaveBeenCalledOnce());
  expect(member.onAdvance).toBeUndefined();
  expect(parent.children).toHaveLength(0);
}, 30000);

it('builds a shared hybrid surface without mutating the builder mesh', async () => {
  const { buildMesh } = await import('../src/library');
  const { NpcObject } = await import('../src/library/three');
  const dna = resolveNpc(normalizeNpcRecipe({ npcId: 'eyes', race: 'goblin', revision: 4 }));
  const mesh = buildMesh(dna, 'near');
  const other = new NpcObject(dna, mesh, { materialMode: 'hybrid' });
  const actor = new NpcObject(dna, mesh, { materialMode: 'hybrid' });
  try {
    expect(actor.mesh.material).toBe(other.mesh.material);
    actor.play({ clip: 'walk', illumination: 0, rain: 1, gaze: [0.2, 0.2] });
    actor.update(0.01);
    expect(actor.mesh.geometry.getAttribute('position').array).not.toBe(mesh.position);
    expect(actor.mesh.geometry.getAttribute('position').array.every(Number.isFinite)).toBe(true);
    expect(other.mesh.geometry.getAttribute('position').array).toBe(mesh.position);
  } finally {
    actor.dispose();
    other.dispose();
  }
}, 30000);
