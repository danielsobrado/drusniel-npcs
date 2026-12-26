import { escapeHtml } from '../utils/html';

const CREDITS: readonly { readonly what: string; readonly who: string; readonly url: string; readonly licence: string }[] = [
  { what: 'Renderer', who: 'three.js', url: 'https://threejs.org', licence: 'MIT' }
];

export function creditsMarkup(): string {
  return `
    <p class="group-note">Every body, garment, texture and movement is made in code by <a href="https://github.com/danielsobrado/drusniel-npcs" target="_blank" rel="noopener">@drusniel/procedural-npc</a>. No scanned or drawn assets are used.</p>
    <ul class="credit-list">${CREDITS.map(({ what, who, url, licence }) => `
      <li>${escapeHtml(what)}: <a href="${url}" target="_blank" rel="noopener">${escapeHtml(who)}</a> <small>${escapeHtml(licence)}</small></li>`).join('')}</ul>`;
}
