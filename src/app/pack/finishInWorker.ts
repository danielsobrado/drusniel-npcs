import type { RawPicture } from '../../library/three/index';
import { askWorker } from './askWorker';
import type { PictureAnswer } from './picture.worker';

/** Finishes a baked picture beside the page. */
export const finishInWorker = (picture: RawPicture, signal?: AbortSignal): Promise<Uint8ClampedArray<ArrayBuffer>> =>
  askWorker<RawPicture, PictureAnswer, Uint8ClampedArray<ArrayBuffer>>(new Worker(new URL('./picture.worker.ts', import.meta.url), { type: 'module' }), picture, [picture.raw.buffer as ArrayBuffer], (answer, done, fail) => {
    if ('error' in answer) fail(new Error(answer.error));
    else done(answer.pixels);
  }, signal);
