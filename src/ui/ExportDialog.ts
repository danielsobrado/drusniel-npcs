import type { NpcLevel } from '../library/index';
import { icon } from './icons';

export interface ExportChoice {
  readonly level: NpcLevel;
  readonly textureSize: number;
}

const LEVELS: readonly { readonly id: NpcLevel; readonly label: string; readonly note: string }[] = [
  { id: 'near', label: 'Near', note: '55 bones, fingers and face' },
  { id: 'middle', label: 'Middle', note: '25 bones, mitten hands' },
  { id: 'far', label: 'Far', note: '19 bones, a silhouette' }
];
const SIZES = [512, 1024, 2048, 4096];

/** Asks how fine the exported person should be. */
export class ExportDialog {
  private readonly dialog = document.createElement('dialog');
  private level: NpcLevel = 'near';
  private textureSize = 2048;

  public constructor(parent: HTMLElement, onExport: (choice: ExportChoice) => Promise<void>) {
    this.dialog.className = 'dialog export-dialog';
    this.dialog.setAttribute('aria-label', 'Export 3D model');
    parent.append(this.dialog);
    this.dialog.addEventListener('click', ({ target }) => {
      const element = target as HTMLElement;
      if (element === this.dialog || element.closest('[data-close]')) this.dialog.close();
      const button = element.closest<HTMLButtonElement>('[data-export]');
      if (!button) return;
      button.disabled = true;
      void onExport({ level: this.level, textureSize: this.textureSize }).finally(() => {
        button.disabled = false;
        this.dialog.close();
      });
    });
    this.dialog.addEventListener('change', ({ target }) => {
      const { name, value } = target as HTMLInputElement;
      if (name === 'level') this.level = value as NpcLevel;
      else this.textureSize = Number(value);
    });
  }

  public open(triangles: Readonly<Record<NpcLevel, number>>): void {
    this.dialog.innerHTML = `
      <header><h2>Export 3D model</h2><button class="icon-button" type="button" data-close aria-label="Close">${icon('close')}</button></header>
      <div class="dialog-body">
        <h3>Level of detail</h3>
        <div class="export-levels">${LEVELS.map(({ id, label, note }) => `<label class="export-level"><input type="radio" name="level" value="${id}" ${id === this.level ? 'checked' : ''}>
          <span>${label}<small>${note}</small></span><output>${triangles[id].toLocaleString('en')} triangles</output></label>`).join('')}</div>
        <h3>Textures</h3>
        <label class="field choice-field"><span class="field-label">Size</span><select name="size">${SIZES.map((size) => `<option value="${size}" ${size === this.textureSize ? 'selected' : ''}>${size} × ${size}</option>`).join('')}</select></label>
        <p class="group-note">A GLB for Blender, Unity, Unreal or Godot: one skinned mesh, baked colour, roughness, metal and normals, and all eight clips. The recipe travels inside the file.</p>
        <button class="button is-primary" type="button" data-export>${icon('cube')}<span>Export GLB</span></button>
      </div>`;
    this.dialog.showModal();
  }
}
