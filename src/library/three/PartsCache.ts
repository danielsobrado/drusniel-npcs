import type { NpcParts } from '../npcMessages';
import { npcTransferables } from '../npcMessages';

const sizeOf = (parts: NpcParts): number => npcTransferables(parts).reduce<number>((sum, list) => sum + (list as ArrayBuffer).byteLength, 0);

/** Bodies built lately, up to so many bytes; the one longest unused goes first. What is in it is shared and must not be written to. */
export class PartsCache {
  private readonly entries = new Map<string, { readonly parts: NpcParts; readonly bytes: number }>();
  private total = 0;

  public constructor(private readonly most: number) {}

  /** Whether anything is kept at all. */
  public get keeps(): boolean {
    return this.most > 0;
  }

  public get bytes(): number {
    return this.total;
  }

  public get(key: string): NpcParts | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.parts;
  }

  public set(key: string, parts: NpcParts): void {
    const bytes = sizeOf(parts);
    if (bytes > this.most || this.entries.has(key)) return;
    this.entries.set(key, { parts, bytes });
    this.total += bytes;
    for (const [oldest, entry] of this.entries) {
      if (this.total <= this.most) break;
      this.entries.delete(oldest);
      this.total -= entry.bytes;
    }
  }

  public clear(): void {
    this.entries.clear();
    this.total = 0;
  }
}
