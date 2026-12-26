import { resolveBeing, serializeBeing, type BeingRecipeInput, type DnaOf } from '../Being';
import type { NpcMesh } from '../NpcMesh';
import type { NpcParts, NpcReply, NpcRequest } from '../npcMessages';
import type { NpcLevel } from '../rig/bones';
import type { CrowdLook } from './NpcCrowd';
import type { NpcObjectOptions } from './BeingObject';
import { stage, type ObjectOf } from './createNpc';

export interface NpcBuilderOptions {
  /** Threads to build on. Two by default. */
  readonly workers?: number;
  /** Makes a worker from `@drusniel/procedural-npc/worker`, for bundlers that want it done their own way. */
  readonly createWorker?: () => Worker;
}

interface Waiting {
  readonly resolve: (parts: NpcParts) => void;
  readonly reject: (error: Error) => void;
}

interface Thread {
  readonly worker: Worker;
  readonly waiting: Map<number, Waiting>;
}

const spawn = (): Worker => new Worker(new URL('../worker.ts', import.meta.url), { type: 'module' });

/** Builds people and creatures away from the thread that draws. */
export class NpcBuilder {
  private readonly threads: Thread[];
  private next = 0;

  public constructor({ workers = 2, createWorker = spawn }: NpcBuilderOptions = {}) {
    this.threads = Array.from({ length: Math.max(1, workers) }, () => {
      const thread: Thread = { worker: createWorker(), waiting: new Map() };
      thread.worker.onmessage = ({ data }: MessageEvent<NpcReply>) => {
        const waiting = thread.waiting.get(data.id);
        thread.waiting.delete(data.id);
        if ('error' in data) waiting?.reject(new Error(data.error));
        else waiting?.resolve(data);
      };
      thread.worker.onerror = (event) => {
        for (const { reject } of thread.waiting.values()) reject(new Error(event.message || 'The worker that builds people failed.'));
        thread.waiting.clear();
      };
      return thread;
    });
  }

  /** The numbers of somebody, before they are on stage. */
  public async mesh<Recipe extends BeingRecipeInput>(recipe: Recipe, level: NpcLevel = 'near'): Promise<{ dna: DnaOf<Recipe>; mesh: NpcMesh }> {
    const { dna, parts } = await this.parts(recipe, [level], false);
    return { dna, mesh: parts.meshes[0] as NpcMesh };
  }

  /** Somebody with a skeleton of their own. */
  public async build<Recipe extends BeingRecipeInput>(recipe: Recipe, { level = 'near', ...options }: NpcObjectOptions & { readonly level?: NpcLevel } = {}): Promise<ObjectOf<Recipe>> {
    const { dna, mesh } = await this.mesh(recipe, level);
    return stage(dna, mesh, options) as ObjectOf<Recipe>;
  }

  /** Somebody of whom a crowd can show many. */
  public async look(recipe: BeingRecipeInput): Promise<CrowdLook> {
    const { dna, parts } = await this.parts(recipe, ['middle', 'far'], true);
    return { dna, middle: parts.meshes[0] as NpcMesh, far: parts.meshes[1] as NpcMesh, motion: parts.motion as Float32Array };
  }

  private async parts<Recipe extends BeingRecipeInput>(input: Recipe, levels: readonly NpcLevel[], motion: boolean): Promise<{ dna: DnaOf<Recipe>; parts: NpcParts }> {
    const recipe = serializeBeing(input);
    const thread = this.threads.reduce((least, other) => (other.waiting.size < least.waiting.size ? other : least));
    const id = (this.next += 1);
    const parts = await new Promise<NpcParts>((resolve, reject) => {
      thread.waiting.set(id, { resolve, reject });
      thread.worker.postMessage({ id, recipe, levels, motion } satisfies NpcRequest);
    });
    return { dna: resolveBeing(input) as DnaOf<Recipe>, parts };
  }

  public dispose(): void {
    for (const { worker, waiting } of this.threads) {
      worker.terminate();
      for (const { reject } of waiting.values()) reject(new Error('The builder was closed.'));
      waiting.clear();
    }
  }
}

export const createNpcBuilder = (options?: NpcBuilderOptions): NpcBuilder => new NpcBuilder(options);
