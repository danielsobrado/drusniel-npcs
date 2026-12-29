import { seedStream } from '../random';
import { clamp, lerp, smooth } from '../vec';
import type { Turn } from './Stance';

export class EyeTiming {
  private readonly offset: number;
  private event = NaN;
  private blinkTimes: number[] = [];
  private fix = NaN;
  private drift: number[] = [];
  constructor(private readonly id: string) {
    this.offset = 1.5 * (this.draw('fix') + 1);
  }
  private draw(key: string): number {
    return seedStream(this.id, 'realism.1.' + key, 0).between(-1, 1);
  }
  public closure(time: number, right = false): number {
    const i = Math.floor(time / 3.8);
    if (i !== this.event) {
      this.event = i;
      this.blinkTimes = [i - 1, i, i + 1].map((k) => 3.8 * k + 0.7 * this.draw('blink.' + k) + 1.2);
    }
    let amount = 0;
    for (const start of this.blinkTimes) {
      const t = time - start - (right ? 0.009 : 0);
      amount = Math.max(amount, smooth(0, 0.065, t) * smooth(0.204, 0.089, t));
    }
    return amount;
  }
  public direction(look: Turn, time: number): Turn {
    const t = time + this.offset,
      i = Math.floor(t / 0.43);
    if (i !== this.fix) {
      this.fix = i;
      this.drift = ['y', 'p'].flatMap((axis) => [i - 1, i].map((k) => this.draw('fix.' + axis + '.' + k)));
    }
    const f = smooth(0, 0.035, t - i * 0.43);
    const offset = (j: number) => lerp(this.drift[j]!, this.drift[j + 1]!, f);
    return [clamp(look[0] + 0.002 * offset(2), -0.35, 0.35), clamp(look[1] + 0.004 * offset(0), -0.5, 0.5), 0];
  }
}
