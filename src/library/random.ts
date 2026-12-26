/** cyrb128: a string as four 32-bit numbers. */
export function hash128(text: string): [number, number, number, number] {
  let a = 1779033703;
  let b = 3144134277;
  let c = 1013904242;
  let d = 2773480762;
  for (let i = 0; i < text.length; i += 1) {
    const k = text.charCodeAt(i);
    a = b ^ Math.imul(a ^ k, 597399067);
    b = c ^ Math.imul(b ^ k, 2869860233);
    c = d ^ Math.imul(c ^ k, 951274213);
    d = a ^ Math.imul(d ^ k, 2716044179);
  }
  a = Math.imul(c ^ (a >>> 18), 597399067);
  b = Math.imul(d ^ (b >>> 22), 2869860233);
  c = Math.imul(a ^ (c >>> 17), 951274213);
  d = Math.imul(b ^ (d >>> 19), 2716044179);
  a ^= b ^ c ^ d;
  return [a >>> 0, (b ^ a) >>> 0, (c ^ a) >>> 0, (d ^ a) >>> 0];
}

const WARM_UP = 12;

/** One stream of random numbers (sfc32). */
export class RandomStream {
  private a: number;
  private b: number;
  private c: number;
  private d: number;

  public constructor(seed: readonly [number, number, number, number]) {
    [this.a, this.b, this.c, this.d] = seed;
    for (let i = 0; i < WARM_UP; i += 1) this.next();
  }

  /** From 0 up to, but not, 1. */
  public next(): number {
    const t = (((this.a + this.b) | 0) + this.d) | 0;
    this.d = (this.d + 1) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = ((this.c << 21) | (this.c >>> 11)) + t | 0;
    return (t >>> 0) / 4294967296;
  }

  public between(low: number, high: number): number {
    return low + this.next() * (high - low);
  }

  /** Around `middle`, seldom farther than `spread` and never more than twice that. */
  public around(middle: number, spread: number): number {
    const bell = Math.sqrt(-2 * Math.log(1 - this.next())) * Math.cos(2 * Math.PI * this.next());
    return middle + Math.max(-2, Math.min(2, bell * 0.6)) * spread;
  }

  public pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.next() * list.length)] as T;
  }

  /** A key of `weights`, the heavier the likelier. */
  public weighted(weights: Readonly<Record<string, number>>): string {
    const entries = Object.entries(weights);
    let left = this.next() * entries.reduce((sum, [, weight]) => sum + weight, 0);
    for (const [key, weight] of entries) {
      left -= weight;
      if (left < 0) return key;
    }
    return entries[entries.length - 1]?.[0] ?? 'none';
  }
}

/**
 * A stream of its own for each thing that is decided. A trait added later draws from a new name, and so
 * nobody who already lives in a world changes their face or their coat.
 */
export function seedStream(npcId: string, name: string, salt = 0): RandomStream {
  return new RandomStream(hash128(`${npcId}\u0000${name}\u0000${salt}`));
}
