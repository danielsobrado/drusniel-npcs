import * as THREE from 'three/webgpu';
import TileWorker from './tile.worker?worker&inline';
import { pixels, tileRow, type Mip, type PixelPair } from './tilePixels';
import settings from '../../config/materials.generated.json';

export type MaterialMode = 'procedural' | 'reduced' | 'hybrid';
export interface Tiles { readonly surface: THREE.DataTexture; readonly detail: THREE.DataTexture }
const {tile,cache} = settings;
function texture(chain:Mip[]): THREE.DataTexture {
  const {data,width,height} = chain[0]!;
  const map = new THREE.DataTexture(data,width,height);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.mipmaps = chain;
  map.needsUpdate = true;
  return map;
}

const stats={ workerBuilds:0, fallbacks:0, peakBytes:0, builds:0, hits:0, cancellations:0, active:0, bytes:0, generationMs:0, downgraded:0 };
export const materialStats=()=>({...stats});
type Job = { users:number; ready:Promise<Tiles | undefined>; value?:Tiles; cancel?:()=>void };
const jobs=new WeakMap<object,Job>();
const fallback={};
const pause=()=>new Promise<void>(resolve=>setTimeout(resolve,0));

async function build(job:Job,n:number):Promise<PixelPair|undefined> {
  if (typeof Worker !== 'undefined') {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const pair = await new Promise<PixelPair|undefined>((resolve,reject) => {
        const worker = new TileWorker();
        job.cancel = () => { worker.terminate(); resolve(undefined); };
        worker.onerror = worker.onmessageerror = () => reject(new Error('NPC material worker failed'));
        worker.onmessage = (event:MessageEvent<PixelPair>) => resolve(event.data);
        timeout = setTimeout(()=>reject(new Error('NPC material worker timed out')),cache.workerTimeoutMs);
        worker.postMessage(n);
      });
      if (pair) stats.workerBuilds++;
      return pair;
    } catch (error) {
      console.warn('Using cooperative NPC material generation',error);
    } finally {
      clearTimeout(timeout);
      job.cancel?.();
      delete job.cancel;
    }
  }
  stats.fallbacks++;
  const a = new Uint8Array(n*n*4), b = new Uint8Array(a.length);
  let frame = performance.now();
  for (let y=0; y<n; y++) {
    if (!job.users) return;
    tileRow(a,b,n,y);
    if (performance.now()-frame>cache.mainThreadMsPerFrame) {
      await pause();
      frame = performance.now();
    }
  }
  return job.users ? pixels(a,b,n) : undefined;
}

async function generate(job:Job):Promise<Tiles|undefined>{
  await pause();
  const start=performance.now();
  let n=tile.resolution;
  const budget=Math.min(cache.uploadKiBPerFrame*1024,cache.cpuMiB*1048576,cache.gpuMiB*1048576);
  while(n>=tile.cells*2 && n*n*8*4/3>budget) n/=2;
  if(n<tile.cells*2){ stats.downgraded++; return; }
  if (n<tile.resolution) stats.downgraded++;
  const pair = job.users ? await build(job,n) : undefined;
  if (!job.users || !pair) { stats.cancellations++; return; }
  const surface=texture(pair.surface);
  const detail=texture(pair.detail);
  stats.bytes+=8*(4*n*n-1)/3;
  stats.peakBytes=Math.max(stats.peakBytes,stats.bytes);
  stats.generationMs=performance.now()-start;
  stats.builds++;
  return job.value={surface,detail};
}

/** One bounded pair per renderer. The last user cancels or disposes the pair. */
export function acquireTiles(owner:object=fallback){
  let job=jobs.get(owner);
  if(!job){
    job={users:0,ready:Promise.resolve(undefined)};
    jobs.set(owner,job);
    job.ready=generate(job).catch(error=>{console.warn('NPC tile generation failed',error);return undefined;});
  } else stats.hits++;
  job.users++;
  stats.active++;
  let released=false;
  return {ready:job.ready,release(){
    if(released)return;
    released=true;
    stats.active--;
    if(--job.users)return;
    jobs.delete(owner);
    job.cancel?.();
    if(job.value){
      const {surface,detail}=job.value;
      stats.bytes-=8*(4*surface.image.width**2-1)/3;
      surface.dispose();
      detail.dispose();
    }
  }};
}
