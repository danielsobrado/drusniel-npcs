import { escapeHtml } from '../utils/html';
import { icon } from './icons';

export interface TagContent {
  readonly label: string;
  /** What a drag to the side and up sets, with the present value. */
  readonly across: readonly [label: string, value: string] | null;
  readonly up: readonly [label: string, value: string] | null;
}

const EDGE = 8;

/** The label beside the chosen part of the body. */
export class BodyTag {
  private readonly element: HTMLElement;
  private shown = '';

  public constructor(host: HTMLElement, onSettings: () => void) {
    this.element = document.createElement('div');
    this.element.className = 'body-tag';
    this.element.hidden = true;
    host.append(this.element);
    this.element.addEventListener('click', ({ target }) => {
      if ((target as HTMLElement).closest('button')) onSettings();
    });
  }

  public show(content: TagContent | null): void {
    this.element.hidden = content === null;
    if (!content) return;
    const { label, across, up } = content;
    const row = (sign: string, name: string, pull: TagContent['up']): string => (pull ? `<span class="pull"><i aria-label="${name}">${sign}</i>${escapeHtml(pull[0])}<output>${escapeHtml(pull[1])}</output></span>` : '');
    const html = `<strong>${escapeHtml(label)}</strong><button class="icon-button" type="button" aria-label="Settings of ${escapeHtml(label)}" title="Settings">${icon('chevron')}</button>${row('↔', 'Drag sideways', across)}${row('↕', 'Drag up or down', up)}`;
    if (html === this.shown) return;
    this.shown = html;
    this.element.innerHTML = html;
  }

  /** So many pixels beside a point of the stage, inside `free`. */
  public place(x: number, y: number, aside: number, free: { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }): void {
    if (this.element.hidden) return;
    const { offsetWidth: width, offsetHeight: height } = this.element;
    const beside = x + aside + width < free.right - EDGE ? x + aside : x - aside - width;
    const left = Math.min(free.right - EDGE - width, Math.max(free.left + EDGE, beside));
    const top = Math.min(free.bottom - EDGE - height, Math.max(free.top + EDGE, y - height / 2));
    this.element.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }
}
