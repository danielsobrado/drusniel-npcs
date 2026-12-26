import { DOMAINS, type LockId } from '../app/traits';
import type { Strength } from '../app/variations';
import { icon } from './icons';

const STRENGTHS: readonly { readonly id: Strength; readonly label: string; readonly title: string }[] = [
  { id: 'subtle', label: 'Subtle', title: 'Close relatives' },
  { id: 'balanced', label: 'Balanced', title: 'Clearly somebody else' },
  { id: 'wild', label: 'Wild', title: 'As far as their kind goes' }
];
const CARDS = 6;

export interface VariationStripHost {
  pick(index: number): void;
  more(): void;
  strength(strength: Strength): void;
  lock(ids: readonly LockId[], locked: boolean): void;
}

/** Six others to choose from, and what must stay as it is. */
export class VariationStrip {
  private readonly cards: readonly HTMLButtonElement[];
  private readonly note: HTMLElement;

  public constructor(private readonly root: HTMLElement, private readonly host: VariationStripHost) {
    root.innerHTML = `
      <div class="variations-bar">
        <div class="lock-row" role="group" aria-label="Keep as it is">
          ${DOMAINS.map(({ id, label }) => `<button class="lock-chip" type="button" data-lock="${id}"><span data-role="lock-icon">${icon('unlock')}</span>${label}</button>`).join('')}
        </div>
        <div class="segmented" role="group" aria-label="How different">
          ${STRENGTHS.map(({ id, label, title }) => `<button type="button" data-strength="${id}" title="${title}">${label}</button>`).join('')}
        </div>
        <button class="icon-button" type="button" data-more title="Six others (N)" aria-label="Six others">${icon('dice')}</button>
      </div>
      <div class="variation-cards">
        ${Array.from({ length: CARDS }, (_, i) => `<button class="variation-card" type="button" data-variation="${i}" aria-label="Variation ${i + 1}" title="Take this one (${i + 1})"><canvas></canvas><kbd aria-hidden="true">${i + 1}</kbd></button>`).join('')}
        <p class="variation-note" hidden></p>
      </div>`;
    this.cards = [...root.querySelectorAll<HTMLButtonElement>('.variation-card')];
    this.note = root.querySelector('.variation-note') as HTMLElement;
    root.addEventListener('click', ({ target }) => this.click(target as HTMLElement));
  }

  public setLocks(isLocked: (id: LockId) => boolean): void {
    for (const { id, label, locks } of DOMAINS) {
      const chip = this.root.querySelector<HTMLElement>(`[data-lock="${id}"]`) as HTMLElement;
      const kept = locks.filter(isLocked).length;
      const state = kept === 0 ? 'false' : kept === locks.length ? 'true' : 'mixed';
      if (chip.getAttribute('aria-pressed') === state) continue;
      chip.setAttribute('aria-pressed', state);
      chip.title = state === 'false' ? `${label} may change. Click to keep it.` : state === 'mixed' ? `Part of this stays as it is. Click to keep all of it.` : `${label} stays as it is. Click to let it change.`;
      (chip.querySelector('[data-role="lock-icon"]') as HTMLElement).innerHTML = icon(state === 'false' ? 'unlock' : 'lock');
    }
  }

  public setStrength(strength: Strength): void {
    for (const button of this.root.querySelectorAll<HTMLElement>('[data-strength]')) button.setAttribute('aria-pressed', String(button.dataset.strength === strength));
  }

  /** Makes room for `count` pictures. Those shown stay, dimmed, until the new ones are there. */
  public expect(count: number): void {
    this.cards.forEach((card, i) => {
      card.hidden = i >= count;
      card.disabled = true;
    });
    this.note.hidden = count > 0;
    this.note.textContent = 'Everything is locked. Unlock something to see others.';
  }

  public put(index: number, picture: HTMLCanvasElement): void {
    const card = this.cards[index];
    const canvas = card?.querySelector('canvas');
    if (!card || !canvas) return;
    canvas.width = picture.width;
    canvas.height = picture.height;
    canvas.getContext('2d')?.drawImage(picture, 0, 0);
    card.disabled = false;
  }

  /** Pixels a card is drawn with. */
  public get pictureSize(): { readonly width: number; readonly height: number } {
    const { width, height } = (this.cards.find((card) => !card.hidden) ?? this.cards[0]!).getBoundingClientRect();
    const sharp = Math.min(2, window.devicePixelRatio);
    return { width: Math.max(96, Math.round(width * sharp)), height: Math.max(96, Math.round(height * sharp)) };
  }

  private click(target: HTMLElement): void {
    const card = target.closest<HTMLElement>('[data-variation]')?.dataset.variation;
    if (card !== undefined) this.host.pick(Number(card));
    else if (target.closest('[data-more]')) this.host.more();
    const strength = target.closest<HTMLElement>('[data-strength]')?.dataset.strength;
    if (strength !== undefined) this.host.strength(strength as Strength);
    const lock = target.closest<HTMLElement>('[data-lock]');
    const domain = DOMAINS.find(({ id }) => id === lock?.dataset.lock);
    if (domain) this.host.lock(domain.locks, lock?.getAttribute('aria-pressed') !== 'true');
  }
}
