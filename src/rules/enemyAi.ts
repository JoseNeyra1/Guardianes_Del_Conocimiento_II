import { BALANCE } from '../data/balanceConfig';

/**
 * MÁQUINAS DE ESTADO PURAS de los enemigos de sala v0.6 (sin Phaser).
 * El motor (EnemySystem) traduce el estado a velocidad, animación y proyectiles.
 */

// ============================ LOBO (caza en manada) ============================
export type WolfPhase = 'STALK' | 'TELEGRAPH' | 'CHARGE' | 'RECOVER';

export interface WolfBrain {
  phase: WolfPhase;
  timerMs: number;
  cooldownMs: number;
  /** Lado de rodeo (+1 / -1) para que la manada se abra alrededor del jugador. */
  circleSide: 1 | -1;
}

export function createWolfBrain(initialCooldownMs: number, circleSide: 1 | -1): WolfBrain {
  return { phase: 'STALK', timerMs: 0, cooldownMs: initialCooldownMs, circleSide };
}

export interface WolfStepContext {
  distToPlayer: number;
  /** El coordinador de manada permite que ESTE lobo empiece a embestir ahora. */
  packAllowsCharge: boolean;
  /** Cooldown aleatorio a usar cuando termine la recuperación. */
  nextCooldownMs: number;
}

export interface WolfStepResult {
  startedTelegraph: boolean;
  startedCharge: boolean;
  endedCharge: boolean;
}

/** ¿Está ocupando un "cupo" de embestida en la manada? */
export function wolfIsCharging(b: WolfBrain): boolean {
  return b.phase === 'TELEGRAPH' || b.phase === 'CHARGE';
}

/** Cuántos lobos pueden empezar a embestir según la manada actual (solo 1 a la vez por defecto). */
export function packChargeSlotsFree(pack: WolfBrain[], maxConcurrent: number = BALANCE.enemies.wolf.maxConcurrentCharges): number {
  const busy = pack.filter(wolfIsCharging).length;
  return Math.max(0, maxConcurrent - busy);
}

export function stepWolfBrain(b: WolfBrain, deltaMs: number, ctx: WolfStepContext): WolfStepResult {
  const cfg = BALANCE.enemies.wolf;
  const res: WolfStepResult = { startedTelegraph: false, startedCharge: false, endedCharge: false };

  if (b.phase === 'STALK') {
    b.cooldownMs -= deltaMs;
    const inRange = ctx.distToPlayer <= cfg.stalkMaxDist + 60;
    if (b.cooldownMs <= 0 && inRange && ctx.packAllowsCharge) {
      b.phase = 'TELEGRAPH';
      b.timerMs = cfg.telegraphMs;
      res.startedTelegraph = true;
    }
  } else if (b.phase === 'TELEGRAPH') {
    b.timerMs -= deltaMs;
    if (b.timerMs <= 0) {
      b.phase = 'CHARGE';
      b.timerMs = cfg.chargeMs;
      res.startedCharge = true;
    }
  } else if (b.phase === 'CHARGE') {
    b.timerMs -= deltaMs;
    if (b.timerMs <= 0) {
      b.phase = 'RECOVER';
      b.timerMs = cfg.recoverMs;
      res.endedCharge = true;
    }
  } else if (b.phase === 'RECOVER') {
    b.timerMs -= deltaMs;
    if (b.timerMs <= 0) {
      b.phase = 'STALK';
      b.cooldownMs = ctx.nextCooldownMs;
      b.circleSide = b.circleSide === 1 ? -1 : 1;
    }
  }
  return res;
}

/** Interrumpe una embestida (choque con muro u obstáculo): pasa a recuperación (ventana de castigo). */
export function interruptWolfCharge(b: WolfBrain): void {
  if (b.phase === 'CHARGE') {
    b.phase = 'RECOVER';
    b.timerMs = BALANCE.enemies.wolf.recoverMs;
  }
}

// ============================ CUERVO (3 proyectiles y descanso) ============================
export type CrowPhase = 'KEEP_AWAY' | 'AIM' | 'REST';

export interface CrowBrain {
  phase: CrowPhase;
  timerMs: number;
  cooldownMs: number;
}

export function createCrowBrain(initialCooldownMs: number): CrowBrain {
  return { phase: 'KEEP_AWAY', timerMs: 0, cooldownMs: initialCooldownMs };
}

export interface CrowStepResult {
  fireVolley: boolean;
  startedRest: boolean;
  endedRest: boolean;
}

export function stepCrowBrain(
  b: CrowBrain,
  deltaMs: number,
  ctx: { distToPlayer: number; nextCooldownMs: number }
): CrowStepResult {
  const cfg = BALANCE.enemies.crow;
  const res: CrowStepResult = { fireVolley: false, startedRest: false, endedRest: false };

  if (b.phase === 'KEEP_AWAY') {
    b.cooldownMs -= deltaMs;
    if (b.cooldownMs <= 0 && ctx.distToPlayer < 560) {
      b.phase = 'AIM';
      b.timerMs = cfg.aimMs;
    }
  } else if (b.phase === 'AIM') {
    b.timerMs -= deltaMs;
    if (b.timerMs <= 0) {
      // Dispara los 3 proyectiles y queda en el suelo descansando (vulnerable)
      res.fireVolley = true;
      b.phase = 'REST';
      b.timerMs = cfg.restMs;
      res.startedRest = true;
    }
  } else if (b.phase === 'REST') {
    b.timerMs -= deltaMs;
    if (b.timerMs <= 0) {
      b.phase = 'KEEP_AWAY';
      b.cooldownMs = ctx.nextCooldownMs;
      res.endedRest = true;
    }
  }
  return res;
}

/** Ángulos de la ráfaga del cuervo: 3 proyectiles en abanico centrados en el jugador. */
export function crowVolleyAngles(angleToPlayer: number): number[] {
  const cfg = BALANCE.enemies.crow;
  const n = cfg.volleyShots;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    out.push(angleToPlayer + (i - (n - 1) / 2) * cfg.volleySpreadRad);
  }
  return out;
}

/** Multiplicador de daño que recibe el cuervo (castigo mientras descansa). */
export function crowDamageTakenMultiplier(b: CrowBrain): number {
  return b.phase === 'REST' ? BALANCE.enemies.crow.restDamageMult : 1;
}
