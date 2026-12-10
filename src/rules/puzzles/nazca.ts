import { CODEX_CRITERIA, entityMatches, type CodexEntity } from '../../data/codexEntities';
import type { SeededRng } from '../prng';
import type { NazcaBoard, NazcaCell, PuzzleFormatDef } from './types';

/**
 * v0.22.1: LÍNEAS DE NAZCA (trazado continuo en un tablero de 4×4 o 5×5).
 *
 * Generación inversa: primero se traza un camino de la salida (S) a la meta (E) sin repetir
 * baldosas, y sus baldosas reciben glifos de culturas que cumplen la regla; el resto, glifos que no
 * la cumplen (prohibidas). Al pisar S empieza la estela; hay que llegar a E pisando TODAS las
 * baldosas que cumplen la regla, solo en línea recta (sin diagonales) y sin volver sobre la estela.
 * Pisar la estela, una prohibida o llegar a E sin haberlas pisado todas cuenta como error y reinicia.
 */

const neighbors = (cell: number, size: number): number[] => {
  const r = Math.floor(cell / size);
  const c = cell % size;
  const out: number[] = [];
  if (r > 0) out.push(cell - size);
  if (r < size - 1) out.push(cell + size);
  if (c > 0) out.push(cell - 1);
  if (c < size - 1) out.push(cell + 1);
  return out;
};

export const isOrthogonalStep = (a: number, b: number, size: number): boolean => neighbors(a, size).includes(b);

/** Camino al azar sin repetir baldosas, de largo `len` (búsqueda con vuelta atrás). */
function randomPath(rng: SeededRng, size: number, len: number): number[] | null {
  const start = rng.int(0, size * size - 1);
  const path = [start];
  const used = new Set(path);
  let budget = 4000;
  const dfs = (): boolean => {
    if (path.length === len) return true;
    if (--budget <= 0) return false;
    for (const nx of rng.shuffle(neighbors(path[path.length - 1], size))) {
      if (used.has(nx)) continue;
      path.push(nx);
      used.add(nx);
      if (dfs()) return true;
      path.pop();
      used.delete(nx);
    }
    return false;
  };
  return dfs() ? path : null;
}

/** Que el camino no sea una recta: debe doblar al menos dos veces. */
function turns(path: number[]): number {
  let t = 0;
  for (let i = 2; i < path.length; i++) {
    const d1 = path[i - 1] - path[i - 2];
    const d2 = path[i] - path[i - 1];
    if (d1 !== d2) t++;
  }
  return t;
}

const cellOf = (e: CodexEntity, ok: boolean): NazcaCell => ({ entityId: e.id, symbol: e.symbol, color: e.color, ok });

export const NAZCA: PuzzleFormatDef = {
  kind: 'NAZCA',
  title: 'Líneas de Nazca',
  keyPageId: 'hoja_regiones',
  distractors: true,

  build(rng, pool, n) {
    const size = n <= 4 ? 4 : 5;
    for (const crit of rng.shuffle(CODEX_CRITERIA)) {
      const yes = pool.filter((e) => entityMatches(e, crit) === true);
      const no = pool.filter((e) => entityMatches(e, crit) === false);
      if (yes.length < 2 || no.length < 2) continue;
      const total = size * size;
      for (let tries = 0; tries < 20; tries++) {
        const len = rng.int(Math.ceil(total * 0.4), Math.ceil(total * 0.6));
        const path = randomPath(rng, size, len);
        if (!path || turns(path) < 3) continue;
        const onPath = new Set(path);
        const cells: NazcaCell[] = [];
        for (let i = 0; i < total; i++) {
          if (i === path[0] || i === path[path.length - 1]) cells.push({ entityId: null, symbol: i === path[0] ? 'S' : 'E', color: '#fde68a', ok: true });
          else cells.push(onPath.has(i) ? cellOf(rng.pick(yes), true) : cellOf(rng.pick(no), false));
        }
        const board: NazcaBoard = { size, cells, start: path[0], end: path[path.length - 1], path };
        return {
          noteTitle: `NOTA ANTIGUA — LÍNEAS DE NAZCA (${size}×${size})`,
          noteText:
            `«Pisa la S y traza tu línea hasta la E caminando en línea recta, sin diagonales.` +
            ` Pisa TODAS las baldosas de culturas ${crit.phrase} y ninguna otra, y no cruces tu propia estela.»`,
          nodes: [],
          criterionId: crit.id,
          distractors: total - path.length,
          board
        };
      }
    }
    return null;
  },

  solvable(s) {
    const b = s.board;
    if (!b || b.cells.length !== b.size * b.size) return false;
    const okCount = b.cells.filter((c) => c.ok).length;
    if (b.path.length !== okCount || b.path[0] !== b.start || b.path[b.path.length - 1] !== b.end) return false;
    if (new Set(b.path).size !== b.path.length) return false;
    for (let i = 1; i < b.path.length; i++) if (!isOrthogonalStep(b.path[i - 1], b.path[i], b.size)) return false;
    return b.path.every((c) => b.cells[c].ok);
  }
};
