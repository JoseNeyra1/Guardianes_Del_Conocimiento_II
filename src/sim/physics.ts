/**
 * v0.11.0: FÍSICA PROPIA de la simulación (sin Phaser). Es simple a propósito:
 *  - Cuerpos circulares (jugador, enemigos, balas) con velocidad en px/s.
 *  - Sólidos rectangulares (muros, rocas) y los bordes interiores de la sala.
 *  - Sin gravedad, rotación ni rebotes: al chocar, el cuerpo se desliza (pierde solo la
 *    parte de la velocidad que va contra la superficie), como los colliders de Arcade.
 * Corre igual en el navegador y en Node.
 */

export interface Circle {
  x: number;
  y: number;
  r: number;
}

export interface SimBody extends Circle {
  /** Velocidad en px/s. */
  vx: number;
  vy: number;
  /** No lo mueven los empujones entre cuerpos (p. ej. un jefe). */
  immovable?: boolean;
}

/** Rectángulo por su esquina superior izquierda. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Interior de la sala (los cuerpos quedan dentro, contando su radio). */
export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Lo que un cuerpo puede chocar al moverse. */
export interface SimGeometry {
  bounds: Bounds;
  solids: readonly Rect[];
}

export interface MoveResult {
  hitSolid: boolean;
  hitBounds: boolean;
}

/**
 * Empuje mínimo para sacar el círculo del rectángulo, o null si no se tocan.
 * `nx, ny` es la normal (hacia afuera del rectángulo) y `depth` cuánto se superponen.
 */
export function circleRectContact(c: Circle, rect: Rect): { nx: number; ny: number; depth: number } | null {
  const cx = Math.min(Math.max(c.x, rect.x), rect.x + rect.w);
  const cy = Math.min(Math.max(c.y, rect.y), rect.y + rect.h);
  const dx = c.x - cx;
  const dy = c.y - cy;
  const d2 = dx * dx + dy * dy;
  if (d2 >= c.r * c.r) return null;
  if (d2 > 1e-9) {
    const d = Math.sqrt(d2);
    return { nx: dx / d, ny: dy / d, depth: c.r - d };
  }
  // El centro está dentro del rectángulo: sale por el borde más cercano
  const left = c.x - rect.x;
  const right = rect.x + rect.w - c.x;
  const top = c.y - rect.y;
  const bottom = rect.y + rect.h - c.y;
  const m = Math.min(left, right, top, bottom);
  if (m === left) return { nx: -1, ny: 0, depth: left + c.r };
  if (m === right) return { nx: 1, ny: 0, depth: right + c.r };
  if (m === top) return { nx: 0, ny: -1, depth: top + c.r };
  return { nx: 0, ny: 1, depth: bottom + c.r };
}

/** Quita la parte de la velocidad que va contra la normal (deslizarse). */
function slide(b: SimBody, nx: number, ny: number): void {
  const dot = b.vx * nx + b.vy * ny;
  if (dot < 0) {
    b.vx -= dot * nx;
    b.vy -= dot * ny;
  }
}

/** Saca el cuerpo de los sólidos que toca. Devuelve si tocó alguno. */
export function resolveSolids(b: SimBody, solids: readonly Rect[]): boolean {
  let hit = false;
  // Dos pasadas: al salir de un sólido puede quedar dentro de su vecino
  for (let pass = 0; pass < 2; pass++) {
    let moved = false;
    for (const rect of solids) {
      // Descarte rápido por caja
      if (b.x + b.r <= rect.x || b.x - b.r >= rect.x + rect.w || b.y + b.r <= rect.y || b.y - b.r >= rect.y + rect.h) continue;
      const c = circleRectContact(b, rect);
      if (!c) continue;
      b.x += c.nx * c.depth;
      b.y += c.ny * c.depth;
      slide(b, c.nx, c.ny);
      hit = moved = true;
    }
    if (!moved) break;
  }
  return hit;
}

/** Deja el cuerpo dentro de los bordes. Devuelve si tocó alguno. */
export function clampToBounds(b: SimBody, bounds: Bounds): boolean {
  let hit = false;
  const minX = bounds.minX + b.r;
  const maxX = bounds.maxX - b.r;
  const minY = bounds.minY + b.r;
  const maxY = bounds.maxY - b.r;
  if (b.x < minX) {
    b.x = minX;
    if (b.vx < 0) b.vx = 0;
    hit = true;
  } else if (b.x > maxX) {
    b.x = maxX;
    if (b.vx > 0) b.vx = 0;
    hit = true;
  }
  if (b.y < minY) {
    b.y = minY;
    if (b.vy < 0) b.vy = 0;
    hit = true;
  } else if (b.y > maxY) {
    b.y = maxY;
    if (b.vy > 0) b.vy = 0;
    hit = true;
  }
  return hit;
}

/** Máximo de sub-pasos por movimiento (una bala muy rápida no atraviesa una roca). */
const MAX_SUBSTEPS = 16;

/**
 * Mueve el cuerpo `dtMs` según su velocidad, en sub-pasos de a lo sumo medio radio,
 * chocando con los sólidos y los bordes.
 */
export function moveBody(b: SimBody, dtMs: number, geo: SimGeometry): MoveResult {
  const res: MoveResult = { hitSolid: false, hitBounds: false };
  const dt = dtMs / 1000;
  const dist = Math.hypot(b.vx, b.vy) * dt;
  const steps = Math.min(MAX_SUBSTEPS, Math.max(1, Math.ceil(dist / Math.max(1, b.r * 0.5))));
  const sdt = dt / steps;
  for (let i = 0; i < steps; i++) {
    if (b.vx === 0 && b.vy === 0) break;
    b.x += b.vx * sdt;
    b.y += b.vy * sdt;
    if (resolveSolids(b, geo.solids)) res.hitSolid = true;
    if (clampToBounds(b, geo.bounds)) res.hitBounds = true;
  }
  return res;
}

/**
 * Separa dos círculos que se superponen. Cada uno se mueve la mitad, salvo que uno sea
 * inmóvil (entonces se mueve solo el otro). Devuelve si se tocaban.
 */
export function separateCircles(a: SimBody, b: SimBody): boolean {
  const min = a.r + b.r;
  const dx0 = b.x - a.x;
  const dy0 = b.y - a.y;
  const d2 = dx0 * dx0 + dy0 * dy0;
  if (d2 >= min * min) return false;
  if (a.immovable && b.immovable) return true;
  const d = Math.sqrt(d2);
  // Encima uno del otro: se separan en horizontal
  const dx = d < 1e-6 ? 1 : dx0 / d;
  const dy = d < 1e-6 ? 0 : dy0 / d;
  const overlap = min - d;
  const shareA = a.immovable ? 0 : b.immovable ? 1 : 0.5;
  const shareB = 1 - shareA;
  a.x -= dx * overlap * shareA;
  a.y -= dy * overlap * shareA;
  b.x += dx * overlap * shareB;
  b.y += dy * overlap * shareB;
  return true;
}

/** ¿El punto está dentro de algún sólido? */
export function pointInRects(x: number, y: number, rects: readonly Rect[]): boolean {
  for (const r of rects) {
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return true;
  }
  return false;
}

/** ¿Se tocan dos círculos? */
export function circlesOverlap(a: Circle, b: Circle): boolean {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const r = a.r + b.r;
  return dx * dx + dy * dy < r * r;
}
