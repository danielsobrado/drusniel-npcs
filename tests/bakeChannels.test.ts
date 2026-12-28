import { expect, it } from 'vitest';
import { finishPicture } from '../src/library/three/finishPicture';
import { reduceTile } from '../src/library/three/tilePixels';

it('respects padded row strides and island ownership during dilation', () => {
  const raw = new Uint8Array(8*256);
  raw.set([255,0,0,255],256+12);
  raw.set([0,255,0,255],256+28);
  const pixels = finishPicture({raw, size:8, empty:[0,0,0], regions:[[0,0,4,8],[4,0,8,8]], padding:4});
  expect([...pixels.slice(44,52)]).toEqual([255,0,0,255,0,255,0,255]);
});

it('cancels opposite slopes and increases roughness with unresolved variance', () => {
  const pair = [255,128,64,100,0,127,64,200];
  const mip = reduceTile(new Uint8Array([...pair,...pair]),2,true);
  expect([mip[0],mip[1],mip[3]]).toEqual([128,128,150]);
  expect(mip[2]).toBeGreaterThan(64);
});

it('reduces mip protection only when the requested size needs it', async () => {
  const { packAtlas } = await import('../src/library/three/atlas');
  const charts = [{start:0,count:3,role:'face' as const,width:1,height:1}];
  expect(packAtlas(charts,512).gutter).toBe(4);
  expect(packAtlas(charts,8).gutter).toBe(2);
  expect(() => packAtlas(charts,2)).toThrow(/Try 4px/);
});

it('retries missed centroids with padded readbacks and resolves in linear space', async () => {
  const { missingSamples, recoverSamples } = await import('../src/library/three/coverage');
  const raw = new Uint8Array(4*256);
  const uv = new Float32Array([0.6,0.6,0.7,0.6,0.6,0.7]);
  const ids = missingSamples(raw,4,uv,new Uint32Array([0,1,2])).get(3)!;
  expect([...ids]).toEqual([10]);
  const samples = new Uint8Array(4*256);
  samples.set([255,255,255,255],0);
  samples.set([0,0,0,255],256);
  const offset = 2*256+8;
  expect(recoverSamples(raw,samples,4,ids,0)).toBe(0);
  expect([...raw.slice(offset,offset+4)]).toEqual([188,188,188,255]);
  expect(missingSamples(raw,4,uv,new Uint32Array([0,1,2])).size).toBe(0);
  recoverSamples(raw,samples,4,ids,1);
  expect([...raw.slice(offset,offset+4)]).toEqual([128,180,128,255]);
  samples.set([255,128,255,255],0);
  samples.set([0,127,255,255],256);
  recoverSamples(raw,samples,4,ids,2);
  expect([...raw.slice(offset,offset+4)]).toEqual([128,128,255,255]);
});
