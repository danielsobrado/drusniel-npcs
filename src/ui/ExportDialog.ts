import type { Packing, Progress } from '../app/pack/packModel';
import type { NpcLevel } from '../library/index';
import { icon } from './icons';

export interface ExportChoice {
  readonly level: NpcLevel;
  readonly textureSize: number;
  readonly packing: Packing;
  /** Pictures as WebP. */
  readonly webp: boolean;
}

export interface LevelSize {
  readonly triangles: number;
  readonly bones: number;
}

const LEVELS: readonly { readonly id: NpcLevel; readonly label: string; readonly note: string }[] = [
  { id: 'near', label: 'Near', note: 'every finger, claw and eyelid' },
  { id: 'middle', label: 'Middle', note: 'for a crowd close by' },
  { id: 'far', label: 'Far', note: 'a silhouette' }
];
const PACKINGS: readonly { readonly id: Packing; readonly label: string; readonly note: string }[] = [
  { id: 'none', label: 'None', note: 'opens everywhere' },
  { id: 'short', label: 'Short numbers', note: 'about half the size; needs KHR_mesh_quantization' },
  { id: 'meshopt', label: 'Meshopt', note: 'smallest, for games and the web; needs EXT_meshopt_compression' }
];
const SIZES = [512, 1024, 2048, 4096];

/** What the dialog asks of whoever makes the file. */
export interface ExportWork {
  measure(tell: (level: NpcLevel, size: LevelSize | null) => void): void;
  save(choice: ExportChoice, progress: Progress, cancel: AbortSignal): Promise<void>;
  close(): void;
}

/** Asks how fine the exported person should be, and shows how far the file is. Closing it gives the file up. */
export class ExportDialog {
  private readonly dialog = document.createElement('dialog');
  private level: NpcLevel = 'near';
  private textureSize = 2048;
  private packing: Packing = 'none';
  private webp = false;
  private session: ExportWork | null = null;
  private cancel: AbortController | null = null;

  public constructor(parent: HTMLElement) {
    this.dialog.className = 'dialog export-dialog';
    this.dialog.setAttribute('aria-label', 'Export 3D model');
    parent.append(this.dialog);
    this.dialog.addEventListener('click', ({ target }) => {
      const element = target as HTMLElement;
      if (element === this.dialog || element.closest('[data-close]')) this.dialog.close();
      else if (element.closest('[data-cancel]')) this.cancel?.abort(new DOMException('The export was cancelled.', 'AbortError'));
      else if (element.closest('[data-export]')) void this.export();
    });
    this.dialog.addEventListener('close', () => {
      this.session?.close();
      this.session = null;
    });
    this.dialog.addEventListener('change', ({ target }) => {
      const { name, value, checked } = target as HTMLInputElement;
      if (name === 'level') this.level = value as NpcLevel;
      else if (name === 'packing') this.packing = value as Packing;
      else if (name === 'webp') this.webp = checked;
      else this.textureSize = Number(value);
    });
  }

  private async export(): Promise<void> {
    const { session } = this;
    if (!session || this.cancel) return;
    this.cancel = new AbortController();
    const { signal } = this.cancel;
    this.show('Building…', true);
    try {
      await session.save({ level: this.level, textureSize: this.textureSize, packing: this.packing, webp: this.webp }, (doing) => signal.aborted || this.session !== session || this.show(`${doing}…`, true), signal);
      this.cancel = null;
      if (this.session === session) this.dialog.close();
    } catch (error) {
      this.cancel = null;
      if (this.session !== session) return;
      if (signal.aborted) this.show('Cancelled.', false);
      else {
        console.error(error);
        this.show(`That did not work: ${error instanceof Error ? error.message : String(error)}`, false, 'Try again');
      }
    }
  }

  /** What is going on, and what can be done about it. */
  private show(words: string, busy: boolean, action = 'Export GLB'): void {
    const find = <T extends HTMLElement>(selector: string): T => this.dialog.querySelector(selector) as T;
    find('[data-status]').textContent = words;
    find<HTMLButtonElement>('[data-export]').disabled = busy;
    find('[data-export] span').textContent = action;
    find('[data-cancel]').hidden = !busy;
    for (const field of this.dialog.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select')) field.disabled = busy;
  }

  /** Opens at once. How big the levels are is filled in as it becomes known. */
  public open(session: ExportWork): void {
    this.session?.close();
    this.session = session;
    this.cancel = null;
    this.dialog.innerHTML = `
      <header><h2>Export 3D model</h2><button class="icon-button" type="button" data-close aria-label="Close">${icon('close')}</button></header>
      <div class="dialog-body">
        <h3>Level of detail</h3>
        <div class="export-levels">${LEVELS.map(({ id, label, note }) => `<label class="export-level"><input type="radio" name="level" value="${id}" ${id === this.level ? 'checked' : ''}>
          <span>${label}<small>${note}</small></span><output data-size="${id}">counting…</output></label>`).join('')}</div>
        <h3>Textures</h3>
        <label class="field choice-field"><span class="field-label">Size</span><select name="size">${SIZES.map((size) => `<option value="${size}" ${size === this.textureSize ? 'selected' : ''}>${size} × ${size}</option>`).join('')}</select></label>
        <label class="export-level"><input type="checkbox" name="webp" ${this.webp ? 'checked' : ''}><span>Pictures as WebP<small>much smaller; needs EXT_texture_webp</small></span></label>
        <h3>Packing</h3>
        <div class="export-levels">${PACKINGS.map(({ id, label, note }) => `<label class="export-level"><input type="radio" name="packing" value="${id}" ${id === this.packing ? 'checked' : ''}><span>${label}<small>${note}</small></span></label>`).join('')}</div>
        <p class="group-note">A GLB for Blender, Unity, Unreal or Godot: one skinned mesh, baked colour, roughness, metal and normals, expressions as morph targets, and all clips. The recipe travels inside the file.</p>
        <button class="button is-primary" type="button" data-export>${icon('cube')}<span>Export GLB</span></button>
        <button class="button" type="button" data-cancel hidden>Cancel</button>
        <p class="group-note" role="status" data-status></p>
      </div>`;
    this.dialog.showModal();
    session.measure((level, size) => {
      const output = this.session === session ? this.dialog.querySelector(`[data-size="${level}"]`) : null;
      if (output) output.textContent = size ? `${size.triangles.toLocaleString('en')} triangles, ${size.bones} bones` : 'not known';
    });
  }
}
