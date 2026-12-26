import { packModel, type Packing, type Shrink } from './packModel';

export interface PackOrder {
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly packing: Packing;
  readonly webp: boolean;
}
export type PackAnswer = { readonly doing: string } | { readonly bytes: Uint8Array } | { readonly error: string };

/** Normals show every fault of a picture, colours hide them. */
const QUALITY = { exact: 0.96, plain: 0.88 } as const;

const shrink: Shrink = async (image, mime, exact) => {
  const picture = await createImageBitmap(new Blob([image as Uint8Array<ArrayBuffer>], { type: mime }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const canvas = new OffscreenCanvas(picture.width, picture.height);
  canvas.getContext('2d')?.drawImage(picture, 0, 0);
  picture.close();
  const blob = await canvas.convertToBlob({ type: 'image/webp', quality: exact ? QUALITY.exact : QUALITY.plain });
  // A browser that cannot write WebP gives a PNG instead.
  return blob.type === 'image/webp' ? new Uint8Array(await blob.arrayBuffer()) : null;
};

const scope = self as unknown as { onmessage: ((event: MessageEvent<PackOrder>) => void) | null; postMessage(answer: PackAnswer, transfer?: Transferable[]): void };
scope.onmessage = ({ data: { bytes, packing, webp } }) => {
  packModel(bytes, packing, webp ? shrink : null, (doing) => scope.postMessage({ doing }))
    .then((packed) => scope.postMessage({ bytes: packed }, [packed.buffer as ArrayBuffer]))
    .catch((error: unknown) => scope.postMessage({ error: error instanceof Error ? error.message : String(error) }));
};
