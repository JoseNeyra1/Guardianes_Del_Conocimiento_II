import type { CodexEntity } from '../../data/codexEntities';
import type { IntiRing, PuzzleFormatDef } from './types';

/**
 * v0.22.3: RUEDAS DEL INTIHUATANA (anillos concéntricos y palancas direccionales).
 *
 * Alrededor del cofre hay 3 o 4 anillos; cada uno es una columna del Códice (Cultura, Periodo, Año,
 * Reliquia) con 3 a 5 opciones (las de más son distractores). Al sur, una palanca por anillo:
 * usarla ([E] o un golpe) desde su mitad izquierda gira el anillo −1, y desde la derecha, +1.
 * Hay que alinear sobre la franja dorada (arriba de los anillos) la fila de la cultura que describe
 * la nota y validar en el cofre.
 */

interface RingField {
  field: string;
  get(e: CodexEntity): string;
}

const CULTURE: RingField = { field: 'Cultura', get: (e) => `${e.symbol} ${e.shortName}` };
const OTHER_FIELDS: RingField[] = [
  { field: 'Periodo', get: (e) => e.periodName },
  { field: 'Año', get: (e) => e.yearLabel },
  { field: 'Reliquia', get: (e) => `${e.relicIcon} ${e.relicName}` }
];

export const INTIHUATANA: PuzzleFormatDef = {
  kind: 'INTIHUATANA',
  title: 'Ruedas del Intihuatana',
  keyPageId: 'hoja_cronologia',
  distractors: true,

  build(rng, pool, n) {
    const count = n <= 4 ? 3 : 4;
    for (const target of rng.shuffle(pool)) {
      // La pista (el hito) tiene que señalar a una sola cultura
      if (pool.some((e) => e.id !== target.id && e.hito === target.hito)) continue;
      const fields = [CULTURE, ...rng.shuffle(OTHER_FIELDS).slice(0, count - 1)];
      const rings: IntiRing[] = [];
      for (const f of fields) {
        const value = f.get(target);
        const others = [...new Set(pool.map((e) => f.get(e)).filter((v) => v !== value))];
        if (others.length < 2) break;
        const divisions = Math.min(rng.int(3, 5), others.length + 1);
        const options = rng.shuffle([value, ...rng.shuffle(others).slice(0, divisions - 1)]);
        rings.push({ field: f.field, options, answer: options.indexOf(value), pos: rng.int(0, options.length - 1) });
      }
      if (rings.length !== count) continue;
      // Que al empezar haya al menos dos anillos fuera de lugar
      for (const ring of rings) {
        if (rings.filter((q) => q.pos !== q.answer).length >= 2) break;
        if (ring.pos === ring.answer) ring.pos = (ring.answer + rng.int(1, ring.options.length - 1)) % ring.options.length;
      }
      return {
        noteTitle: `NOTA ANTIGUA — RUEDAS DEL INTIHUATANA (${count} anillos)`,
        noteText:
          `«Alinea sobre la franja dorada la fila del Códice de la cultura que nos dejó esto: ${target.hito}.` +
          ` Cada palanca del sur gira su anillo: úsala ([E] o un golpe) desde su lado izquierdo ◄ para girar −1 y desde el derecho ► para +1. Valida en el cofre.»`,
        nodes: [],
        distractors: rings.reduce((acc, q) => acc + q.options.length - 1, 0),
        rings
      };
    }
    return null;
  },

  solvable(s) {
    const r = s.rings;
    if (!r || r.length < 3 || r.length > 4) return false;
    return r.every(
      (q) =>
        q.options.length >= 3 &&
        q.options.length <= 5 &&
        new Set(q.options).size === q.options.length &&
        q.answer >= 0 &&
        q.answer < q.options.length &&
        q.pos >= 0 &&
        q.pos < q.options.length
    );
  }
};
