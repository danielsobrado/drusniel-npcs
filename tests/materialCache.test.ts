import { expect, it } from 'vitest';
import { acquireTiles, materialStats } from '../src/library/three/materialTiles';
import { portraitMaterial } from '../src/library/three/material';

it('shares mip chains by owner, swaps on completion and cancels abandoned builds', async () => {
  const initial = materialStats();
  const owner = {};
  const lease = acquireTiles(owner);
  let installed = false;
  const material = portraitMaterial({materialOwner: owner, materialMode: 'hybrid', onMaterialReady: () => { installed = true; }});
  const tiles = await lease.ready;
  await Promise.resolve();
  expect(installed).toBe(true);
  expect(tiles?.surface.mipmaps?.at(-1)?.width).toBe(1);
  expect(materialStats().hits).toBe(initial.hits+1);
  lease.release();
  lease.release();
  expect(materialStats().bytes).toBeGreaterThan(initial.bytes);
  material.dispose();
  const abandoned = acquireTiles(owner);
  abandoned.release();
  expect(await abandoned.ready).toBeUndefined();
  expect(materialStats()).toMatchObject({bytes:initial.bytes, active:initial.active, cancellations:initial.cancellations+1});
});

it('shares a speaker shader, removes stale listeners and keeps owners separate', async () => {
  const { acquirePortrait } = await import('../src/library/three/portraitMaterials');
  const owner = {};
  const before = materialStats();
  const lease = acquireTiles(owner);
  let completions = 0;
  const options = {materialOwner:owner, materialMode:'hybrid' as const, onMaterialReady:()=>{ completions++; }};
  const one = acquirePortrait(options,'near');
  const two = acquirePortrait(options,'near');
  const other = acquirePortrait({...options,materialOwner:{}},'near');
  expect(one.material).toBe(two.material);
  expect(other.material).not.toBe(two.material);
  one.release();
  one.release();
  other.release();
  await lease.ready;
  lease.release();
  expect(completions).toBe(1);
  expect(materialStats().active).toBe(before.active+1);
  two.release();
  expect(materialStats().bytes).toBe(before.bytes);
});

it('restores palette capacity when a crowd reservation fails', async () => {
  const { LookTable } = await import('../src/library/three/LookTable');
  const { resolveNpc, normalizeNpcRecipe } = await import('../src/library');
  const table = new LookTable();
  const dna = resolveNpc(normalizeNpcRecipe({npcId:'resident'}));
  const size = table.texture.image.height;
  expect(()=>table.takeMany(Array(size+1).fill(dna))).toThrow(/at once/);
  expect(new Set(table.takeMany(Array(size).fill(dna))).size).toBe(size);
  table.texture.dispose();
});

it('attaches sheen, clearcoat, and hair anisotropy in procedural mode too', async () => {
  const { npcMaterial } = await import('../src/library/three/material');
  const before = materialStats().active;
  const material = npcMaterial();
  // Detail tiles are for those who ask for `hybrid`: on everybody they draw stripes across hair and skin.
  expect(materialStats().active).toBe(before);
  // An alpha test makes three.js reckon the whole colour again for every shadow.
  expect(material.alphaTest).toBe(0);
  expect(material.maskNode).not.toBeNull();
  expect(material.anisotropyNode).not.toBeNull();
  expect(material.sheenNode).not.toBeNull();
  expect(material.sheenRoughnessNode).not.toBeNull();
  expect(material.clearcoatNode).not.toBeNull();
  expect(material.clearcoatRoughnessNode).not.toBeNull();
});
