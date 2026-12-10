import type { Direction } from '../../rules/dungeonGenerator';
import { ROOM_CENTER_X, ROOM_CENTER_Y, ROOM_INNER_H, ROOM_INNER_W, ROOM_INNER_X, ROOM_INNER_Y, tileToWorld } from './layout';

/**
 * v0.22.0: DÓNDE VAN LOS NODOS DE UNA SALA DE ACERTIJO (3 a 6), por cálculo polar.
 *
 * Los nodos van en una elipse alrededor del cofre, repartidos simétricamente y con el norte libre
 * (ahí está el pilar de la nota):
 * - 3: triángulo invertido (2 arriba a los lados y 1 abajo al centro);
 * - 4: cuadrado;
 * - 5: pentágono (2 arriba, 2 a los lados y 1 abajo);
 * - 6: hexágono.
 * Si un nodo queda pegado a la puerta de la sala (o al pilar, al cofre o a otro nodo), la figura
 * se gira de a 5° hasta que quepa (y si no, se ensancha la elipse y se aceptan márgenes algo menores). Es determinista: el servidor y la vista calculan lo mismo.
 */

export const PUZZLE_RING = { cx: ROOM_CENTER_X, cy: ROOM_CENTER_Y + 12, rx: 280, ry: 135 } as const;
/** Pilar de la nota (centro de su cuerpo) y cofre. */
const PILLAR_POS = { x: ROOM_CENTER_X, y: ROOM_CENTER_Y - 100 };
const CHEST_POS = { x: ROOM_CENTER_X, y: ROOM_CENTER_Y + 10 };

/** Punto de entrada de cada puerta (donde aparece el jugador al entrar). */
export const DOOR_SPOTS: Record<Direction, { x: number; y: number }> = {
  N: { x: ROOM_CENTER_X, y: ROOM_INNER_Y + 28 },
  S: { x: ROOM_CENTER_X, y: ROOM_INNER_Y + ROOM_INNER_H - 28 },
  W: { x: ROOM_INNER_X + 28, y: ROOM_CENTER_Y },
  E: { x: ROOM_INNER_X + ROOM_INNER_W - 28, y: ROOM_CENTER_Y }
};

type Clear = { door: number; pillar: number; chest: number; node: number; wall: number };
/** Márgenes: primero los holgados; si la figura no cabe, unos algo más justos. */
/** Vasijas decorativas de las esquinas (baldosas 0,0 y 12,6). */
const CORNER_POTS = [tileToWorld(0, 0), tileToWorld(12, 6)];
const CLEAR_STRICT: Clear = { door: 125, pillar: 110, chest: 120, node: 120, wall: 50 };
const CLEAR_TIGHT: Clear = { door: 105, pillar: 95, chest: 120, node: 120, wall: 50 };
/** Anchos de la elipse que se prueban (más ancha = más lejos del pilar y de la puerta sur). */
const RX_VARIANTS = [PUZZLE_RING.rx, 300, 320];

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

function ringPoints(n: number, offsetDeg: number, rx: number = PUZZLE_RING.rx): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let k = 0; k < n; k++) {
    const deg = -90 + 180 / n + (k * 360) / n + offsetDeg;
    const rad = (deg * Math.PI) / 180;
    out.push({
      x: Math.round(PUZZLE_RING.cx + Math.cos(rad) * rx),
      y: Math.round(PUZZLE_RING.cy + Math.sin(rad) * PUZZLE_RING.ry)
    });
  }
  return out;
}

function fits(points: { x: number; y: number }[], doors: readonly Direction[], CLEAR: Clear): boolean {
  const minX = ROOM_INNER_X + CLEAR.wall;
  const maxX = ROOM_INNER_X + ROOM_INNER_W - CLEAR.wall;
  const minY = ROOM_INNER_Y + CLEAR.wall;
  const maxY = ROOM_INNER_Y + ROOM_INNER_H - CLEAR.wall;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) return false;
    if (dist(p, PILLAR_POS) < CLEAR.pillar || dist(p, CHEST_POS) < CLEAR.chest) return false;
    for (const d of doors) if (dist(p, DOOR_SPOTS[d]) < CLEAR.door) return false;
    for (let j = 0; j < i; j++) if (dist(p, points[j]) < CLEAR.node) return false;
  }
  return true;
}

/**
 * Posiciones de los `n` nodos (en el orden I, II, III…) para una sala con puertas en `doors`.
 * Los nodos se numeran en el sentido de las agujas del reloj desde el de arriba a la derecha.
 */
export function puzzleNodePositions(n: number, doors: readonly Direction[]): { x: number; y: number }[] {
  let best = ringPoints(n, 0);
  let bestScore = -Infinity;
  for (const clear of [CLEAR_STRICT, CLEAR_TIGHT]) {
    for (const rx of RX_VARIANTS) {
      for (let step = 0; step <= 36; step++) {
        const off = step === 0 ? 0 : (step % 2 === 1 ? 1 : -1) * Math.ceil(step / 2) * 5;
        const pts = ringPoints(n, off, rx);
        if (fits(pts, doors, clear)) return pts;
        // Por si nada cabe (no pasa con una sola puerta): la que más se aleja de las puertas
        const score = Math.min(Infinity, ...pts.flatMap((p) => doors.map((d) => dist(p, DOOR_SPOTS[d]))));
        if (score > bestScore) {
          bestScore = score;
          best = pts;
        }
      }
    }
  }
  return best;
}

/** Puertas de una sala, para `puzzleNodePositions`. */
export function roomDoorDirs(room: { doors: Partial<Record<Direction, string>> }): Direction[] {
  return (['N', 'E', 'S', 'W'] as Direction[]).filter((d) => room.doors[d]);
}

const layoutCache = new Map<string, { x: number; y: number }[]>();

/** Posiciones de los nodos del acertijo de `room` (memorizadas por cantidad y puertas). */
export function roomNodePositions(room: {
  doors: Partial<Record<Direction, string>>;
  puzzle?: { nodes: readonly unknown[] };
}): { x: number; y: number }[] {
  const n = room.puzzle?.nodes.length ?? 0;
  if (n === 0) return [];
  const doors = roomDoorDirs(room);
  const key = `${n}:${doors.join('')}`;
  let pts = layoutCache.get(key);
  if (!pts) {
    pts = puzzleNodePositions(n, doors);
    layoutCache.set(key, pts);
  }
  return pts;
}

/**
 * Sitios del suelo donde empiezan los pedestales cargables: lejos de los nodos, del cofre, del
 * pilar y de las puertas, y separados entre sí.
 */
export function pedestalStartSpots(
  nodes: readonly { x: number; y: number }[],
  doors: readonly Direction[],
  count: number
): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  // Cuadrícula de toda la sala; se prefieren los sitios cerca del centro
  const candidates: { x: number; y: number }[] = [];
  for (let y = ROOM_INNER_Y + 52; y <= ROOM_INNER_Y + ROOM_INNER_H - 52; y += 28) {
    for (let x = ROOM_INNER_X + 52; x <= ROOM_INNER_X + ROOM_INNER_W - 52; x += 28) candidates.push({ x, y });
  }
  candidates.sort((p, q) => dist(p, CHEST_POS) - dist(q, CHEST_POS) || p.x - q.x || p.y - q.y);
  // Primero con márgenes holgados; si no alcanzan, algo más justos
  for (const nodeGap of [100, 84, 70]) {
    for (const c of candidates) {
      if (out.length >= count) break;
      if (dist(c, CHEST_POS) < 100 || dist(c, PILLAR_POS) < 80) continue;
      if (CORNER_POTS.some((pot) => dist(c, pot) < 64)) continue;
      if (nodes.some((n) => dist(c, n) < nodeGap)) continue;
      if (doors.some((d) => dist(c, DOOR_SPOTS[d]) < 80)) continue;
      if (out.some((o) => dist(c, o) < 84)) continue;
      out.push(c);
    }
  }
  // Si aun así no alcanzan (no debería), se reparten en la fila de abajo
  while (out.length < count) out.push({ x: ROOM_CENTER_X - 300 + out.length * 70, y: ROOM_CENTER_Y + 150 });
  return out;
}

/** v0.22.1: lado de una baldosa de Nazca (px). */
export const NAZCA_TILE = 56;
/** Margen dentro de cada baldosa que no cuenta (evita pasar de una a otra por la esquina). */
const NAZCA_DEAD = 8;

export interface NazcaLayout {
  x0: number;
  y0: number;
  size: number;
  tile: number;
}

/**
 * Dónde va el tablero de Nazca: a un lado del cofre (el pilar queda arriba), en el lado contrario
 * a la puerta si la sala entra por este u oeste.
 */
export function nazcaBoardLayout(size: number, doors: readonly Direction[], tile: number = NAZCA_TILE): NazcaLayout {
  const side = doors.includes('E') ? -1 : 1;
  const span = size * tile;
  const cx = ROOM_CENTER_X + side * 260;
  const cy = ROOM_CENTER_Y + 12;
  return { x0: Math.round(cx - span / 2), y0: Math.round(cy - span / 2), size, tile };
}

export function roomNazcaLayout(room: {
  doors: Partial<Record<Direction, string>>;
  puzzle?: { board?: { size: number } };
}): NazcaLayout | null {
  const size = room.puzzle?.board?.size;
  return size ? nazcaBoardLayout(size, roomDoorDirs(room)) : null;
}

/** Centro de la baldosa `cell`. */
export function nazcaCellCenter(l: NazcaLayout, cell: number): { x: number; y: number } {
  const r = Math.floor(cell / l.size);
  const c = cell % l.size;
  return { x: l.x0 + c * l.tile + l.tile / 2, y: l.y0 + r * l.tile + l.tile / 2 };
}

/**
 * Baldosa bajo (x, y): el índice; 'edge' si está en el borde muerto de una baldosa (no cuenta);
 * null si está fuera del tablero.
 */
export function nazcaCellAt(l: NazcaLayout, x: number, y: number): number | 'edge' | null {
  const span = l.size * l.tile;
  const dx = x - l.x0;
  const dy = y - l.y0;
  if (dx < 0 || dy < 0 || dx >= span || dy >= span) return null;
  const c = Math.floor(dx / l.tile);
  const r = Math.floor(dy / l.tile);
  const lx = dx - c * l.tile;
  const ly = dy - r * l.tile;
  if (lx < NAZCA_DEAD || ly < NAZCA_DEAD || lx > l.tile - NAZCA_DEAD || ly > l.tile - NAZCA_DEAD) return 'edge';
  return r * l.size + c;
}

/** v0.22.3: lado de una celda de los Haces de luz (px). El tablero va donde el de Nazca. */
export const BEAM_TILE = 48;

export function roomBeamLayout(room: {
  doors: Partial<Record<Direction, string>>;
  puzzle?: { beam?: { size: number } };
}): NazcaLayout | null {
  const size = room.puzzle?.beam?.size;
  return size ? nazcaBoardLayout(size, roomDoorDirs(room), BEAM_TILE) : null;
}

/** Centro de la celda (r, c) aunque quede fuera del tablero (las entradas están en la fila −1 o `size`). */
export function boardPoint(l: NazcaLayout, r: number, c: number): { x: number; y: number } {
  return { x: l.x0 + c * l.tile + l.tile / 2, y: l.y0 + r * l.tile + l.tile / 2 };
}

/** Centro del emisor o del receptor de los Haces de luz. */
export function beamPortCenter(l: NazcaLayout, port: { side: 'N' | 'S'; col: number }): { x: number; y: number } {
  return boardPoint(l, port.side === 'N' ? -1 : l.size, port.col);
}

/** v0.22.3: anillos del Intihuatana (elipses alrededor del cofre, del centro hacia fuera). */
export const INTI_CENTER = { x: CHEST_POS.x, y: CHEST_POS.y };
export function intiRingRadii(i: number): { rx: number; ry: number } {
  return { rx: 100 + i * 58, ry: 34 + i * 20 };
}

/** Punto del anillo `i` en el ángulo `deg` (−90 = arriba, sobre la franja dorada). */
export function intiRingPoint(i: number, deg: number): { x: number; y: number } {
  const { rx, ry } = intiRingRadii(i);
  const rad = (deg * Math.PI) / 180;
  return { x: Math.round(INTI_CENTER.x + Math.cos(rad) * rx), y: Math.round(INTI_CENTER.y + Math.sin(rad) * ry) };
}

/** Palancas del Intihuatana: una fila al sur de los anillos (la del anillo interior a la izquierda). */
export function intiLeverPositions(count: number): { x: number; y: number }[] {
  return Array.from({ length: count }, (_, i) => ({ x: ROOM_CENTER_X + Math.round((i - (count - 1) / 2) * 120), y: ROOM_CENTER_Y + 160 }));
}
