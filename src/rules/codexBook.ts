import { BALANCE } from '../data/balanceConfig';
import {
  CODEX_PAGES,
  CULTURE_SECTION_IDS,
  PAGE_BY_ID,
  pagesOfSection,
  type CodexSectionId
} from '../data/codexPages';
import type { SeededRng } from './prng';
import type { RunState } from './runState';

/** Añade una hoja al libro. Devuelve true si era nueva. */
export function addPage(run: RunState, pageId: string): boolean {
  if (!PAGE_BY_ID[pageId] || run.pagesOwned.includes(pageId)) return false;
  run.pagesOwned.push(pageId);
  return true;
}

export function hasPage(run: RunState, pageId: string): boolean {
  return run.pagesOwned.includes(pageId);
}

export function markPageRead(run: RunState, pageId: string): boolean {
  if (!hasPage(run, pageId) || run.pagesRead.includes(pageId)) return false;
  run.pagesRead.push(pageId);
  return true;
}

export function sectionProgress(
  run: RunState,
  section: CodexSectionId
): { owned: number; total: number; pct: number } {
  const pages = pagesOfSection(section);
  const owned = pages.filter((p) => run.pagesOwned.includes(p.id)).length;
  return { owned, total: pages.length, pct: pages.length === 0 ? 0 : owned / pages.length };
}

/** % global del libro (0..1): hojas obtenidas sobre el total. */
export function globalCodexPct(run: RunState): number {
  const owned = CODEX_PAGES.filter((p) => run.pagesOwned.includes(p.id)).length;
  return owned / CODEX_PAGES.length;
}

/**
 * Hoja que entrega un cofre normal:
 * 1. La hoja clave preasignada por el generador (si aún no la tienes).
 * 2. Si ya la tenías: otra hoja clave faltante de la Guía (no la Hoja Única, que es del Piso IV).
 * 3. Si no: una hoja cultural faltante al azar (por semilla).
 * 4. Libro completo: null (el cofre da oro extra).
 */
export function pickChestPage(run: RunState, preferredPageId: string | null, rng: SeededRng): string | null {
  if (preferredPageId && PAGE_BY_ID[preferredPageId] && !hasPage(run, preferredPageId)) {
    return preferredPageId;
  }
  const missingKeys = CODEX_PAGES.filter(
    (p) => p.section === 'guia' && !hasPage(run, p.id)
  );
  if (missingKeys.length > 0 && preferredPageId) {
    return missingKeys[0].id;
  }
  const missingCulture = CODEX_PAGES.filter(
    (p) => CULTURE_SECTION_IDS.includes(p.section) && !hasPage(run, p.id)
  );
  if (missingCulture.length > 0) {
    return rng.pick(missingCulture).id;
  }
  if (missingKeys.length > 0) return missingKeys[0].id;
  return null;
}

/** Cantidad de hojas que el jugador tiene de una sección cultural (afinidad de una habilidad). */
export function affinityPageCount(run: RunState, section: CodexSectionId): number {
  return sectionProgress(run, section).owned;
}

export function affinityTierFromPages(pages: number): 1 | 2 | 3 {
  if (pages >= BALANCE.codex.tier3Pages) return 3;
  if (pages >= BALANCE.codex.tier2Pages) return 2;
  return 1;
}
