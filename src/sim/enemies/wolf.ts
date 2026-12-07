import { BALANCE } from '../../data/balanceConfig';
import {
  createWolfBrain,
  interruptWolfCharge,
  packChargeSlotsFree,
  stepWolfBrain,
  type WolfBrain
} from '../../rules/enemyAi';
import { randBetween, setVelocity } from './movement';
import type { EnemyBehavior, SimEnemy } from './types';

const brainOf = (e: SimEnemy): WolfBrain => e.brain as WolfBrain;

/** Arreglo reutilizado cada paso con los cerebros de la manada (sin copiar por enemigo). */
const packScratch: WolfBrain[] = [];

const POSE: Record<WolfBrain['phase'], SimEnemy['pose']> = {
  STALK: 'walk',
  TELEGRAPH: 'telegraph',
  CHARGE: 'charge',
  RECOVER: 'recover'
};

/** Lobo: va en manada, acecha rodeando, telegrafía, embiste y se recupera (vulnerable). */
export const wolfBehavior: EnemyBehavior = {
  kind: 'wolf',
  bodyRadius: 16,

  createBrain(alive, rng) {
    // Alterna el lado por el que rodea cada lobo de la manada
    let wolves = 0;
    for (const a of alive) if (a.kind === 'wolf') wolves++;
    const side: 1 | -1 = wolves % 2 === 0 ? 1 : -1;
    return createWolfBrain(randBetween(rng, BALANCE.enemies.wolf.cooldownMs), side);
  },

  prepareStep(alive) {
    packScratch.length = 0;
    for (let i = 0; i < alive.length; i++) {
      if (alive[i].kind === 'wolf') packScratch.push(brainOf(alive[i]));
    }
  },

  update(e, f) {
    const cfg = BALANCE.enemies.wolf;
    const w = brainOf(e);
    const res = stepWolfBrain(w, f.dtMs, {
      distToPlayer: f.dist,
      packAllowsCharge: packChargeSlotsFree(packScratch) > 0,
      nextCooldownMs: randBetween(f.rng, cfg.cooldownMs)
    });

    if (res.startedTelegraph) f.cue(e, 'howl');
    if (res.startedCharge) {
      e.lungeDirX = Math.cos(f.angleToPlayer);
      e.lungeDirY = Math.sin(f.angleToPlayer);
      e.chargeHitDone = false;
      e.facingLeft = e.lungeDirX < 0;
    }
    e.pose = POSE[w.phase];

    if (w.phase === 'STALK') {
      // Acecha: mantiene la distancia y rodea al jugador por su lado
      let vx: number;
      let vy: number;
      if (f.dist > cfg.stalkMaxDist) {
        vx = Math.cos(f.angleToPlayer);
        vy = Math.sin(f.angleToPlayer);
      } else if (f.dist < cfg.stalkMinDist) {
        vx = -Math.cos(f.angleToPlayer);
        vy = -Math.sin(f.angleToPlayer);
      } else {
        const perp = f.angleToPlayer + (Math.PI / 2) * w.circleSide;
        vx = Math.cos(perp);
        vy = Math.sin(perp);
      }
      setVelocity(e, vx * cfg.stalkSpeed, vy * cfg.stalkSpeed);
    } else if (w.phase === 'CHARGE') {
      setVelocity(e, e.lungeDirX * cfg.chargeSpeed, e.lungeDirY * cfg.chargeSpeed);
      if (!e.chargeHitDone && f.dist < 38) {
        e.chargeHitDone = true;
        f.strike(e, cfg.chargeDamage);
      }
    } else {
      // TELEGRAPH (se agacha) y RECOVER (jadea, ventana de castigo): quieto
      setVelocity(e, 0, 0);
    }
  },

  // El lobo embistiendo no se frena con un golpe normal (hay que esquivar o bloquear)
  ignoresKnockback: (e) => brainOf(e).phase === 'CHARGE',
  locksFacing: (e) => brainOf(e).phase === 'CHARGE',

  onStunned(e) {
    const w = brainOf(e);
    if (w.phase === 'CHARGE' || w.phase === 'TELEGRAPH') {
      w.phase = 'RECOVER';
      w.timerMs = BALANCE.enemies.wolf.recoverMs;
      e.pose = 'recover';
    }
  },

  // El lobo que se estrella contra un muro u obstáculo queda aturdido (ventana de castigo)
  onCollision(e, blocked) {
    const w = brainOf(e);
    if (w.phase === 'CHARGE' && blocked) {
      interruptWolfCharge(w);
      e.pose = POSE[w.phase];
      setVelocity(e, 0, 0);
      return true;
    }
    return false;
  }
};
