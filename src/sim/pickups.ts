import { emit } from './events';
import { allocId, type SimWorld } from './world';

/**
 * v0.11.2: RECOLECTABLES (oro y orbes de maná que sueltan los enemigos). Al aparecer se
 * dispersan un poco; cerca de un jugador vuelan hacia él y al tocarlo se recogen (evento).
 */
export type PickupKind = 'gold' | 'mana';

export interface SimPickup {
  id: number;
  kind: PickupKind;
  amount: number;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  /** Dispersión inicial: de (fromX, fromY) a (toX, toY) en SCATTER_MS. */
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  ageMs: number;
}

export const PICKUP = {
  scatter: 24,
  scatterMs: 260,
  magnetRadius: 130,
  magnetSpeed: 420,
  collectRadius: 24
} as const;

export function spawnPickup(world: SimWorld, kind: PickupKind, amount: number, x: number, y: number): SimPickup {
  const rng = world.rng.drops;
  const p: SimPickup = {
    id: allocId(world),
    kind,
    amount,
    x,
    y,
    prevX: x,
    prevY: y,
    fromX: x,
    fromY: y,
    toX: x + rng.int(-PICKUP.scatter, PICKUP.scatter),
    toY: y + rng.int(-PICKUP.scatter, PICKUP.scatter),
    ageMs: 0
  };
  world.pickups.push(p);
  return p;
}

export function clearPickups(world: SimWorld): void {
  world.pickups = [];
}

/** Avanza la dispersión, el imán y la recogida un paso. */
export function stepPickups(world: SimWorld, dtMs: number): void {
  const list = world.pickups;
  if (list.length === 0) return;
  let w = 0;
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    p.prevX = p.x;
    p.prevY = p.y;
    if (p.ageMs < PICKUP.scatterMs) {
      p.ageMs += dtMs;
      const t = Math.min(1, p.ageMs / PICKUP.scatterMs);
      const ease = 1 - (1 - t) ** 3;
      p.x = p.fromX + (p.toX - p.fromX) * ease;
      p.y = p.fromY + (p.toY - p.fromY) * ease;
    }
    // El jugador más cercano lo atrae y lo recoge
    let best = null as SimWorld['players'][number] | null;
    let bestD = Infinity;
    for (const pl of world.players) {
      if (pl.downed || pl.away) continue;
      const d = Math.hypot(pl.body.x - p.x, pl.body.y - p.y);
      if (d < bestD) {
        bestD = d;
        best = pl;
      }
    }
    if (best && bestD < PICKUP.magnetRadius && p.ageMs >= PICKUP.scatterMs) {
      const a = Math.atan2(best.body.y - p.y, best.body.x - p.x);
      const step = (PICKUP.magnetSpeed * dtMs) / 1000;
      p.x += Math.cos(a) * step;
      p.y += Math.sin(a) * step;
    }
    if (best && bestD < PICKUP.collectRadius) {
      emit(world.events, { type: 'pickupCollected', id: p.id, playerId: best.id, kind: p.kind, amount: p.amount, x: p.x, y: p.y });
      continue;
    }
    list[w++] = p;
  }
  list.length = w;
}
