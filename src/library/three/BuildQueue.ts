/** What a build is for, the most urgent first: the body in hand, a file asked for, somebody near by, pictures of others, and what may be wanted later. */
export const BUILD_PRIORITIES = ['edit', 'export', 'close', 'variation', 'warm'] as const;
export type BuildPriority = (typeof BUILD_PRIORITIES)[number];

/** These never take the last free thread: somebody may be about to ask for something. */
const PATIENT: ReadonlySet<BuildPriority> = new Set(['variation', 'warm']);

export interface BuildJob<Order, Result> {
  readonly key: string;
  readonly order: Order;
  priority: BuildPriority;
  readonly waiting: Set<BuildWaiter<Result>>;
}

export interface BuildWaiter<Result> {
  readonly resolve: (result: Result) => void;
  readonly reject: (error: unknown) => void;
}

const rank = (priority: BuildPriority): number => BUILD_PRIORITIES.indexOf(priority);
export const moreUrgent = (a: BuildPriority, b: BuildPriority): BuildPriority => (rank(a) <= rank(b) ? a : b);

/** Orders that wait for a thread. The same one is only ever there once, and goes when nobody waits for it any more. */
export class BuildQueue<Order, Result> {
  private readonly jobs: BuildJob<Order, Result>[] = [];

  public constructor(private readonly limit: number) {}

  public get size(): number {
    return this.jobs.length;
  }

  public find(key: string): BuildJob<Order, Result> | undefined {
    return this.jobs.find((job) => job.key === key);
  }

  public add(job: BuildJob<Order, Result>): void {
    if (this.jobs.length >= this.limit) throw new Error(`Too many bodies are waiting to be built: ${this.limit}.`);
    this.jobs.push(job);
  }

  public drop(job: BuildJob<Order, Result>): void {
    const at = this.jobs.indexOf(job);
    if (at >= 0) this.jobs.splice(at, 1);
  }

  /** The most urgent, and of those the oldest. `last` when no other thread is free after this one. */
  public take(last: boolean): BuildJob<Order, Result> | undefined {
    const open = last ? this.jobs.filter(({ priority }) => !PATIENT.has(priority)) : this.jobs;
    const next = open.reduce<BuildJob<Order, Result> | undefined>((best, job) => (best && rank(best.priority) <= rank(job.priority) ? best : job), undefined);
    if (next) this.drop(next);
    return next;
  }

  public clear(): BuildJob<Order, Result>[] {
    return this.jobs.splice(0);
  }
}
