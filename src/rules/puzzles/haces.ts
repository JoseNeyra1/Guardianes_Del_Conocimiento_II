import { CODEX_CRITERIA, entityMatches, type CodexEntity } from '../../data/codexEntities';
import type { SeededRng } from '../prng';
import type { BeamBoard, BeamCell, BeamMirror, BeamPort, PuzzleFormatDef } from './types';

/**
 * v0.22.3: HACES DE LUZ Y PRISMAS (óptica ortogonal en un tablero de 5×5 o 6×6).
 *
 * Un emisor arriba o abajo del tablero lanza un haz que avanza en línea recta; los espejos (`/` y
 * `\`) lo doblan 90°, los bloques de piedra lo cortan y los prismas lo dejan pasar. Un golpe o [E]
 * gira un espejo 90°. Hay que llevar el haz al receptor atravesando TODOS los prismas de las
 * culturas que cumplen la regla y NINGUNO de los prohibidos, y validar en el cofre.
 *
 * Generación inversa: primero se traza el camino del haz (con sus espejos bien girados), se ponen
 * los prismas válidos sobre él y, fuera de él, los prohibidos (donde caería el haz con un espejo mal
 * girado), los bloques y algún espejo de más. Al final los espejos se desordenan.
 */

interface Dir {
  dr: number;
  dc: number;
}

/** Hacia dónde sale el haz al tocar un espejo. */
export function reflect(m: BeamMirror, d: Dir): Dir {
  return m === '/' ? { dr: -d.dc, dc: -d.dr } : { dr: d.dc, dc: d.dr };
}

/** Espejo que dobla el haz de `d` hacia `o`. */
const mirrorFor = (d: Dir, o: Dir): BeamMirror => (-d.dc === o.dr && -d.dr === o.dc ? '/' : '\\');

/** Celda donde entra el haz desde una entrada, y su dirección. */
function entry(p: BeamPort, size: number): { r: number; c: number; d: Dir } {
  return p.side === 'N' ? { r: 0, c: p.col, d: { dr: 1, dc: 0 } } : { r: size - 1, c: p.col, d: { dr: -1, dc: 0 } };
}

const samePort = (a: BeamPort | null, b: BeamPort): boolean => !!a && a.side === b.side && a.col === b.col;

export interface BeamTrace {
  /** Celdas que atraviesa el haz, en orden (sin el bloque que lo corta). */
  cells: number[];
  /** ¿Sale por el receptor? */
  reached: boolean;
  /** Por dónde sale del tablero (null si lo corta un bloque o sale por un costado). */
  exit: BeamPort | null;
  /** Bloque que lo cortó, o null. */
  blockedAt: number | null;
  /** Fila y columna donde termina (fuera del tablero o el bloque), para dibujar el último tramo. */
  end: { r: number; c: number };
}

/** Recorre el haz con los espejos como están (o como dice `mirrors`). */
export function traceBeam(b: BeamBoard, mirrors?: readonly (BeamMirror | null)[]): BeamTrace {
  const size = b.size;
  let { r, c, d } = entry(b.emitter, size);
  const cells: number[] = [];
  const seen = new Set<string>();
  for (let guard = 0; guard < size * size * 4 + 4; guard++) {
    if (r < 0 || r >= size || c < 0 || c >= size) {
      const exit: BeamPort | null = r < 0 ? { side: 'N', col: c } : r >= size ? { side: 'S', col: c } : null;
      return { cells, reached: samePort(exit, b.receptor), exit, blockedAt: null, end: { r, c } };
    }
    const i = r * size + c;
    const key = `${i}:${d.dr},${d.dc}`;
    if (seen.has(key)) break;
    seen.add(key);
    const cell = b.cells[i];
    if (cell.t === 'block') return { cells, reached: false, exit: null, blockedAt: i, end: { r, c } };
    cells.push(i);
    if (cell.t === 'mirror') d = reflect((mirrors?.[i] ?? cell.mirror) as BeamMirror, d);
    r += d.dr;
    c += d.dc;
  }
  return { cells, reached: false, exit: null, blockedAt: null, end: { r, c } };
}

export interface BeamCheck {
  reached: boolean;
  /** Prismas válidos que el haz no atraviesa. */
  missing: number;
  /** Prismas prohibidos que el haz atraviesa. */
  forbidden: number;
  ok: boolean;
}

export function checkBeam(b: BeamBoard, mirrors?: readonly (BeamMirror | null)[]): BeamCheck {
  const t = traceBeam(b, mirrors);
  const lit = new Set(t.cells);
  let missing = 0;
  let forbidden = 0;
  b.cells.forEach((cell, i) => {
    if (cell.t !== 'prism') return;
    if (cell.ok && !lit.has(i)) missing++;
    if (!cell.ok && lit.has(i)) forbidden++;
  });
  return { reached: t.reached, missing, forbidden, ok: t.reached && missing === 0 && forbidden === 0 };
}

interface GenPath {
  cells: number[];
  /** Espejo (bien girado) de cada celda donde dobla, y la dirección con que entra el haz. */
  turns: Map<number, { m: BeamMirror; d: Dir }>;
  emitter: BeamPort;
  receptor: BeamPort;
}

/** Camino al azar del haz: entra por arriba o abajo, dobla en algunos espejos y sale por arriba o abajo. */
function randomPath(rng: SeededRng, size: number): GenPath | null {
  const emitter: BeamPort = { side: rng.next() < 0.5 ? 'N' : 'S', col: rng.int(0, size - 1) };
  let { r, c, d } = entry(emitter, size);
  const cells: number[] = [];
  const used = new Set<number>();
  const turns = new Map<number, { m: BeamMirror; d: Dir }>();
  let sinceTurn = 0;
  for (let guard = 0; guard < size * size + 2; guard++) {
    if (r < 0 || r >= size || c < 0 || c >= size) {
      if (d.dr === 0) return null; // salió por un costado
      const receptor: BeamPort = { side: d.dr < 0 ? 'N' : 'S', col: c };
      if (samePort(receptor, emitter)) return null;
      return { cells, turns, emitter, receptor };
    }
    const i = r * size + c;
    if (used.has(i)) return null;
    used.add(i);
    cells.push(i);
    if (sinceTurn >= 1 && rng.next() < 0.42) {
      const perp: Dir[] = d.dr !== 0 ? [{ dr: 0, dc: 1 }, { dr: 0, dc: -1 }] : [{ dr: 1, dc: 0 }, { dr: -1, dc: 0 }];
      const o = rng.pick(perp);
      turns.set(i, { m: mirrorFor(d, o), d });
      d = o;
      sinceTurn = 0;
    } else sinceTurn++;
    r += d.dr;
    c += d.dc;
  }
  return null;
}

const prismOf = (e: CodexEntity, ok: boolean): BeamCell => ({ t: 'prism', entityId: e.id, symbol: e.symbol, color: e.color, ok });
const flip = (m: BeamMirror): BeamMirror => (m === '/' ? '\\' : '/');

export const HACES: PuzzleFormatDef = {
  kind: 'HACES',
  title: 'Haces de luz',
  keyPageId: 'hoja_regiones',
  distractors: true,

  build(rng, pool, n) {
    const size = n <= 4 ? 5 : 6;
    for (const crit of rng.shuffle(CODEX_CRITERIA)) {
      const yes = rng.shuffle(pool.filter((e) => entityMatches(e, crit) === true));
      const no = pool.filter((e) => entityMatches(e, crit) === false);
      if (yes.length < 2 || no.length < 1) continue;
      const k = Math.min(yes.length, rng.int(2, 3));
      for (let tries = 0; tries < 60; tries++) {
        const path = randomPath(rng, size);
        if (!path || path.turns.size < 2 || path.cells.length < size + 2) continue;
        const straight = path.cells.filter((i) => !path.turns.has(i));
        if (straight.length < k) continue;

        const total = size * size;
        const cells: BeamCell[] = Array.from({ length: total }, () => ({ t: 'empty' }) as BeamCell);
        const solution: (BeamMirror | null)[] = Array.from({ length: total }, () => null);
        for (const [i, t] of path.turns) {
          cells[i] = { t: 'mirror', mirror: t.m };
          solution[i] = t.m;
        }
        rng.shuffle(straight)
          .slice(0, k)
          .forEach((i, j) => (cells[i] = prismOf(yes[j], true)));

        // Celdas fuera del camino: primero donde caería el haz con un espejo mal girado
        const onPath = new Set(path.cells);
        const free = (i: number) => !onPath.has(i) && cells[i].t === 'empty';
        const tempting: number[] = [];
        for (const [i, t] of path.turns) {
          const o = reflect(flip(t.m), t.d);
          const r = Math.floor(i / size) + o.dr;
          const c = (i % size) + o.dc;
          if (r >= 0 && r < size && c >= 0 && c < size && free(r * size + c)) tempting.push(r * size + c);
        }
        const rest = () => rng.shuffle(Array.from({ length: total }, (_, i) => i).filter(free));
        const take = (count: number, prefer: number[]): number[] => {
          const out: number[] = [];
          for (const i of [...rng.shuffle(prefer), ...rest()]) {
            if (out.length >= count) break;
            if (free(i) && !out.includes(i)) out.push(i);
          }
          return out;
        };
        const forbidden = take(rng.int(1, 2), tempting);
        forbidden.forEach((i) => (cells[i] = prismOf(rng.pick(no), false)));
        take(rng.int(1, 3), tempting).forEach((i) => (cells[i] = { t: 'block' }));
        const decoys = take(rng.int(0, 2), []);
        decoys.forEach((i) => (cells[i] = { t: 'mirror', mirror: rng.next() < 0.5 ? '/' : '\\' }));

        // Se desordenan los espejos del camino (al menos la mitad queda mal)
        const turnCells = rng.shuffle([...path.turns.keys()]);
        const wrong = Math.max(1, Math.ceil(turnCells.length / 2));
        turnCells.forEach((i, j) => (cells[i].mirror = j < wrong ? flip(solution[i]!) : rng.next() < 0.5 ? '/' : '\\'));

        const board: BeamBoard = { size, cells, emitter: path.emitter, receptor: path.receptor, solution };
        if (checkBeam(board).ok) cells[turnCells[0]].mirror = flip(solution[turnCells[0]]!);
        return {
          noteTitle: `NOTA ANTIGUA — HACES DE LUZ (${size}×${size})`,
          noteText:
            `«Golpea los espejos (o usa [E]) para girarlos y guía la luz del emisor ☀ al receptor ◎.` +
            ` El haz debe atravesar TODOS los prismas de culturas ${crit.phrase} y NINGÚN otro. Las piedras cortan la luz. Valida en el cofre.»`,
          nodes: [],
          criterionId: crit.id,
          distractors: forbidden.length + decoys.length,
          beam: board
        };
      }
    }
    return null;
  },

  solvable(s) {
    const b = s.beam;
    if (!b || b.cells.length !== b.size * b.size || b.solution.length !== b.cells.length) return false;
    if (!b.cells.some((c) => c.t === 'prism' && c.ok)) return false;
    if (b.solution.some((m, i) => m !== null && b.cells[i].t !== 'mirror')) return false;
    // Con los espejos de la solución (los demás como están), el haz llega bien
    const mirrors = b.cells.map((c, i) => (c.t === 'mirror' ? (b.solution[i] ?? c.mirror ?? null) : null));
    return checkBeam(b, mirrors).ok;
  }
};
