import { parseWallTemplate } from '../rules/puzzles/muro';
import type { EntityDraft } from '../data/codexContent';
import { glyphOf } from '../data/glyphs';

/** v0.26.0: la vista previa de la ficha, compartida por el panel del profesor y el del admin. */

export const REGION_LABEL: Record<string, string> = { COSTA: '🌊 Costa', SIERRA: '⛰️ Sierra' };
export const ZONE_LABEL: Record<string, string> = { NORTE: 'Norte', CENTRO: 'Centro', SUR: 'Sur' };

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

function autoYearLabel(year: number | null): string {
  if (year === null) return '';
  return year < 0 ? `${-year} a.C.` : `${year} d.C.`;
}

/** Vista previa de la página del Códice (todo con textContent: el texto es del profesor). */
export function codexPreview(e: EntityDraft): HTMLElement {
  const page = h('div', 't-codex-page');
  const top = h('div', 't-codex-top');
  const glyph = h('span', 't-codex-glyph', e.symbol);
  glyph.title = glyphOf(e.symbol)?.name ?? '';
  glyph.style.color = e.color;
  glyph.style.borderColor = e.color;
  top.appendChild(glyph);
  const titles = h('div');
  titles.appendChild(h('div', 't-codex-title', e.name || 'Nombre de la ficha'));
  const meta = [e.periodName, e.yearLabel || autoYearLabel(e.year)].filter(Boolean).join(' · ');
  titles.appendChild(h('div', 't-codex-meta', meta || 'Periodo · año'));
  top.appendChild(titles);
  page.appendChild(top);
  const chips = h('div', 't-row');
  for (const c of [e.region ? REGION_LABEL[e.region] : '', e.zona ? ZONE_LABEL[e.zona] : '', e.era === 'AC' ? 'a.C.' : 'd.C.', ...e.tags]) {
    if (c) chips.appendChild(h('span', 't-codex-chip', c));
  }
  page.appendChild(chips);
  if (e.summary) page.appendChild(h('p', 't-codex-summary', e.summary));
  for (const para of e.codexText.split(/\n{2,}|\n/)) if (para.trim()) page.appendChild(h('p', '', para.trim()));
  if (e.relicName || e.hito) {
    const box = h('div', 't-codex-relic');
    if (e.relicName) box.appendChild(h('div', '', `${e.relicIcon || '🏺'} ${e.relicName}`));
    if (e.hito) box.appendChild(h('div', 't-muted', `Hito: ${e.hito}`));
    page.appendChild(box);
  }
  if (e.hint) page.appendChild(h('p', 't-codex-hint', `«${e.hint}»`));
  if (e.wall) {
    const parsed = parseWallTemplate(e.wall);
    const wall = h('div', 't-codex-wall');
    wall.appendChild(h('div', 't-muted', 'Muro del Cronista'));
    if (parsed) {
      let txt = parsed.parts[0];
      parsed.gaps.forEach((_, i) => (txt += '[ ___ ]' + parsed.parts[i + 1]));
      wall.appendChild(h('div', '', txt));
      if (parsed.gaps.length) wall.appendChild(h('div', 't-muted', `Tablillas: ${parsed.gaps.join(' · ')}`));
    } else wall.appendChild(h('div', 't-pct bad', 'Llaves sin cerrar'));
    page.appendChild(wall);
  }
  return page;
}

