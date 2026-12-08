import { STATUS_TAG, StatusSet } from '../../rules/status';
import { decayStoredDamage } from './storedDamage';

/** Id de un jugador (en el cooperativo, uno por conexión). */
export type PlayerId = string;

/**
 * v0.8.6: estado de combate de UN jugador (antes eran campos sueltos de PlayScene).
 * v0.11.2: vive en la simulación (src/sim/player/).
 * No usa Phaser: en el cooperativo habrá uno por jugador y en la v0.9 lo moverá el servidor.
 */
export interface PlayerState {
  id: PlayerId;
  /** Hacia dónde mira (radianes): se usa si no hay cursor y para el dash sin dirección. */
  facingAngle: number;
  /** Golpe del combo de 3 (0 = el siguiente es el remate). */
  comboIndex: number;
  /** Tiempo que queda para que el combo vuelva a empezar. */
  comboResetMs: number;
  attackCooldownMs: number;
  /** Mientras dura, el impulso del golpe manda sobre el movimiento. */
  attackLungeMs: number;
  dashActiveMs: number;
  dashCooldownMs: number;
  dashDirX: number;
  dashDirY: number;
  /**
   * v0.8.9: estados del jugador (antes `invulnMs`). Invulnerable tras recibir daño o un
   * bloqueo perfecto = estado con la etiqueta `inmune.dano` (parpadea).
   */
  status: StatusSet;
  shieldHeld: boolean;
  /** Momento (ms de la escena) en que se levantó el escudo: define el bloqueo perfecto. */
  shieldRaisedAt: number;
  /** v0.18.4: daño acumulado de enemigos y jefes (`storedDamage.ts`), y el tiempo sin recibir golpes. */
  storedDamage: number;
  storedIdleMs: number;
}

export function createPlayerState(id: PlayerId): PlayerState {
  return {
    id,
    facingAngle: 0,
    comboIndex: 0,
    comboResetMs: 0,
    attackCooldownMs: 0,
    attackLungeMs: 0,
    dashActiveMs: 0,
    dashCooldownMs: 0,
    dashDirX: 1,
    dashDirY: 0,
    status: new StatusSet(),
    shieldHeld: false,
    shieldRaisedAt: 0,
    storedDamage: 0,
    storedIdleMs: 0
  };
}

/** Duraciones del combo y del dash (los mismos números de siempre). */
export const PLAYER_TIMING = {
  comboResetMs: 950,
  /** Espera tras el golpe final (remate) y tras los otros dos. */
  finisherCooldownMs: 310,
  hitCooldownMs: 215,
  lungeMs: 90,
  dashMs: 155,
  dashCooldownMs: 520,
  dashSpeed: 590,
  /** Invulnerabilidad tras recibir daño y tras un bloqueo perfecto. */
  hurtInvulnMs: 680,
  perfectBlockInvulnMs: 250
} as const;

/**
 * Avanza los temporizadores del jugador. `dashActiveMs` no se toca aquí: lo consume el
 * movimiento, que solo corre cuando ninguna habilidad bloquea al jugador.
 * Devuelve si la invulnerabilidad acaba de terminar (para quitar el parpadeo).
 */
export function tickPlayerTimers(p: PlayerState, delta: number): { invulnEnded: boolean } {
  if (p.attackCooldownMs > 0) p.attackCooldownMs -= delta;
  if (p.attackLungeMs > 0) p.attackLungeMs -= delta;
  if (p.dashCooldownMs > 0) p.dashCooldownMs -= delta;
  if (p.comboResetMs > 0) {
    p.comboResetMs -= delta;
    if (p.comboResetMs <= 0) p.comboIndex = 0;
  }
  if (p.storedDamage > 0) decayStoredDamage(p, delta);
  let invulnEnded = false;
  if (p.status.size > 0) {
    const wasImmune = p.status.has(STATUS_TAG.immune);
    p.status.tick(delta);
    invulnEnded = wasImmune && !p.status.has(STATUS_TAG.immune);
  }
  return { invulnEnded };
}

/** v0.18.0: golpes del combo y esperas (la espada usa el de 3; el champi, el suyo de 2). */
export interface ComboTiming {
  hits: number;
  hitCooldownMs: number;
  finisherCooldownMs: number;
}

const SWORD_COMBO: ComboTiming = { hits: 3, hitCooldownMs: PLAYER_TIMING.hitCooldownMs, finisherCooldownMs: PLAYER_TIMING.finisherCooldownMs };

/**
 * Empieza un golpe del combo si se puede. Devuelve si es el remate (último golpe), o null si
 * todavía hay espera.
 */
export function startComboSwing(p: PlayerState, angle: number, combo: ComboTiming = SWORD_COMBO): { isFinisher: boolean } | null {
  if (p.attackCooldownMs > 0) return null;
  p.facingAngle = angle;
  p.comboIndex = (p.comboIndex + 1) % combo.hits;
  p.comboResetMs = PLAYER_TIMING.comboResetMs;
  const isFinisher = p.comboIndex === 0;
  p.attackCooldownMs = isFinisher ? combo.finisherCooldownMs : combo.hitCooldownMs;
  p.attackLungeMs = PLAYER_TIMING.lungeMs;
  return { isFinisher };
}

/** Empieza un dash hacia donde se mueve (o hacia donde mira). false si está en espera. */
export function startDash(p: PlayerState, moveX: number, moveY: number): boolean {
  if (p.dashCooldownMs > 0 || p.dashActiveMs > 0) return false;
  if (moveX !== 0 || moveY !== 0) {
    const len = Math.hypot(moveX, moveY);
    p.dashDirX = moveX / len;
    p.dashDirY = moveY / len;
  } else {
    p.dashDirX = Math.cos(p.facingAngle);
    p.dashDirY = Math.sin(p.facingAngle);
  }
  p.dashActiveMs = PLAYER_TIMING.dashMs;
  p.dashCooldownMs = PLAYER_TIMING.dashCooldownMs;
  return true;
}

/** ¿El jugador ignora el daño ahora (tras un golpe o en pleno dash)? */
export function isPlayerIntangible(p: PlayerState): boolean {
  return p.status.has(STATUS_TAG.immune) || p.dashActiveMs > 0;
}
