import { nodeRangeLabel, nodeView, type MovablePedestalState, type PuzzleFormatDef } from './types';

/** Máximo de reliquias en el suelo (las bases más las sobrantes). */
export const MAX_PEDESTALS = 8;

/**
 * PEDESTALES (antes PARES), asociación 1:1: cada reliquia va a la base de su cultura. Hay más
 * reliquias que bases (M ≥ K): las que sobran son de otras culturas y se quedan en el suelo.
 */
export const PEDESTALES: PuzzleFormatDef = {
  kind: 'PEDESTALES',
  title: 'Pedestales',
  keyPageId: 'hoja_reliquias',
  distractors: true,

  build(rng, pool, n) {
    // Reliquias distintas: dos fichas con la misma reliquia no pueden compartir sala
    const seen = new Set<string>();
    const usable = rng.shuffle(pool).filter((e) => (seen.has(e.relicName) ? false : (seen.add(e.relicName), true)));
    if (usable.length < n) return null;
    const bases = usable.slice(0, n);
    const spare = usable.slice(n);
    const wanted = n <= 4 ? rng.int(1, 2) : 1;
    const extra = spare.slice(0, Math.min(wanted, spare.length, MAX_PEDESTALS - n));
    const pedestals: MovablePedestalState[] = rng.shuffle([...bases, ...extra]).map((e, idx) => ({
      id: `ped_${idx}_${e.id}`,
      conceptId: e.id,
      relicName: e.relicName,
      relicIcon: e.relicIcon,
      placedOnNode: null
    }));
    return {
      noteTitle: `NOTA ANTIGUA — PEDESTALES (${nodeRangeLabel(n)})`,
      noteText:
        `«Pulsa [E] para agarrar cada pilar de Reliquia y vuelve a pulsar [E] sobre la base (${nodeRangeLabel(n)}) de su cultura creadora.` +
        (extra.length > 0 ? ' Cuidado: hay reliquias que no pertenecen a ninguna base.»' : '»'),
      nodes: bases.map(nodeView),
      pedestals,
      distractors: extra.length
    };
  },

  solvable(s) {
    return s.nodes.every((node) => s.pedestals.filter((p) => p.conceptId === node.entityId).length === 1);
  }
};
