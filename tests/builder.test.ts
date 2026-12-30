import { expect, it } from 'vitest';
import { bodyKey, normalizeNpcRecipe, type NpcRecipe } from '../src/library/index';
import type { NpcParts, NpcRequest } from '../src/library/npcMessages';
import { createNpcBuilder, type NpcBuilderOptions } from '../src/library/three/index';

/** A worker that answers when it is told to. */
class SlowWorker {
  public onmessage: ((event: { data: unknown }) => void) | null = null;
  public onerror: ((event: { message: string }) => void) | null = null;
  public readonly asked: NpcRequest[] = [];
  public ended = false;
  public postMessage(request: NpcRequest): void {
    this.asked.push(request);
  }
  public answer(): void {
    const { id, levels, motion } = this.asked.at(-1)!;
    const list = (): Float32Array => new Float32Array(25);
    const meshes = levels.map((level) => ({ level, position: list(), normal: list(), uv: list(), skinIndex: list(), skinWeight: list(), traits: list(), index: new Uint32Array(3) }));
    this.onmessage?.({ data: { id, meshes, motion: motion ? list() : null } as unknown as NpcParts & { id: number } });
  }
  public terminate(): void {
    this.ended = true;
  }
}

function bench(options: NpcBuilderOptions = {}) {
  const workers: SlowWorker[] = [];
  const builder = createNpcBuilder({ workers: 1, cacheBytes: 1e6, createWorker: () => {
    const worker = new SlowWorker();
    workers.push(worker);
    return worker as unknown as Worker;
  }, ...options });
  return { builder, workers, asked: () => workers.flatMap((worker) => worker.asked.map(({ recipe }) => (JSON.parse(recipe) as { npcId: string }).npcId)) };
}
const who = (npcId: string, more: Partial<NpcRecipe> = {}): NpcRecipe => normalizeNpcRecipe({ npcId, ...more });
const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));

it('a hundred quick edits build the first and the last, before the six pictures that wait', async () => {
  const { builder, workers, asked } = bench();
  const pictures = Array.from({ length: 6 }, (_, i) => builder.mesh(who(`picture-${i}`), 'middle', { priority: 'variation' }));
  let last: AbortController | null = null;
  let given = 0;
  let shown = '';
  for (let i = 0; i < 100; i += 1) {
    last?.abort();
    last = new AbortController();
    void builder.mesh(who(`edit-${i}`), 'middle', { priority: 'edit', signal: last.signal }).then(() => (shown = `edit-${i}`), () => (given += 1));
  }
  for (let i = 0; i < 7; i += 1) {
    await settled();
    workers[0]!.answer();
  }
  await Promise.all(pictures);
  expect(asked()).toEqual(['picture-0', 'edit-99', 'picture-1', 'picture-2', 'picture-3', 'picture-4', 'picture-5']);
  expect([shown, given]).toEqual(['edit-99', 99]);
  expect(builder.state).toMatchObject({ building: 0, waiting: 0 });
  builder.dispose();
});

it('pictures never take the last free thread', async () => {
  const { builder, workers } = bench({ workers: 2 });
  for (let i = 0; i < 4; i += 1) void builder.mesh(who(`picture-${i}`), 'middle', { priority: 'variation' }).catch(() => undefined);
  await settled();
  expect(builder.state).toMatchObject({ building: 1, waiting: 3 });
  void builder.mesh(who('edit'), 'near', { priority: 'edit' }).catch(() => undefined);
  await settled();
  expect(workers.map(({ asked }) => asked.length)).toEqual([1, 1]);
  builder.dispose();
});

it('the same shape is built once, for everybody who asks and in every colour', async () => {
  const { builder, workers, asked } = bench();
  const twice = [builder.mesh(who('same')), builder.mesh(who('same'))];
  await settled();
  workers[0]!.answer();
  const [a, b] = await Promise.all(twice);
  expect(a!.mesh).toBe(b!.mesh);
  const dyed = await builder.mesh(who('same', { overrides: { palette: { main: '#aa2211' } } }));
  expect(dyed.mesh).toBe(a!.mesh);
  expect(dyed.dna.palette.main).toBe('#aa2211');
  expect(asked()).toEqual(['same']);
  builder.dispose();
});

it('without a cache everybody gets numbers of their own', async () => {
  const { builder, workers } = bench({ cacheBytes: 0 });
  const twice = [builder.mesh(who('own')), builder.mesh(who('own'))];
  for (let i = 0; i < 2; i += 1) {
    await settled();
    workers[0]!.answer();
  }
  const [a, b] = await Promise.all(twice);
  expect(a!.mesh).not.toBe(b!.mesh);
  expect(builder.state.bytes).toBe(0);
  builder.dispose();
});

it('keeps no more bytes than it may', async () => {
  const { builder, workers } = bench({ cacheBytes: 1500 });
  for (let i = 0; i < 5; i += 1) {
    const built = builder.mesh(who(`many-${i}`));
    await settled();
    workers[0]!.answer();
    await built;
  }
  expect(builder.state.bytes).toBeGreaterThan(0);
  expect(builder.state.bytes).toBeLessThanOrEqual(1500);
  builder.dispose();
});

it('a worker that dies fails its own order only, and another takes its place', async () => {
  const { builder, workers } = bench();
  const [first, second] = [builder.mesh(who('first')), builder.mesh(who('second'))];
  const failed = expect(first).rejects.toThrow('out of memory');
  await settled();
  workers[0]!.onerror?.({ message: 'out of memory' });
  await failed;
  expect([workers.length, workers[0]!.ended]).toEqual([2, true]);
  workers[1]!.answer();
  expect((await second).mesh.level).toBe('near');
  const again = builder.mesh(who('first'));
  await settled();
  workers[1]!.answer();
  await again;
  const cut = expect(builder.mesh(who('late'))).rejects.toThrow('closed');
  await settled();
  builder.dispose();
  await cut;
});

it('names a body by its shape, its levels and its movement, not by its colours', async () => {
  const [plain, dyed] = [who('key'), who('key', { overrides: { palette: { main: '#aa2211' } } })];
  expect(bodyKey(dyed, ['middle', 'far'], true)).toBe(bodyKey(plain, ['middle', 'far'], true));
  expect(new Set([bodyKey(plain, ['near']), bodyKey(plain, ['far']), bodyKey(plain, ['near'], true), bodyKey(who('other'), ['near'])]).size).toBe(4);
  // A realistic body is asked of the worker by its key, so this is the builder's own.
  const { builder, workers } = bench();
  const real = who('real', { revision: 4 });
  void builder.look(real).catch(() => undefined);
  await settled();
  expect(workers[0]!.asked[0]!.buildProfile).toBe(bodyKey(real, ['middle', 'far'], true));
  builder.dispose();
});
