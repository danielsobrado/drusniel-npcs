import type { PackAnswer, PackOrder } from './pack.worker';
import type { Packing, Progress } from './packModel';

/** Packs a GLB beside the page, which goes on moving meanwhile. The worker is there only as long as it takes. */
export function packInWorker(glb: ArrayBuffer, packing: Packing, webp: boolean, progress: Progress): Promise<Uint8Array<ArrayBuffer>> {
  if (packing === 'none' && !webp) return Promise.resolve(new Uint8Array(glb));
  const worker = new Worker(new URL('./pack.worker.ts', import.meta.url), { type: 'module' });
  return new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<PackAnswer>) => {
      if ('doing' in data) progress(data.doing);
      else if ('error' in data) reject(new Error(data.error));
      else resolve(data.bytes as Uint8Array<ArrayBuffer>);
    };
    worker.onerror = ({ message }) => reject(new Error(message || 'The model could not be packed.'));
    const order: PackOrder = { bytes: new Uint8Array(glb), packing, webp };
    worker.postMessage(order, [glb]);
  }).finally(() => worker.terminate());
}
