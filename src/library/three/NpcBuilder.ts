import { resolveBeing, serializeBeing, type BeingRecipeInput, type DnaOf } from '../Being';
import realism from '../../config/realism.generated.json';
import locomotion from '../../config/locomotion.generated.json';
import type { NpcMesh } from '../NpcMesh';
import type { NpcParts, NpcReply, NpcRequest } from '../npcMessages';
import type { NpcLevel } from '../rig/bones';
import { uvVersion } from '../../config/materials.generated.json';
import { shapeKey } from '../shapeKey';
import type { NpcObjectOptions } from './BeingObject';
import { BuildQueue, moreUrgent, type BuildJob, type BuildPriority } from './BuildQueue';
import { stage, type ObjectOf } from './createNpc';
import type { CrowdLook } from './NpcCrowd';
import { PartsCache } from './PartsCache';

export interface NpcBuilderOptions {
  /** Threads to build on. Two by default. */
  readonly workers?: number;
  /** Makes a worker from `@drusniel/procedural-npc/worker`, for bundlers that want it done their own way. */
  readonly createWorker?: () => Worker;
  /** Bytes of finished bodies to keep for whoever asks for the same shape again. None by default. Their numbers are then shared: do not write to them. */
  readonly cacheBytes?: number;
  /** Most orders that may wait for a thread. */
  readonly queue?: number;
}

export interface BuildOptions {
  readonly dialogue?: boolean | undefined;
  /** `close` unless told. */
  readonly priority?: BuildPriority | undefined;
  /** Takes the order back. One that no thread has begun is never built. */
  readonly signal?: AbortSignal | undefined;
}

type Order = Omit<NpcRequest, 'id'>;
type Job = BuildJob<Order, NpcParts>;

interface Thread {
  worker: Worker;
  job: Job | null;
  id: number;
}

const spawn = (): Worker => new Worker(new URL('../worker.ts', import.meta.url), { type: 'module' });
const QUEUE = 512;

/** Builds people and creatures away from the thread that draws: the most urgent first, and nothing twice at a time. */
export class NpcBuilder {
  private readonly threads: Thread[];
  private readonly queue: BuildQueue<Order, NpcParts>;
  private readonly cache: PartsCache;
  private readonly createWorker: () => Worker;
  private next = 0;
  private closed = false;

  public constructor({ workers = 2, createWorker = spawn, cacheBytes = 0, queue = QUEUE }: NpcBuilderOptions = {}) {
    this.createWorker = createWorker;
    this.queue = new BuildQueue(queue);
    this.cache = new PartsCache(cacheBytes);
    this.threads = Array.from({ length: Math.max(1, workers) }, () => {
      const thread: Thread = { worker: createWorker(), job: null, id: 0 };
      this.listen(thread);
      return thread;
    });
  }

  /** Orders being built and waiting, and bytes kept. */
  public get state(): { readonly building: number; readonly waiting: number; readonly bytes: number } {
    return { building: this.threads.filter(({ job }) => job).length, waiting: this.queue.size, bytes: this.cache.bytes };
  }

  /** The numbers of somebody, before they are on stage. */
  public async mesh<Recipe extends BeingRecipeInput>(recipe: Recipe, level: NpcLevel = 'near', options?: BuildOptions): Promise<{ dna: DnaOf<Recipe>; mesh: NpcMesh }> {
    const { dna, parts } = await this.parts(recipe, [level], false, options);
    return { dna, mesh: parts.meshes[0] as NpcMesh };
  }

  /** Somebody with a skeleton of their own. */
  public async build<Recipe extends BeingRecipeInput>(recipe: Recipe, { level = 'near', priority, signal, dialogue, ...options }: NpcObjectOptions & BuildOptions & { readonly level?: NpcLevel } = {}): Promise<ObjectOf<Recipe>> {
    const { dna, mesh } = await this.mesh(recipe, level, { priority, signal, dialogue });
    return stage(dna, mesh, options) as ObjectOf<Recipe>;
  }

  /** Somebody of whom a crowd can show many. */
  public async look(recipe: BeingRecipeInput, options?: BuildOptions): Promise<CrowdLook> {
    const { dna, parts } = await this.parts(recipe, ['middle', 'far'], true, options);
    return { dna, middle: parts.meshes[0] as NpcMesh, far: parts.meshes[1] as NpcMesh, motion: parts.motion as Float32Array };
  }

  private async parts<Recipe extends BeingRecipeInput>(input: Recipe, levels: readonly NpcLevel[], motion: boolean, options: BuildOptions = {}): Promise<{ dna: DnaOf<Recipe>; parts: NpcParts }> {
    const dna = resolveBeing(input) as DnaOf<Recipe>;
    const realistic='appearance' in dna && dna.appearance?.revision===4;
    const dialogue=realistic && !!options.dialogue && levels.length===1 && levels[0]==='near';
    const key = JSON.stringify([uvVersion, levels, motion, shapeKey(dna), ...(realistic?[realism.version,locomotion.version,dialogue]:[])]);
    options.signal?.throwIfAborted();
    const parts = this.cache.get(key) ?? await this.order(key, { recipe: serializeBeing(input), levels, motion, ...(realistic?{buildProfile:key,dialogue}:{}) }, options);
    return { dna, parts };
  }

  private order(key: string, order: Order, { priority = 'close', signal }: BuildOptions): Promise<NpcParts> {
    if (this.closed) return Promise.reject(new Error('The builder was closed.'));
    return new Promise<NpcParts>((resolve, reject) => {
      const job = this.jobOf(key, order, priority);
      const stop = (): void => {
        job.waiting.delete(waiter);
        // One that is under way is finished and kept: a thread cannot be stopped half way.
        if (job.waiting.size === 0) this.queue.drop(job);
        reject(signal?.reason);
      };
      const done = (then: () => void): void => {
        signal?.removeEventListener('abort', stop);
        then();
      };
      const waiter = { resolve: (parts: NpcParts) => done(() => resolve(parts)), reject: (error: unknown) => done(() => reject(error)) };
      job.waiting.add(waiter);
      signal?.addEventListener('abort', stop, { once: true });
      this.dispatch();
    });
  }

  /** Whoever wants what is already being made waits for the same one. Without a cache everybody gets numbers of their own. */
  private jobOf(key: string, order: Order, priority: BuildPriority): Job {
    if (this.cache.keeps) {
      const same = this.threads.find(({ job }) => job?.key === key)?.job ?? this.queue.find(key);
      if (same) {
        same.priority = moreUrgent(same.priority, priority);
        return same;
      }
    }
    const job: Job = { key, order, priority, waiting: new Set() };
    this.queue.add(job);
    return job;
  }

  private dispatch(): void {
    for (;;) {
      const free = this.threads.filter(({ job }) => !job);
      const [thread] = free;
      const job = thread && this.queue.take(this.threads.length > 1 && free.length === 1);
      if (!thread || !job) return;
      thread.job = job;
      thread.id = this.next += 1;
      thread.worker.postMessage({ id: thread.id, ...job.order } satisfies NpcRequest);
    }
  }

  private listen(thread: Thread): void {
    const { worker } = thread;
    worker.onmessage = ({ data }: MessageEvent<NpcReply>) => {
      if (thread.worker !== worker || data.id !== thread.id || !thread.job) return;
      const { job } = thread;
      thread.job = null;
      if ('error' in data) settle(job, new Error(data.error));
      else if (data.buildProfile !== job.order.buildProfile ||
        data.meshes.length!==job.order.levels.length || data.meshes.some((m,i)=>m.level!==job.order.levels[i])) {
        settle(job,new Error('Stale NPC worker profile or detail level.'));
      } else {
        const parts = { meshes: data.meshes, motion: data.motion };
        this.cache.set(job.key, parts);
        for (const { resolve } of job.waiting) resolve(parts);
      }
      this.dispatch();
    };
    worker.onerror = (event) => {
      if (thread.worker !== worker || this.closed) return;
      const { job } = thread;
      thread.job = null;
      // Nobody knows what state it is in: a fresh one takes its place.
      worker.terminate();
      thread.worker = this.createWorker();
      this.listen(thread);
      if (job) settle(job, new Error(event.message || 'The worker that builds people failed.'));
      this.dispatch();
    };
  }

  public dispose(): void {
    this.closed = true;
    const jobs = [...this.queue.clear(), ...this.threads.flatMap(({ job }) => job ?? [])];
    for (const thread of this.threads) {
      thread.worker.terminate();
      thread.job = null;
    }
    for (const job of jobs) settle(job, new Error('The builder was closed.'));
    this.cache.clear();
  }
}

function settle({ waiting }: Job, error: Error): void {
  for (const { reject } of [...waiting]) reject(error);
}

export const createNpcBuilder = (options?: NpcBuilderOptions): NpcBuilder => new NpcBuilder(options);
