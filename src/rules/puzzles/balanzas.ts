import { entityDimension, type CodexCriterion, type CodexEntity } from '../../data/codexEntities';
import type { MovablePedestalState, PuzzleFormatDef, PuzzleNodeView } from './types';

/**
 * v0.22.2: BALANZAS / ALTARES DE AGRUPACIÓN (asociación N:1). Hay 2 o 3 altares de categoría
 * (por ejemplo COSTA y SIERRA, o NORTE, CENTRO y SUR) y de 4 a 6 piezas que se cargan con [E].
 * Cada pieza va al altar de su categoría; las distractoras (de otra categoría o sin una clara)
 * se dejan fuera. Se valida en el cofre.
 */

type Dim = CodexCriterion['dimension'];

const CATEGORY: Record<string, { label: string; icon: string; color: string; colorHex: number }> = {
  COSTA: { label: 'COSTA', icon: '🌊', color: '#7dd3fc', colorHex: 0x7dd3fc },
  SIERRA: { label: 'SIERRA', icon: '⛰️', color: '#a3e635', colorHex: 0xa3e635 },
  NORTE: { label: 'NORTE', icon: '⬆️', color: '#fca5a5', colorHex: 0xfca5a5 },
  CENTRO: { label: 'CENTRO', icon: '⏺️', color: '#fde68a', colorHex: 0xfde68a },
  SUR: { label: 'SUR', icon: '⬇️', color: '#c4b5fd', colorHex: 0xc4b5fd },
  AC: { label: 'Era a.C.', icon: '⏳', color: '#fdba74', colorHex: 0xfdba74 },
  DC: { label: 'Era d.C.', icon: '☀️', color: '#fef08a', colorHex: 0xfef08a }
};

const DIM_NOTE: Record<Dim, string> = {
  region: 'según su REGIÓN',
  zona: 'según su ZONA del Perú',
  era: 'según su ERA'
};

function categoryNode(value: string): PuzzleNodeView {
  const c = CATEGORY[value];
  return {
    entityId: `cat:${value}`,
    symbol: c.icon,
    name: c.label,
    shortName: c.label,
    color: c.color,
    colorHex: c.colorHex,
    yearLabel: '',
    relicName: '',
    relicIcon: ''
  };
}

const piece = (e: CodexEntity, idx: number): MovablePedestalState => ({
  id: `bal_${idx}`,
  conceptId: e.id,
  relicName: e.relicName,
  relicIcon: e.relicIcon,
  placedOnNode: null
});

export const BALANZAS: PuzzleFormatDef = {
  kind: 'BALANZAS',
  title: 'Balanzas',
  keyPageId: 'hoja_regiones',
  distractors: true,

  build(rng, pool, n) {
    const pieces = Math.max(4, Math.min(6, n));
    for (const dim of rng.shuffle<Dim>(['region', 'zona', 'era'])) {
      const values = [...new Set(pool.map((e) => entityDimension(e, dim)).filter((v): v is string => !!v))];
      if (values.length < 2) continue;
      const altars = rng.shuffle(values).slice(0, values.length >= 3 && n >= 5 ? 3 : 2);
      // Cada altar recibe al menos una pieza
      const inCat = altars.map((v) => rng.shuffle(pool.filter((e) => entityDimension(e, dim) === v)));
      if (inCat.some((l) => l.length === 0)) continue;
      const outside = rng.shuffle(pool.filter((e) => !altars.includes(entityDimension(e, dim) ?? '')));
      const d = Math.min(outside.length, rng.int(1, 2), pieces - altars.length);
      const k = pieces - d;
      const chosen: CodexEntity[] = inCat.map((l) => l[0]);
      const rest = rng.shuffle(inCat.flatMap((l) => l.slice(1)));
      chosen.push(...rest.slice(0, k - chosen.length));
      if (chosen.length < k) continue;
      chosen.push(...outside.slice(0, d));
      // Reliquias distintas (cada pieza se reconoce por su reliquia)
      if (new Set(chosen.map((e) => e.relicName)).size !== chosen.length) continue;
      const list = rng.shuffle(chosen);
      const pedestals = list.map(piece);
      const binOf: Record<string, number | null> = {};
      list.forEach((e, i) => {
        const at = altars.indexOf(entityDimension(e, dim) ?? '');
        binOf[pedestals[i].id] = at >= 0 ? at : null;
      });
      return {
        noteTitle: `NOTA ANTIGUA — BALANZAS (${altars.length} altares)`,
        noteText:
          `«Lleva cada reliquia al altar de su cultura ${DIM_NOTE[dim]}: ${altars.map((v) => CATEGORY[v].label).join(', ')}.` +
          ` Las que no pertenecen a ningún altar quedan fuera. Valida en el cofre central.»`,
        nodes: altars.map(categoryNode),
        pedestals,
        binOf,
        distractors: d
      };
    }
    return null;
  },

  solvable(s) {
    const n = s.nodes.length;
    if (n < 2 || n > 3 || s.pedestals.length < 4) return false;
    const bins = s.pedestals.map((p) => s.binOf[p.id]);
    if (bins.some((b) => b === undefined)) return false;
    for (let i = 0; i < n; i++) if (!bins.includes(i)) return false;
    return true;
  }
};
