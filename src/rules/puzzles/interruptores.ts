import type { CodexEntity } from '../../data/codexEntities';
import { nodeRangeLabel, nodeView, type PuzzleFormatDef } from './types';

/**
 * INTERRUPTORES (antes SECUENCIAL): pulsar los nodos de la cultura más antigua a la más reciente
 * (o al revés). Siempre M = K: no hay distractores, para que no haya dudas con saltos en el orden.
 * Solo se eligen fichas de periodos distintos (mismo `order` = mismo periodo).
 */
export const INTERRUPTORES: PuzzleFormatDef = {
  kind: 'INTERRUPTORES',
  title: 'Interruptores',
  keyPageId: 'hoja_cronologia',
  distractors: false,

  build(rng, pool, n) {
    const byOrder = new Map<number, CodexEntity[]>();
    for (const e of pool) byOrder.set(e.order, [...(byOrder.get(e.order) ?? []), e]);
    if (byOrder.size < n) return null;
    const orders = rng.shuffle([...byOrder.keys()]).slice(0, n);
    const chosen = rng.shuffle(orders.map((o) => rng.pick(byOrder.get(o)!)));
    const ascending = rng.next() >= 0.35;
    const expectedSequence = chosen
      .map((e, idx) => ({ idx, order: e.order }))
      .sort((a, b) => (ascending ? a.order - b.order : b.order - a.order))
      .map((x) => x.idx);
    return {
      noteTitle: `NOTA ANTIGUA — INTERRUPTORES (${nodeRangeLabel(n)})`,
      noteText: ascending
        ? '«Pulsa los interruptores en orden desde la cultura MÁS ANTIGUA hasta la MÁS RECIENTE.»'
        : '«Pulsa los interruptores en orden desde la cultura MÁS RECIENTE hasta la MÁS ANTIGUA.»',
      nodes: chosen.map(nodeView),
      expectedSequence,
      distractors: 0
    };
  },

  solvable(s) {
    const n = s.nodes.length;
    return s.expectedSequence.length === n && new Set(s.expectedSequence).size === n && s.expectedSequence.every((i) => i >= 0 && i < n);
  }
};
