import { SeededRng } from '../rules/prng';
import type { SimEnemy, SimEnemyBullet } from './enemies/types';
import type { SimEvent } from './events';
import type { SimPickup } from './pickups';
import type { SimPlayer } from './player/playerSim';
import type { Bounds, Rect, SimGeometry } from './physics';
import type { BushRuntimeState } from '../rules/dungeonGenerator';
import { emptyTerrain, type SimTerrain } from './room/terrain';
import type { SimBoss } from './boss/types';
import type { SimBomb } from './bombs';

/**
 * v0.11.0: MUNDO DE LA SIMULACIÓN. Todo el estado de UNA partida vive aquí (nada global):
 * en el cooperativo, el servidor tendrá un `SimWorld` por partida.
 * Las fases siguientes le agregan enemigos, jugadores, balas y la sala.
 */

/** Paso fijo en el navegador (modo de un jugador). */
export const SIM_STEP_MS_CLIENT = 1000 / 60;
/** Paso fijo del servidor (0.12): 20 ticks por segundo. */
export const SIM_STEP_MS_SERVER = 1000 / 20;

/** Flujos de azar separados: lo que pase en combate no cambia el botín ni viceversa. */
export interface SimRngStreams {
  combat: SeededRng;
  drops: SeededRng;
}

export interface SimWorld {
  seed: string;
  /** Pasos simulados desde que se creó el mundo. */
  tick: number;
  /** Tiempo de la simulación en ms (reemplaza a `scene.time.now` y `Date.now`). */
  timeMs: number;
  stepMs: number;
  /** Geometría de la sala activa (antes `ROOM_BOUNDS`, global). */
  room: SimRoom;
  /** v0.11.2: hasta dónde puede ir el jugador (el mundo entero: pasa por las puertas abiertas). */
  playerBounds: Bounds;
  /** v0.11.2: jugadores de la partida (hoy uno; 2–4 en el cooperativo). */
  players: SimPlayer[];
  pickups: SimPickup[];
  rng: SimRngStreams;
  /** Próximo id numérico de entidad (los ids viajan por la red en la 0.12). */
  nextId: number;
  /** v0.11.1: enemigos vivos de la sala activa. */
  enemies: SimEnemy[];
  enemyBullets: SimEnemyBullet[];
  /** v0.11.1: eventos de juego pendientes; el cliente los consume y vacía. */
  events: SimEvent[];
  /** v0.11.4: terreno de la sala activa (muros, rocas, pinchos y puertas). */
  terrain: SimTerrain;
  /** v0.11.4: arbustos de la sala activa (los mismos objetos que `room.bushes`). */
  bushes: BushRuntimeState[];
  /** v0.11.5: el jefe de la sala activa (null fuera de la sala del jefe). */
  boss: SimBoss | null;
  /** v0.12.1: bombas en el suelo con su mecha. */
  bombs: SimBomb[];
}

/**
 * Sala activa: la caja (`bounds`), los sólidos que frenan a todos (muros, rocas, puertas
 * cerradas) y los que solo frenan al jugador (pilares y pedestales de los acertijos).
 */
export interface SimRoom extends SimGeometry {
  playerSolids: Rect[];
}

export interface CreateWorldOpts {
  seed: string;
  stepMs?: number;
  bounds?: Bounds;
  solids?: Rect[];
}

export function createWorld(opts: CreateWorldOpts): SimWorld {
  return {
    seed: opts.seed,
    tick: 0,
    timeMs: 0,
    stepMs: opts.stepMs ?? SIM_STEP_MS_CLIENT,
    room: {
      bounds: opts.bounds ?? { minX: 0, minY: 0, maxX: 0, maxY: 0 },
      solids: opts.solids ?? [],
      playerSolids: []
    },
    playerBounds: opts.bounds ?? { minX: 0, minY: 0, maxX: 0, maxY: 0 },
    players: [],
    pickups: [],
    rng: {
      combat: new SeededRng(`${opts.seed}:combate`),
      drops: new SeededRng(`${opts.seed}:botin`)
    },
    nextId: 1,
    enemies: [],
    enemyBullets: [],
    events: [],
    terrain: emptyTerrain(),
    bushes: [],
    boss: null,
    bombs: []
  };
}

/** Cambia la sala activa (al entrar a otra sala). */
export function setRoomGeometry(world: SimWorld, bounds: Bounds, solids: Rect[]): void {
  world.room = { bounds: { ...bounds }, solids, playerSolids: world.room.playerSolids };
}

/** Bordes a partir de la caja de la sala (x, y de la esquina, ancho y alto). */
export function boundsFromBox(x: number, y: number, w: number, h: number): Bounds {
  return { minX: x, minY: y, maxX: x + w, maxY: y + h };
}

export function allocId(world: SimWorld): number {
  return world.nextId++;
}

/** Avanza el reloj un paso fijo. */
export function advanceTime(world: SimWorld): void {
  world.tick += 1;
  world.timeMs = world.tick * world.stepMs;
}
