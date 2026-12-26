import type { Project } from '../app/Project';
import { CREATURES, CREATURE_GROUPS, CREATURE_KINDS, CULTURES, CULTURE_IDS, type CreatureGroup } from '../library/index';
import { NPC_PRESETS } from '../library/presets';
import { escapeHtml } from '../utils/html';
import { icon } from './icons';

const THUMBNAILS = './thumbnails';

interface Shelf {
  readonly label: string;
  readonly note: string;
  readonly presets: readonly Entry[];
}

/** A trade, or a kind of creature. */
interface Entry {
  readonly id: string;
  readonly label: string;
  readonly creature?: boolean;
}

const creaturesOf = (group: CreatureGroup): Entry[] => CREATURE_KINDS.filter((kind) => CREATURES[kind].group === group).map((id) => ({ id, label: CREATURES[id].label, creature: true }));

const SHELVES: readonly Shelf[] = [
  { label: 'Everyday', note: 'Found in every realm', presets: NPC_PRESETS.filter(({ culture }) => culture === null) },
  ...(Object.keys(CREATURE_GROUPS) as CreatureGroup[]).map((id) => ({ ...CREATURE_GROUPS[id], presets: creaturesOf(id) })),
  ...CULTURE_IDS.map((id) => ({ label: CULTURES[id].label, note: CULTURES[id].note, presets: NPC_PRESETS.filter(({ culture }) => culture === id) }))
].filter(({ presets }) => presets.length > 0);

/** Marks of a tile: kinds and trades never share one. */
const keyOf = (id: string, creature = false): string => (creature ? `creature-${id}` : id);

function tile({ id, label, creature }: Entry, shelf: string): string {
  const key = keyOf(id, creature);
  return `
    <button class="tile" type="button" data-preset="${key}" data-words="${escapeHtml(`${label} ${shelf} ${id}`.toLowerCase())}" title="${escapeHtml(label)}">
      <span class="tile-picture">${icon('person')}<img src="${THUMBNAILS}/${key}.webp" alt="" loading="lazy" decoding="async"></span>
      <span class="tile-label">${escapeHtml(label)}</span>
    </button>`;
}

/** Pictures of every trade and creature, by shelf, filtered in place. */
export class LibraryPanel {
  private readonly search: HTMLInputElement;
  private shelf: string | null = null;
  private shown: string | null = null;

  public constructor(private readonly host: HTMLElement, private readonly onPreset: (id: string, creature: boolean) => void, dress: { readonly on: boolean; change(on: boolean): void }) {
    host.innerHTML = `
      <div class="panel-tools">
        <label class="search-field">${icon('search')}<input type="search" placeholder="Search ${NPC_PRESETS.length} trades, ${CREATURE_KINDS.length} creatures" aria-label="Search trades and creatures" enterkeyhint="search"></label>
      </div>
      <div class="segmented" role="group" aria-label="Who a trade is put on">
        <button type="button" data-dress="false" title="Whoever does this work: another face, body and race">Somebody new</button>
        <button type="button" data-dress="true" title="Only clothes, tools and dyes change">Same person</button>
      </div>
      <div class="panel-scroll">
        <div class="chips tag-row" role="group" aria-label="Shelves">${SHELVES.map(({ label }) => `<button class="chip" type="button" data-shelf="${escapeHtml(label)}">${escapeHtml(label)}</button>`).join('')}</div>
        ${SHELVES.map(({ label, note, presets }) => `
          <section class="tile-shelf" data-of="${escapeHtml(label)}">
            <h3>${escapeHtml(label)}</h3>${note ? `<p class="shelf-note">${escapeHtml(note.charAt(0).toUpperCase() + note.slice(1))}</p>` : ''}
            <div class="tile-grid">${presets.map((preset) => tile(preset, label)).join('')}</div>
          </section>`).join('')}
        <p class="empty-state" data-role="empty" hidden>Nothing here matches.<br><button class="button" type="button" data-clear>Clear search and filter</button></p>
      </div>`;
    this.search = host.querySelector('input') as HTMLInputElement;
    // A missing picture leaves the outline icon behind it.
    host.addEventListener('error', (event) => (event.target as HTMLElement).remove(), true);
    this.search.addEventListener('input', () => this.filter());
    host.addEventListener('click', (event) => this.handleClick(event));
    const mark = (on: boolean): void => {
      for (const button of host.querySelectorAll<HTMLElement>('[data-dress]')) button.setAttribute('aria-pressed', String(button.dataset.dress === String(on)));
    };
    mark(dress.on);
    host.addEventListener('click', ({ target }) => {
      const on = (target as HTMLElement).closest<HTMLElement>('[data-dress]')?.dataset.dress;
      if (on === undefined) return;
      mark(on === 'true');
      dress.change(on === 'true');
    });
    this.filter();
  }

  public render({ mode, subject, recipe, creature }: Project): void {
    const shown = mode === 'plaza' ? null : subject === 'creature' ? keyOf(creature.kind, true) : recipe.context.profession;
    if (shown === this.shown) return;
    this.shown = shown;
    for (const element of this.host.querySelectorAll<HTMLElement>('.tile')) {
      const active = element.dataset.preset === shown;
      element.setAttribute('aria-pressed', String(active));
      if (active && element.offsetParent) element.scrollIntoView({ block: 'nearest' });
    }
  }

  private filter(): void {
    const words = this.search.value.trim().toLowerCase().split(/\s+/);
    let found = false;
    for (const element of this.host.querySelectorAll<HTMLElement>('.tile')) {
      element.hidden = !words.every((word) => (element.dataset.words ?? '').includes(word));
    }
    for (const section of this.host.querySelectorAll<HTMLElement>('.tile-shelf')) {
      section.hidden = (this.shelf !== null && section.dataset.of !== this.shelf) || section.querySelector('.tile:not([hidden])') === null;
      found ||= !section.hidden;
    }
    for (const chip of this.host.querySelectorAll<HTMLElement>('[data-shelf]')) chip.setAttribute('aria-pressed', String(chip.dataset.shelf === this.shelf));
    (this.host.querySelector('[data-role="empty"]') as HTMLElement).hidden = found;
  }

  private handleClick(event: Event): void {
    const target = event.target as HTMLElement;
    const preset = target.closest<HTMLElement>('[data-preset]')?.dataset.preset;
    if (preset !== undefined) {
      const creature = preset.startsWith('creature-');
      this.onPreset(creature ? preset.slice('creature-'.length) : preset, creature);
      return;
    }
    const shelf = target.closest<HTMLElement>('[data-shelf]')?.dataset.shelf;
    if (shelf !== undefined) {
      this.shelf = this.shelf === shelf ? null : shelf;
    } else if (target.closest('[data-clear]')) {
      this.search.value = '';
      this.shelf = null;
    } else {
      return;
    }
    this.filter();
    (this.host.querySelector('.panel-scroll') as HTMLElement).scrollTop = 0;
  }
}
