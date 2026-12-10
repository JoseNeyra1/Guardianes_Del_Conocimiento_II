import { entityMatches } from '../../data/codexEntities';
import { pickByCriterion } from './antorchas';
import { nodeRangeLabel, nodeView, type PuzzleFormatDef } from './types';

/**
 * v0.22.1: ALTAR DE SACRIFICIO (filtro inverso). Hay N estatuas con glifos; hay que romper con el
 * arma las que NO cumplen la regla de la nota y dejar en pie las que sí. Una sola oportunidad:
 * romper una que debía quedar abre el cofre empobrecido (COMÚN y menos oro); acertar da más botín.
 * `expectedLit[i]` = la estatua i debe quedar en pie. Las que se rompen son los distractores (M > K).
 */
export const ALTAR: PuzzleFormatDef = {
  kind: 'ALTAR',
  title: 'Altar de Sacrificio',
  keyPageId: 'hoja_regiones',
  distractors: true,

  build(rng, pool, n) {
    const pick = pickByCriterion(rng, pool, n);
    if (!pick) return null;
    const { crit, chosen, k } = pick;
    return {
      noteTitle: `NOTA ANTIGUA — ALTAR DE SACRIFICIO (${nodeRangeLabel(n)})`,
      noteText:
        `«Solo las culturas ${crit.phrase} merecen quedar en pie. Rompe con tu arma las demás estatuas.` +
        ` Los dioses dan UNA sola oportunidad: si rompes una que debía quedar, el cofre se abrirá empobrecido.»`,
      nodes: chosen.map(nodeView),
      expectedLit: chosen.map((e) => entityMatches(e, crit) === true),
      criterionId: crit.id,
      distractors: n - k
    };
  },

  solvable(s) {
    const n = s.nodes.length;
    const keep = s.expectedLit.filter(Boolean).length;
    return s.expectedLit.length === n && s.broken.length === n && keep >= 1 && keep < n;
  }
};
