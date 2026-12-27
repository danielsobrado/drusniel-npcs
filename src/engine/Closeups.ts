import type { NpcMesh } from '../library/index';
import type { CrowdPerson } from '../library/three/index';

/** A body with a face, for as long as somebody is near. */
export interface CloseBody {
  dispose(): void;
}

export interface CloseupOptions<Body extends CloseBody> {
  /** Metres within which people get one, and past which it is taken back. */
  readonly near: number;
  readonly far: number;
  readonly most: number;
  /** Seconds to wait after a body could not be built; twice as long after every further failure, up to the second. */
  readonly retry: readonly [first: number, longest: number];
  readonly build: (person: CrowdPerson) => Promise<NpcMesh>;
  /** Puts the body on stage, doing what the person does. */
  readonly stage: (person: CrowdPerson, mesh: NpcMesh) => Body;
}

interface Entry<Body> {
  body: Body | null;
  gone: boolean;
}

/** Gives the nearest of a crowd a body with a face, and takes it back when they leave. The crowd draws them until it is there. */
export class Closeups<Body extends CloseBody> {
  private readonly entries = new Map<CrowdPerson, Entry<Body>>();
  private readonly meshes = new Map<number, Promise<NpcMesh>>();
  private readonly failures = new Map<number, { readonly times: number; readonly until: number }>();
  private clock = 0;

  public constructor(private readonly options: CloseupOptions<Body>) {}

  public *bodies(): Generator<readonly [CrowdPerson, Body]> {
    for (const [person, { body }] of this.entries) if (body) yield [person, body];
  }

  public get count(): number {
    return [...this.bodies()].length;
  }

  public update(seconds: number, people: readonly CrowdPerson[], away: (person: CrowdPerson) => number): void {
    this.clock += seconds;
    const { near, far, most } = this.options;
    for (const person of [...this.entries.keys()]) if (away(person) >= far) this.release(person);
    const room = most - this.entries.size;
    if (room <= 0) return;
    const next = people.filter((person) => !this.entries.has(person) && away(person) < near && (this.failures.get(person.look)?.until ?? 0) <= this.clock);
    for (const person of next.sort((a, b) => away(a) - away(b)).slice(0, room)) void this.bring(person);
  }

  private async bring(person: CrowdPerson): Promise<void> {
    const entry: Entry<Body> = { body: null, gone: false };
    this.entries.set(person, entry);
    const { look } = person;
    let mesh = this.meshes.get(look);
    if (!mesh) this.meshes.set(look, mesh = this.options.build(person));
    try {
      const built = await mesh;
      if (entry.gone) return;
      entry.body = this.options.stage(person, built);
      person.hidden = true;
      this.failures.delete(look);
    } catch (error) {
      if (this.meshes.get(look) === mesh) {
        this.meshes.delete(look);
        // Whoever waited for the same mesh failed with it: that counts once.
        if (!entry.gone) this.failed(look, error);
      }
      if (this.entries.get(person) === entry) this.entries.delete(person);
    }
  }

  private failed(look: number, error: unknown): void {
    const [first, longest] = this.options.retry;
    const times = (this.failures.get(look)?.times ?? 0) + 1;
    const wait = Math.min(longest, first * 2 ** (times - 1));
    this.failures.set(look, { times, until: this.clock + wait });
    console.warn(`The close body of look ${look} could not be made; trying again in ${wait} s.`, error);
  }

  private release(person: CrowdPerson): void {
    const entry = this.entries.get(person);
    if (!entry) return;
    entry.gone = true;
    entry.body?.dispose();
    person.hidden = false;
    this.entries.delete(person);
  }

  public clear(): void {
    for (const person of [...this.entries.keys()]) this.release(person);
    this.meshes.clear();
    this.failures.clear();
  }
}
