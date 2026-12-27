import { finishPicture, type RawPicture } from '../../library/three/finishPicture';

export type PictureAnswer = { readonly pixels: Uint8ClampedArray<ArrayBuffer> } | { readonly error: string };

const scope = self as unknown as { onmessage: ((event: MessageEvent<RawPicture>) => void) | null; postMessage(answer: PictureAnswer, transfer?: Transferable[]): void };
scope.onmessage = ({ data }) => {
  try {
    const pixels = finishPicture(data);
    scope.postMessage({ pixels }, [pixels.buffer]);
  } catch (error) {
    scope.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
