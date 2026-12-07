import { BALANCE } from '../../data/balanceConfig';
import {
  createWolfBrain,
  interruptWolfCharge,
  packChargeSlotsFree,
  stepWolfBrain,
  type WolfBrain
} from '../../rules/enemyAi';
import { sfx } from '../soundFx';
import { randBetween } from './movement';
import type { ActiveEnemy, EnemyDef } from './types';

const brainOf = (e: ActiveEnemy): WolfBrain => e.brain as WolfBrain;

/** Arreglo reutilizado cada frame con los cerebros de la manada (sin copiar por enemigo). */
const packScratch: WolfBrain[] = [];

/** Lobo: va en manada, acecha rodeando, telegrafía en rojo, embiste y se recupera (gris). */
export const wolfEnemy: EnemyDef = {
  kind: 'wolf',
  textures: ['enemy_wolf', 'enemy_wolf_walk'],
  burstColor: 0xa8a29e,
  bodyRadius: 16,

  createBrain(alive) {
    // Alterna el lado por el que rodea cada lobo de la manada
    let wolves = 0;
    for (const a of alive) if (a.kind === 'wolf') wolves++;
    const side: 1 | -1 = wolves % 2 === 0 ? 1 : -1;
    return createWolfBrain(randBetween(BALANCE.enemies.wolf.cooldownMs), side);
  },

  prepareFrame(alive) {
    packScratch.length = 0;
    for (let i = 0; i < alive.length; i++) {
      if (alive[i].kind === 'wolf') packScratch.push(brainOf(alive[i]));
    }
  },

  update(e, f) {
    const cfg = BALANCE.enemies.wolf;
    const { body } = f;
    const w = brainOf(e);
    const res = stepWolfBrain(w, f.deltaMs, {
      distToPlayer: f.dist,
      packAllowsCharge: packChargeSlotsFree(packScratch) > 0,
      nextCooldownMs: randBetween(cfg.cooldownMs)
    });

    if (res.startedTelegraph) {
      sfx.wolfHowl();
    }
    if (res.startedCharge) {
      e.lungeDirX = Math.cos(f.angleToPlayer);
      e.lungeDirY = Math.sin(f.angleToPlayer);
      e.chargeHitDone = false;
      e.sprite.setFlipX(e.lungeDirX < 0);
    }

    if (w.phase === 'STALK') {
      e.sprite.clearTint();
      e.sprite.setTexture(this.textures[f.animFrame]);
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
      body.setVelocity(vx * cfg.stalkSpeed, vy * cfg.stalkSpeed);
    } else if (w.phase === 'TELEGRAPH') {
      // Se agacha y parpadea en rojo: aviso claro antes de embestir
      body.setVelocity(0, 0);
      e.sprite.setTexture(this.textures[0]);
      e.sprite.setTint(Math.floor(f.now / 70) % 2 === 0 ? 0xef4444 : 0xffffff);
    } else if (w.phase === 'CHARGE') {
      e.sprite.clearTint();
      e.sprite.setTexture(this.textures[f.animFrame]);
      body.setVelocity(e.lungeDirX * cfg.chargeSpeed, e.lungeDirY * cfg.chargeSpeed);
      if (!e.chargeHitDone && f.dist < 38) {
        e.chargeHitDone = true;
        f.onStrikePlayer(cfg.chargeDamage, e.sprite.x, e.sprite.y);
      }
    } else {
      // RECOVER: jadea quieto (gris) — ventana de castigo
      body.setVelocity(0, 0);
      e.sprite.setTexture(this.textures[0]);
      e.sprite.setTint(0x9ca3af);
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
    }
  },

  // El lobo que se estrella contra un muro u obstáculo queda aturdido (ventana de castigo)
  onCollision(e, body, hitWall) {
    const w = brainOf(e);
    if (w.phase === 'CHARGE' && (hitWall || !body.blocked.none)) {
      interruptWolfCharge(w);
      body.setVelocity(0, 0);
      return true;
    }
    return false;
  }
};
