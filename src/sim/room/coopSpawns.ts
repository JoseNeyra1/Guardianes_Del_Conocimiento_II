import { BALANCE } from '../../data/balanceConfig';
import type { EnemyKind, InitialEnemySpawn } from '../../data/roomTemplates';
import { SeededRng } from '../../rules/prng';
import { circleRectContact } from '../physics';
import type { SimWorld } from '../world';
import { GRID_COLS, GRID_ROWS, tileToWorld } from './layout';

/**
 * v0.13.4: ESCALADO del cooperativo. Con más jugadores aparecen más enemigos (no tienen más
 * vida): una parte de los de la plantilla según `BALANCE.coop.extraEnemies`, en baldosas
 * libres de la sala (sin rocas ni pinchos, lejos de las puertas y de los demás enemigos).
 * La elección sale de una semilla propia de la sala: la misma en el servidor y en los tests.
 */

export interface ExtraSpawn {
  x: number;
  y: number;
  kind: EnemyKind;
}

/** Cuántos enemigos extra tiene una sala con `base` enemigos y `players` jugadores. */
export function extraEnemyCount(base: number, players: number): number {
  const table = BALANCE.coop.extraEnemies;
  const n = Math.max(1, Math.min(4, Math.round(players)));
  const ratio = table[n] ?? 0;
  return ratio > 0 && base > 0 ? Math.max(1, Math.round(base * ratio)) : 0;
}

/** Dónde aparecen los extra de una sala (ya con su terreno puesto en el mundo). */
export function coopExtraSpawns(world: SimWorld, roomId: string, initial: readonly InitialEnemySpawn[], players: number): ExtraSpawn[] {
  const count = extraEnemyCount(initial.length, players);
  if (count === 0) return [];
  const { doorClearance, enemyClearance } = BALANCE.coop;
  const taken = initial.map((sp) => tileToWorld(sp.col, sp.row));
  const free: { x: number; y: number }[] = [];
  for (let row = 1; row < GRID_ROWS - 1; row++) {
    for (let col = 1; col < GRID_COLS - 1; col++) {
      const at = tileToWorld(col, row);
      const probe = { x: at.x, y: at.y, r: 28 };
      if (world.terrain.rocks.some((r) => circleRectContact(probe, r))) continue;
      if (world.terrain.spikes.some((r) => circleRectContact(probe, r))) continue;
      if (world.terrain.doors.some((d) => Math.hypot(d.x - at.x, d.y - at.y) < doorClearance)) continue;
      free.push(at);
    }
  }
  const rng = new SeededRng(`${world.seed}:refuerzos:${roomId}`);
  const out: ExtraSpawn[] = [];
  while (out.length < count && free.length > 0) {
    const at = free.splice(rng.int(0, free.length - 1), 1)[0];
    if (taken.some((t) => Math.hypot(t.x - at.x, t.y - at.y) < enemyClearance)) continue;
    taken.push(at);
    out.push({ x: at.x, y: at.y, kind: initial[out.length % initial.length].kind });
  }
  return out;
}
