import { SKILL_BY_ID, type SkillId } from '../../../data/skillCatalog';
import { isReloading } from '../../../rules/gunslinger';
import { maxManaOf } from '../../../rules/mana';
import { computeSkillStats } from '../../../rules/skills';
import { stunEnemy } from '../../enemySim';
import type { SimEnemy } from '../../enemies/types';
import { pointInRects } from '../../physics';
import { emitFx, type ClassFx } from '../types';
import { spawnBullet } from './revolver';
import { explode } from './fullShot';
import { deadEyeShot } from './deadEye';
import { GS, type BulletTarget, type DistributiveOmit, type PendingAction } from './common';
import type { GunslingerSim } from './index';

/**
 * Pistolero: utilidades que comparten el revólver y las habilidades (avisos, costos, acciones
 * pendientes con su hora en `world.timeMs`, a quién apunta una bala).
 */

export function fx(k: GunslingerSim, fx: ClassFx): void {
  emitFx(k.ctx, fx);
}

export function bossAlive(k: GunslingerSim): boolean {
  return k.ctx.boss()?.alive() ?? false;
}

export function failMana(k: GunslingerSim, id: SkillId): void {
  fx(k, { k: 'sfx', name: 'noMana' });
  fx(k, { k: 'toast', msg: `💧 Maná insuficiente para ${SKILL_BY_ID[id].name}.` });
}

/** Desbloqueada y sin enfriamiento; si no, avisa (como el caballero). */
export function preCheck(k: GunslingerSim, id: SkillId): boolean {
  if (!k.ctx.run().skillsUnlocked.includes(id)) {
    fx(k, { k: 'toast', msg: `🔒 ${SKILL_BY_ID[id].name} aún no está desbloqueada (niveles 3 · 5 · 8 · 10).` });
    return false;
  }
  return (k.cooldowns.get(id) ?? 0) <= 0;
}

/** ¿Hay balas para disparar ya? Si recarga, lo dice. */
export function needAmmo(k: GunslingerSim, bullets: number): boolean {
  // v0.24.0: con balas ya cargadas se puede disparar aunque recargue (el disparo corta la recarga)
  if (k.gun.ammo < bullets && isReloading(k.gun) && k.gun.ammo === 0) {
    fx(k, { k: 'toast', msg: '🔄 Recargando el revólver…' });
    return false;
  }
  if (k.gun.ammo < bullets) {
    fx(k, { k: 'toast', msg: `🔫 Hacen falta ${bullets} balas.` });
    return false;
  }
  return true;
}

/** Costo por bala/tiro proporcional al maná máximo (con la rebaja del Tier II si la hay). */
export function scaledCost(k: GunslingerSim, id: SkillId, fraction: number): number {
  const def = SKILL_BY_ID[id];
  const st = computeSkillStats(k.ctx.run(), id);
  return maxManaOf(k.ctx.run()) * fraction * (st.manaCost / Math.max(1, def.base.manaCost));
}

export function castDone(k: GunslingerSim, id: SkillId, charge?: number): void {
  const st = computeSkillStats(k.ctx.run(), id);
  k.cooldowns.set(id, SKILL_BY_ID[id].cooldownMs);
  fx(k, { k: 'skillCast', id, tier: st.tier, level: k.ctx.run().level, charge });
}

export function muzzle(k: GunslingerSim, angle: number): { x: number; y: number } {
  const p = k.ctx.player.body;
  return { x: p.x + Math.cos(angle) * 24, y: p.y + 2 + Math.sin(angle) * 20 };
}

export function later(k: GunslingerSim, ms: number, action: DistributiveOmit<PendingAction, 'at'>): void {
  k.pending.push({ ...action, at: k.ctx.world.timeMs + ms } as PendingAction);
}

export function isBlocked(k: GunslingerSim, x: number, y: number): boolean {
  return pointInRects(x, y, k.ctx.world.room.solids);
}

export function enemyById(k: GunslingerSim, id: number): SimEnemy | null {
  const e = k.ctx.world.enemies.find((x) => x.id === id);
  return e && !e.dead ? e : null;
}

export function targetPos(k: GunslingerSim, t: BulletTarget): { x: number; y: number } | null {
  if (t === 'boss') return bossAlive(k) ? (k.ctx.boss()?.position() ?? null) : null;
  if (t === null) return null;
  if (typeof t === 'object') {
    const c = k.coins.find((x) => x.id === t.coin);
    return c ? { x: c.x, y: c.y } : null;
  }
  const e = enemyById(k, t);
  return e ? { x: e.body.x, y: e.body.y } : null;
}

export function runPending(k: GunslingerSim): void {
  if (k.pending.length === 0) return;
  const now = k.ctx.world.timeMs;
  if (!k.pending.some((p) => p.at <= now)) return;
  const due = k.pending.filter((p) => p.at <= now);
  k.pending = k.pending.filter((p) => p.at > now);
  for (const act of due) {
    if (act.a === 'stun') {
      const e = enemyById(k, act.enemyId);
      if (e) stunEnemy(e, act.ms);
    } else if (act.a === 'blast') {
      explode(k, act.x, act.y, act.damage, true);
    } else if (act.a === 'stuck') {
      // v0.24.1: sigue al enemigo en que se incrustó
      const e = act.enemyId !== null ? enemyById(k, act.enemyId) : null;
      const x = e ? e.body.x : act.x;
      const y = e ? e.body.y : act.y;
      explode(k, x, y, act.damage, act.hitBoss);
      if (act.level >= 2) later(k, GS.fullShot.secondBlastDelayMs, { a: 'blast', x, y, damage: act.damage });
    } else if (act.a === 'fan') {
      const p = k.ctx.player.body;
      fx(k, { k: 'sfx', name: 'gunShot' });
      fx(k, { k: 'muzzle', x: act.mx, y: act.my, color: 0xfde68a });
      const t3 = act.t3 === true;
      spawnBullet(k, p.x, p.y, act.angle, 'fan', act.damage, act.range, {
        bounces: GS.fanning.maxBounces + (t3 ? GS.fanning.tier3ExtraBounces : 0),
        seek: t3
      });
    } else {
      deadEyeShot(k, act.enemyId, act.damage, act.shown);
    }
  }
}
