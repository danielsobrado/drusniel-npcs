import { Document, WebIO } from '@gltf-transform/core';
import { expect, it } from 'vitest';
import { checkGlb, contentsOf, openGlb, packModel } from '../src/app/pack/packModel';
import { buildNpcMesh, moodShift, normalizeNpcRecipe, resolveNpc } from '../src/library/index';

/** A body with one expression, one movement and a picture that is not one. */
async function model(): Promise<Uint8Array> {
  const dna = resolveNpc(normalizeNpcRecipe({ npcId: 'pack' }));
  const mesh = buildNpcMesh(dna, 'middle');
  const smile = new Float32Array(mesh.position.length);
  const { vertices, position } = moodShift(dna, mesh, 'smile');
  vertices.forEach((v, i) => smile.set(position.subarray(i * 3, i * 3 + 3), v * 3));
  const document = new Document();
  const buffer = document.createBuffer();
  const list = (type: 'VEC3' | 'VEC4' | 'SCALAR' | 'MAT4', array: Float32Array | Uint16Array | Uint32Array) => document.createAccessor().setType(type).setArray(array as Float32Array<ArrayBuffer>).setBuffer(buffer);
  const material = document.createMaterial('skin').setBaseColorTexture(document.createTexture('colour').setImage(new Uint8Array(4000)).setMimeType('image/png'));
  const part = document.createPrimitive().setMaterial(material).setIndices(list('SCALAR', Uint32Array.from(mesh.index))).setAttribute('POSITION', list('VEC3', mesh.position)).setAttribute('NORMAL', list('VEC3', mesh.normal))
    .setAttribute('JOINTS_0', list('VEC4', new Uint16Array(mesh.skinWeight.length))).setAttribute('WEIGHTS_0', list('VEC4', Float32Array.from(mesh.skinWeight, (_, i) => (i % 4 === 0 ? 1 : 0))))
    .addTarget(document.createPrimitiveTarget('smile').setAttribute('POSITION', list('VEC3', smile)));
  const bone = document.createNode('Hips');
  const body = document.createNode('body').setMesh(document.createMesh('body').addPrimitive(part)).setSkin(document.createSkin().addJoint(bone).setSkeleton(bone).setInverseBindMatrices(list('MAT4', Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1))));
  document.createScene().addChild(bone).addChild(body);
  const sampler = document.createAnimationSampler().setInput(list('SCALAR', Float32Array.of(0, 1))).setOutput(list('VEC3', Float32Array.of(0, 0, 0, 0, 1, 0)));
  document.createAnimation('walk').addSampler(sampler).addChannel(document.createAnimationChannel().setTargetNode(bone).setTargetPath('translation').setSampler(sampler));
  return new WebIO().writeBinary(document);
}

it.each(['short', 'meshopt'] as const)('packing (%s) makes a model smaller and loses nothing', async (packing) => {
  const bytes = await model();
  const steps: string[] = [];
  const packed = await packModel(bytes, packing, () => Promise.resolve(new Uint8Array(1000)), (doing) => steps.push(doing));
  expect(packed.byteLength).toBeLessThan(bytes.byteLength * (packing === 'meshopt' ? 0.4 : 0.75));
  const contents = contentsOf(await openGlb(packed));
  expect(contents).toEqual(contentsOf(await openGlb(bytes)));
  expect(contents.expressions).toBe(1);
  expect(steps).toEqual(['Reading', 'Pictures', 'Numbers', 'Checking']);
});

it('keeps a picture that would grow, and refuses what is not a whole GLB', async () => {
  const bytes = await model();
  const kept = await openGlb(await packModel(bytes, 'none', () => Promise.resolve(new Uint8Array(9000))));
  expect(kept.getRoot().listTextures()[0]?.getMimeType()).toBe('image/png');
  expect(() => checkGlb(bytes.subarray(0, 900))).toThrow(/cut off/u);
  expect(() => checkGlb(new Uint8Array(40))).toThrow(/not a GLB/u);
});
