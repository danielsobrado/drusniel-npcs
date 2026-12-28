import { WebIO, type Document, type PrimitiveTarget } from '@gltf-transform/core';
import { EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization } from '@gltf-transform/extensions';
import { dedup, prune, quantize, reorder, resample } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

/** How small a model is made: as it is, with shorter numbers, or packed so that a reader has to know how. */
export type Packing = 'none' | 'short' | 'meshopt';

/** A picture made smaller, or nothing when it cannot be. */
export type Shrink = (image: Uint8Array, mime: string, exact: boolean) => Promise<Uint8Array | null>;
export type Progress = (doing: string) => void;

/** What must be the same before and after. */
export interface Contents {
  readonly triangles: number;
  readonly joints: number;
  readonly clips: readonly string[];
  /** Morph targets that move something. */
  readonly expressions: number;
  readonly pictures: number;
}

const MAGIC = 0x46546c67;

/** Throws when these are not the bytes of a whole GLB. */
export function checkGlb(bytes: Uint8Array): void {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 20 || view.getUint32(0, true) !== MAGIC) throw new Error('This is not a GLB.');
  if (view.getUint32(4, true) !== 2) throw new Error('Only GLB of version 2 can be packed.');
  if (view.getUint32(8, true) !== bytes.byteLength) throw new Error('This GLB is cut off.');
}

const moves = (target: PrimitiveTarget): boolean => {
  const moved = target.getAttribute('POSITION');
  return moved !== null && [...moved.getMinNormalized([]), ...moved.getMaxNormalized([])].some((value) => Math.abs(value) > 1e-4);
};

export function contentsOf(document: Document): Contents {
  const root = document.getRoot();
  const parts = root.listMeshes().flatMap((mesh) => mesh.listPrimitives());
  return {
    triangles: parts.reduce((sum, part) => sum + (part.getIndices() ?? part.getAttribute('POSITION'))!.getCount() / 3, 0),
    joints: root.listSkins().reduce((sum, skin) => sum + skin.listJoints().length, 0),
    clips: root.listAnimations().map((clip) => clip.getName()),
    expressions: parts.reduce((sum, part) => sum + part.listTargets().filter(moves).length, 0),
    pictures: root.listTextures().length
  };
}

export async function openGlb(bytes: Uint8Array): Promise<Document> {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  return reader().readBinary(bytes);
}

const reader = (): WebIO => new WebIO().registerExtensions([EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization]).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

/** Pictures as WebP, where that is smaller. */
async function shrinkPictures(document: Document, shrink: Shrink): Promise<void> {
  let any = false;
  const exact = new Set(document.getRoot().listMaterials().flatMap(material =>
    [material.getNormalTexture(), material.getOcclusionTexture(), material.getMetallicRoughnessTexture()]));
  for (const picture of document.getRoot().listTextures()) {
    const image = picture.getImage();
    if (!image || picture.getMimeType() === 'image/webp') continue;
    const smaller = await shrink(image, picture.getMimeType(), exact.has(picture));
    if (!smaller || smaller.byteLength >= image.byteLength) continue;
    picture.setImage(smaller).setMimeType('image/webp');
    any = true;
  }
  if (any) document.createExtension(EXTTextureWebP).setRequired(true);
}

/** Makes a GLB smaller without changing what is in it, reads the result back, and throws when anything is missing. */
export async function packModel(bytes: Uint8Array, packing: Packing, shrink: Shrink | null, progress: Progress = () => undefined): Promise<Uint8Array> {
  checkGlb(bytes);
  if (packing === 'none' && !shrink) return bytes;
  progress('Reading');
  const document = await openGlb(bytes);
  const before = contentsOf(document);
  if (shrink) {
    progress('Pictures');
    await shrinkPictures(document, shrink);
  }
  if (packing !== 'none') {
    progress('Numbers');
    await document.transform(
      dedup(), resample(), prune({ keepExtras: true, keepAttributes: true, keepLeaves: true }),
      ...(packing === 'meshopt' ? [reorder({ encoder: MeshoptEncoder, target: 'size' as const })] : []),
      quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14, quantizeWeight: 8 })
      // No `sparse()`: written together with short numbers, its values come back as nothing (glTF Transform 4.5.1).
    );
    if (packing === 'meshopt') document.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  }
  progress('Checking');
  const packed = await reader().writeBinary(document);
  const after = contentsOf(await openGlb(packed));
  if (JSON.stringify(after) !== JSON.stringify(before)) throw new Error(`Packing changed the model: ${JSON.stringify(before)} became ${JSON.stringify(after)}.`);
  return packed.byteLength < bytes.byteLength ? packed : bytes;
}
