import { expect, it, vi } from 'vitest';
import { ExportSession, type ExportSteps } from '../src/app/ExportSession';
import { buildMesh, normalizeNpcRecipe, resolveBeing, type BeingRecipeInput, type NpcLevel } from '../src/library/index';
import type { ExportChoice } from '../src/ui/ExportDialog';

const recipe = normalizeNpcRecipe({ npcId: 'export' });
const choice: ExportChoice = { level: 'far', textureSize: 512, packing: 'none', webp: false };
const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));
const never = new AbortController().signal;

function session(changes: Partial<ExportSteps> = {}) {
  const mesh = vi.fn(async (of: BeingRecipeInput, level: NpcLevel = 'near') => ({ dna: resolveBeing(of), mesh: buildMesh(resolveBeing(of), level) }));
  const steps = { builder: { mesh } as unknown as ExportSteps['builder'], model: vi.fn<ExportSteps['model']>(async () => new ArrayBuffer(8)), pack: vi.fn<ExportSteps['pack']>(async (glb) => new Uint8Array(glb)), download: vi.fn<ExportSteps['download']>(), ...changes };
  return { mesh, steps, session: new ExportSession({ recipe, name: 'anna' }, steps) };
}

it('opens without building anything itself, and exports the body it counted', async () => {
  const { mesh, steps, session: open } = session();
  const sizes = new Map<string, number>();
  open.measure((level, size) => sizes.set(level, size!.triangles));
  expect(sizes.size).toBe(0);
  await vi.waitFor(() => expect(sizes.size).toBe(3));
  await open.save(choice, () => undefined, never);
  expect(mesh).toHaveBeenCalledTimes(3);
  expect(vi.mocked(steps.model).mock.calls[0]![1].mesh!.index.length / 3).toBe(sizes.get('far'));
  expect(steps.download).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'anna-far.glb');
});

it.each(['model', 'pack'] as const)('cancelled during %s it gives no file, and can be asked again', async (step) => {
  let release: (() => void) | undefined;
  const held = vi.fn(async () => {
    await new Promise<void>((resolve) => (release = resolve));
    return new Uint8Array(8) as never;
  });
  const { steps, session: open } = session({ [step]: held });
  const cancel = new AbortController();
  const first = open.save(choice, () => undefined, cancel.signal);
  const failed = expect(first).rejects.toThrow('stop');
  await vi.waitFor(() => expect(held).toHaveBeenCalledOnce());
  cancel.abort(new Error('stop'));
  release!();
  await failed;
  expect(steps.download).not.toHaveBeenCalled();
  held.mockImplementation(async () => new Uint8Array(8) as never);
  await open.save(choice, () => undefined, never);
  expect(steps.download).toHaveBeenCalledOnce();
});

it('asked twice it makes one file, and closed it makes none', async () => {
  const twice = session();
  await Promise.all([1, 2].map(() => twice.session.save(choice, () => undefined, never)));
  expect(twice.steps.download).toHaveBeenCalledOnce();
  const closed = session();
  const failed = expect(closed.session.save(choice, () => undefined, never)).rejects.toThrow('closed');
  closed.session.close();
  await failed;
  await settled();
  expect(closed.steps.download).not.toHaveBeenCalled();
});

it('a body that could not be built is built anew the next time', async () => {
  const { mesh, steps, session: open } = session();
  mesh.mockRejectedValueOnce(new Error('worker'));
  await expect(open.save(choice, () => undefined, never)).rejects.toThrow('worker');
  await open.save(choice, () => undefined, never);
  expect(steps.download).toHaveBeenCalledOnce();
});
