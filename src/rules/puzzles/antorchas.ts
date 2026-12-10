import { CODEX_CRITERIA, entityMatches } from '../../data/codexEntities';
import { nodeRangeLabel, nodeView, type PuzzleFormatDef } from './types';

/**
 * ANTORCHAS (antes BOOLEANO): encender solo los nodos cuyas culturas cumplen el criterio de la nota
 * y validar en el cofre. Las antorchas que no van son los distractores (M nodos, K correctos, M > K).
 * Las fichas sin valor claro en la dimensión del criterio no entran a esa sala.
 */
export const ANTORCHAS: PuzzleFormatDef = {
  kind: 'ANTORCHAS',
  title: 'Antorchas',
  keyPageId: 'hoja_regiones',
  distractors: true,

  build(rng, pool, n) {
    for (const crit of rng.shuffle(CODEX_CRITERIA)) {
      const yes = rng.shuffle(pool.filter((e) => entityMatches(e, crit) === true));
      const no = rng.shuffle(pool.filter((e) => entityMatches(e, crit) === false));
      // Al menos una que va y una que no; ni todas ni ninguna
      const kMin = Math.max(1, n - no.length);
      const kMax = Math.min(n - 1, yes.length);
      if (kMin > kMax) continue;
      const k = rng.int(kMin, kMax);
      const chosen = rng.shuffle([...yes.slice(0, k), ...no.slice(0, n - k)]);
      return {
        noteTitle: `NOTA ANTIGUA — ANTORCHAS (${nodeRangeLabel(n)})`,
        noteText: `«Enciende SOLO las antorchas de culturas ${crit.phrase} y valida en el cofre central.»`,
        nodes: chosen.map(nodeView),
        expectedLit: chosen.map((e) => entityMatches(e, crit) === true),
        criterionId: crit.id,
        distractors: n - k
      };
    }
    return null;
  },

  solvable(s) {
    const n = s.nodes.length;
    const k = s.expectedLit.filter(Boolean).length;
    return s.expectedLit.length === n && s.lit.length === n && k >= 1 && k < n;
  }
};
