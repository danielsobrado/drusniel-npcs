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
