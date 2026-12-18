import { BTN, wasPressed, type PlayerCommand } from '../commands';
import { emit } from '../events';
import { moveBody, type Bounds, type Rect, type SimBody, type SimGeometry } from '../physics';
import type { SimWorld } from '../world';
import { addBossPush, bossSlowAt } from '../boss/fields';
import { NODE_CD_MS, nodeDashTarget } from '../boss/kuntur';
import { solidWalls } from '../boss/inca';
import { PLAYER_TIMING, createPlayerState, startDash, tickPlayerTimers, type PlayerId, type PlayerState } from './state';

/**
 * v0.11.2: el JUGADOR en la simulación: cuerpo, estado de combate y su paso a partir de un
 * comando de entrada. El sprite LPC, las capas de espada y escudo y la cámara son la vista.
 */

/** Radio del cuerpo del jugador (el mismo círculo de colisión de siempre). */
export const PLAYER_RADIUS = 13;

export interface SimPlayer {
  id: PlayerId;
  body: SimBody;
  /** Posición al empezar el último paso (la vista interpola). */
  prevX: number;
  prevY: number;
  state: PlayerState;
  /** ¿Se movió en el último paso? (animación de caminar) */
  moving: boolean;
  /** Último `seq` cuyos botones apretados ya se aplicaron. */
  lastSeq: number;
  /**
   * v0.13.2 (cooperativo): cayó con 0 de vida. Mira sin cuerpo (no se mueve, no lo ven los
   * enemigos, no recoge nada) hasta que el grupo pasa a otra sala y ahí revive.
   */
  downed: boolean;
  /**
   * v0.13.5: se cortó su conexión y la partida lo espera (cooperativo). Su héroe queda quieto
   * y fuera del juego (nadie lo ataca) hasta que vuelva o se acabe la espera.
   */
  away: boolean;
}

/** v0.13.5: ¿está fuera del juego? (caído o desconectado: ni lo atacan ni recoge nada). */
export function outOfPlay(p: { downed: boolean; away: boolean }): boolean {
  return p.downed || p.away;
}

/** El jugador en juego más cercano a (x, y), o null si no queda ninguno (v0.14.2: antes en match.ts). */
export function nearestPlayer(players: readonly SimPlayer[], x: number, y: number): SimPlayer | null {
  let best: SimPlayer | null = null;
  let bestD = Infinity;
  for (const p of players) {
    if (outOfPlay(p)) continue;
    const d = (p.body.x - x) * (p.body.x - x) + (p.body.y - y) * (p.body.y - y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

/**
 * Cómo se mueve este paso. Lo decide la clase (habilidades que bloquean o empujan al jugador);
 * en la fase 4 (v0.11.3) lo calculará la simulación.
 */
export type PlayerMovement =
  | { mode: 'libre'; speedFactor: number }
  | { mode: 'bloqueado' }
  | { mode: 'forzado'; vx: number; vy: number }
  /** v0.18.5: en el aire (Salto del guerrero): se mueve sin chocar con rocas, solo con los bordes. */
  | { mode: 'aire'; vx: number; vy: number };

export interface PlayerStepOpts {
  /** Velocidad al caminar (px/s), de las estadísticas del jugador. */
  moveSpeed: number;
  movement: PlayerMovement;
}

export function createPlayer(world: SimWorld, id: PlayerId, x: number, y: number): SimPlayer {
  const p: SimPlayer = {
    id,
    body: { x, y, r: PLAYER_RADIUS, vx: 0, vy: 0 },
    prevX: x,
    prevY: y,
    state: createPlayerState(id),
    moving: false,
    lastSeq: -1,
    downed: false,
    away: false
  };
  world.players.push(p);
  return p;
}

/** Lleva un jugador a otro mundo (nuevo piso) conservando su estado. */
export function adoptPlayer(world: SimWorld, p: SimPlayer): void {
  if (!world.players.includes(p)) world.players.push(p);
}

/** Lo pone en un punto sin interpolar (entrar a una sala, renacer, apartarlo de un pilar). */
export function teleportPlayer(p: SimPlayer, x: number, y: number): void {
  p.body.x = x;
  p.body.y = y;
  p.prevX = x;
  p.prevY = y;
  p.body.vx = 0;
  p.body.vy = 0;
}

export function setPlayerVelocity(p: SimPlayer, vx: number, vy: number): void {
  p.body.vx = vx;
  p.body.vy = vy;
}

const geo: SimGeometry = { bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0 }, solids: [] };
const solidsScratch: Rect[] = [];

/** Avanza un jugador un paso de `dtMs` con su comando. */
export function stepPlayer(world: SimWorld, p: SimPlayer, cmd: PlayerCommand, dtMs: number, opts: PlayerStepOpts): void {
  const s = p.state;
  const body = p.body;
  p.prevX = body.x;
  p.prevY = body.y;

  tickPlayerTimers(s, dtMs);

  // Botones apretados: una sola vez por comando aunque el cuadro tenga varios pasos
  const fresh = cmd.seq !== p.lastSeq;
  p.lastSeq = cmd.seq;
  if (fresh && wasPressed(cmd, BTN.dash) && startDash(s, cmd.moveX, cmd.moveY)) {
    emit(world.events, { type: 'playerDashed', id: p.id, x: body.x, y: body.y });
    // v0.27.5: sobre un Nodo Térmico, el dash salta al nodo más cercano hacia donde apuntas
    const jump = world.boss && !world.boss.defeated ? nodeDashTarget(world.boss, body.x, body.y, body.r, s.dashDirX, s.dashDirY) : null;
    if (jump && world.boss) {
      const to = world.boss.nodes[jump.to];
      world.boss.nodes[jump.from].cdMs = NODE_CD_MS;
      body.x = to.x;
      body.y = to.y;
      p.prevX = to.x;
      p.prevY = to.y;
      s.dashActiveMs = 0;
      emit(world.events, { type: 'playerDashed', id: p.id, x: to.x, y: to.y });
    }
  }

  const move = opts.movement;
  // v0.27.1: la corriente y las olas del jefe empujan al que no está en un dash ni en el aire
  let pushed = false;
  if (move.mode === 'forzado' || move.mode === 'aire') {
    body.vx = move.vx;
    body.vy = move.vy;
  } else if (move.mode === 'bloqueado') {
    body.vx = 0;
    body.vy = 0;
    pushed = true;
  } else if (s.dashActiveMs > 0) {
    s.dashActiveMs -= dtMs;
    body.vx = s.dashDirX * PLAYER_TIMING.dashSpeed;
    body.vy = s.dashDirY * PLAYER_TIMING.dashSpeed;
  } else if (s.attackLungeMs <= 0) {
    // Mientras dura el impulso del golpe, manda la velocidad del golpe
    const len = Math.hypot(cmd.moveX, cmd.moveY);
    pushed = true;
    if (len > 0) {
      const speed = opts.moveSpeed * move.speedFactor * bossSlowAt(world, body.x, body.y, body.r);
      body.vx = (cmd.moveX / len) * speed;
      body.vy = (cmd.moveY / len) * speed;
      s.facingAngle = Math.atan2(body.vy, body.vx);
    } else {
      body.vx = 0;
      body.vy = 0;
    }
  }
  p.moving = body.vx * body.vx + body.vy * body.vy > 1;
  if (pushed) addBossPush(world, body.x, body.y, body.r, body);

  geo.bounds = world.playerBounds;
  const extra = world.room.playerSolids;
  // v0.27.3: los muros del Inca chocan como las rocas de la sala
  const walls = world.boss ? solidWalls(world.boss) : [];
  if (move.mode === 'aire') {
    geo.solids = [];
  } else if (extra.length === 0 && walls.length === 0) {
    geo.solids = world.room.solids;
  } else {
    solidsScratch.length = 0;
    for (const r of world.room.solids) solidsScratch.push(r);
    for (const r of extra) solidsScratch.push(r);
    for (const r of walls) solidsScratch.push(r);
    geo.solids = solidsScratch;
  }
  moveBody(body, dtMs, geo);
}

/** Bordes del mundo para el jugador (puede pasar por las puertas abiertas). */
export function setPlayerBounds(world: SimWorld, bounds: Bounds): void {
  world.playerBounds = { ...bounds };
}
