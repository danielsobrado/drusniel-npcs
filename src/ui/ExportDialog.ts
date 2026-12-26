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

/** Asks how fine the exported person should be. */
export class ExportDialog {
  private readonly dialog = document.createElement('dialog');
  private level: NpcLevel = 'near';
  private textureSize = 2048;
  private packing: Packing = 'none';
  private webp = false;

  public constructor(parent: HTMLElement, onExport: (choice: ExportChoice, progress: Progress) => Promise<void>) {
    this.dialog.className = 'dialog export-dialog';
    this.dialog.setAttribute('aria-label', 'Export 3D model');
    parent.append(this.dialog);
    this.dialog.addEventListener('click', ({ target }) => {
      const element = target as HTMLElement;
      if (element === this.dialog || element.closest('[data-close]')) this.dialog.close();
      const button = element.closest<HTMLButtonElement>('[data-export]');
      if (!button) return;
      button.disabled = true;
      const words = button.querySelector('span') as HTMLElement;
      const progress = (doing: string): void => void (words.textContent = `${doing}…`);
      progress('Building');
      void onExport({ level: this.level, textureSize: this.textureSize, packing: this.packing, webp: this.webp }, progress).finally(() => {
        button.disabled = false;
        this.dialog.close();
      });
    });
    this.dialog.addEventListener('change', ({ target }) => {
      const { name, value, checked } = target as HTMLInputElement;
      if (name === 'level') this.level = value as NpcLevel;
      else if (name === 'packing') this.packing = value as Packing;
      else if (name === 'webp') this.webp = checked;
      else this.textureSize = Number(value);
    });
  }

  public open(sizes: Readonly<Record<NpcLevel, LevelSize>>): void {
    this.dialog.innerHTML = `
      <header><h2>Export 3D model</h2><button class="icon-button" type="button" data-close aria-label="Close">${icon('close')}</button></header>
      <div class="dialog-body">
        <h3>Level of detail</h3>
        <div class="export-levels">${LEVELS.map(({ id, label, note }) => `<label class="export-level"><input type="radio" name="level" value="${id}" ${id === this.level ? 'checked' : ''}>
          <span>${label}<small>${sizes[id].bones} bones, ${note}</small></span><output>${sizes[id].triangles.toLocaleString('en')} triangles</output></label>`).join('')}</div>
        <h3>Textures</h3>
        <label class="field choice-field"><span class="field-label">Size</span><select name="size">${SIZES.map((size) => `<option value="${size}" ${size === this.textureSize ? 'selected' : ''}>${size} × ${size}</option>`).join('')}</select></label>
        <label class="export-level"><input type="checkbox" name="webp" ${this.webp ? 'checked' : ''}><span>Pictures as WebP<small>much smaller; needs EXT_texture_webp</small></span></label>
        <h3>Packing</h3>
        <div class="export-levels">${PACKINGS.map(({ id, label, note }) => `<label class="export-level"><input type="radio" name="packing" value="${id}" ${id === this.packing ? 'checked' : ''}><span>${label}<small>${note}</small></span></label>`).join('')}</div>
        <p class="group-note">A GLB for Blender, Unity, Unreal or Godot: one skinned mesh, baked colour, roughness, metal and normals, expressions as morph targets, and all clips. The recipe travels inside the file.</p>
        <button class="button is-primary" type="button" data-export>${icon('cube')}<span>Export GLB</span></button>
      </div>`;
    this.dialog.showModal();
  }
}
