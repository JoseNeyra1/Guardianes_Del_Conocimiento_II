import type { Direction } from '../../rules/dungeonGenerator';
import { ROOM_CENTER_X, ROOM_CENTER_Y, ROOM_INNER_H, ROOM_INNER_W, ROOM_INNER_X, ROOM_INNER_Y } from './layout';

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
  const rows = [ROOM_CENTER_Y - 40, ROOM_CENTER_Y + 60, ROOM_CENTER_Y - 120, ROOM_CENTER_Y + 140];
  const cols = [150, 225, 75, 300, 360];
  const candidates: { x: number; y: number }[] = [];
  for (const y of rows) for (const dx of cols) candidates.push({ x: ROOM_CENTER_X - dx, y }, { x: ROOM_CENTER_X + dx, y });
  for (const c of candidates) {
    if (out.length >= count) break;
    if (c.x < ROOM_INNER_X + 40 || c.x > ROOM_INNER_X + ROOM_INNER_W - 40) continue;
    if (c.y < ROOM_INNER_Y + 40 || c.y > ROOM_INNER_Y + ROOM_INNER_H - 40) continue;
    if (dist(c, CHEST_POS) < 100 || dist(c, PILLAR_POS) < 80) continue;
    if (nodes.some((n) => dist(c, n) < 70)) continue;
    if (doors.some((d) => dist(c, DOOR_SPOTS[d]) < 80)) continue;
    if (out.some((o) => dist(c, o) < 64)) continue;
    out.push(c);
  }
  // Si no alcanzan (no debería), se reparten en la fila de abajo
  while (out.length < count) out.push({ x: ROOM_CENTER_X - 300 + out.length * 70, y: ROOM_CENTER_Y + 150 });
  return out;
}
