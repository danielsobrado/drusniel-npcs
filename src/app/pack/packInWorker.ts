import { askWorker } from './askWorker';
import type { PackAnswer, PackOrder } from './pack.worker';
import type { Packing, Progress } from './packModel';

/** Packs a GLB beside the page, which goes on moving meanwhile. */
export function packInWorker(glb: ArrayBuffer, packing: Packing, webp: boolean, progress: Progress, signal?: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  if (packing === 'none' && !webp) return Promise.resolve(new Uint8Array(glb));
  const worker = new Worker(new URL('./pack.worker.ts', import.meta.url), { type: 'module' });
  return askWorker<PackOrder, PackAnswer, Uint8Array<ArrayBuffer>>(worker, { bytes: new Uint8Array(glb), packing, webp }, [glb], (answer, done, fail) => {
    if ('doing' in answer) progress(answer.doing);
    else if ('error' in answer) fail(new Error(answer.error));
    else done(answer.bytes as Uint8Array<ArrayBuffer>);
  }, signal);
}
