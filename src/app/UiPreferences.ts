import { LAB } from '../config/labConfig';
import type { Strength } from './variations';

const KEY = `${LAB.app.storageKey}.view`;
/** Exploring one people at one age is where most begin. */
const LOCKED = ['race', 'age'];

/** How somebody has set up the Lab for themselves. It belongs to the device, not the project. */
export class UiPreferences {
  public readonly folded: Set<string>;
  /** Whether variations are shown, and how far they go. */
  public variations = true;
  public strength: Strength = 'balanced';
  /** Whether a trade from the library is put on the person who is there. */
  public dress = false;
  private readonly locked: Set<string>;
  /** Locked because it was set by hand; gone with the next person. */
  private readonly held = new Set<string>();

  public constructor() {
    let raw: Record<string, unknown> = {};
    try {
      raw = (JSON.parse(window.localStorage.getItem(KEY) ?? '{}') as Record<string, unknown> | null) ?? {};
    } catch {
      // Unreadable preferences are the same as none.
    }
    const strings = (value: unknown, otherwise: string[]): string[] => (Array.isArray(value) ? value.filter((entry) => typeof entry === 'string') : otherwise);
    this.folded = new Set(strings(raw.folded, []));
    this.locked = new Set(strings(raw.locked, LOCKED));
    if (typeof raw.variations === 'boolean') this.variations = raw.variations;
    if (typeof raw.dress === 'boolean') this.dress = raw.dress;
    if (raw.strength === 'subtle' || raw.strength === 'wild') this.strength = raw.strength;
  }

  public isLocked(id: string): boolean {
    return this.locked.has(id) || this.held.has(id);
  }

  public setLocked(ids: readonly string[], locked: boolean): void {
    for (const id of ids) {
      this.held.delete(id);
      if (locked) this.locked.add(id);
      else this.locked.delete(id);
    }
    this.keep();
  }

  /** Locks what was just set by hand. False when it was locked already. */
  public hold(id: string): boolean {
    if (this.isLocked(id)) return false;
    this.held.add(id);
    return true;
  }

  public letGo(): void {
    this.held.clear();
  }

  public flipFolded(id: string): void {
    if (!this.folded.delete(id)) this.folded.add(id);
    this.keep();
  }

  public keep(): void {
    const { variations, strength, dress } = this;
    try {
      window.localStorage.setItem(KEY, JSON.stringify({ folded: [...this.folded], locked: [...this.locked], variations, strength, dress }));
    } catch {
      // The choice then lasts until reload.
    }
  }
}
