import { JUICIO_EXECUTE_MISSING_HP_RATIO, JUICIO_TIER3_MANA_REFUND } from '../../../data/skillCatalog';
import { addMana } from '../../../rules/mana';
import { damageEnemy, pullEnemyTowards } from '../../enemySim';
import type { SimEnemy } from '../../enemies/types';
import { dist, emitFx } from '../types';
import { stopPlayer } from './shared';
import { JUICIO_PULL_SPEED, JUICIO_TICK_MS } from './common';
import type { KnightSim } from './index';

/**
 * Caballero · X JUICIO DE SOBRECARGA: con el maná lleno, área que atrae y golpea; inmune
 * mientras dura y detonación final con bonus de ejecución.
 */

export function castJuicio(k: KnightSim, damage: number, range: number, durationMs: number, tier3: boolean): void {
  const p = k.ctx.player.body;
  // Si la Sierra está en el campo, la definitiva detona allí
  k.juicioX = k.saw ? k.saw.x : p.x;
  k.juicioY = k.saw ? k.saw.y : p.y;
  k.juicioMs = durationMs;
  k.juicioTickMs = 0;
  k.juicioDamage = damage;
  k.juicioRange = range;
  k.juicioTier3 = tier3;
  k.juicioKilled = false;
  stopPlayer(k);
  emitFx(k.ctx, { k: 'flash', ms: 160, r: 250, g: 204, b: 21 });
  emitFx(k.ctx, { k: 'toast', msg: '⚡ ¡JUICIO DE SOBRECARGA! Eres inmune mientras dura.' });
}

export function juicioHit(k: KnightSim, e: SimEnemy, dmg: number): void {
  if (damageEnemy(k.ctx.world, e, dmg, k.juicioX, k.juicioY, 0)) k.juicioKilled = true;
}

export function stepJuicio(k: KnightSim, dt: number): void {
  if (k.juicioMs <= 0) return;
  const { world } = k.ctx;
  const boss = k.ctx.boss();
  k.juicioMs -= dt;
  k.juicioTickMs -= dt;
  const cx = k.juicioX;
  const cy = k.juicioY;
  const pull = k.juicioRange * 1.7;

  for (const e of world.enemies) {
    const d = dist(cx, cy, e.body.x, e.body.y);
    if (d <= pull && d > 26) pullEnemyTowards(e, cx, cy, JUICIO_PULL_SPEED);
  }

  if (k.juicioTickMs <= 0 && k.juicioMs > 0) {
    k.juicioTickMs = JUICIO_TICK_MS;
    emitFx(k.ctx, { k: 'sfx', name: 'swordSlash' });
    for (const e of world.enemies) {
      if (dist(cx, cy, e.body.x, e.body.y) <= k.juicioRange) {
        emitFx(k.ctx, { k: 'sparks', x: e.body.x, y: e.body.y, color: 0xfde047, n: 3 });
        juicioHit(k, e, k.juicioDamage);
      }
    }
    if (boss && boss.overlaps(cx, cy, k.juicioRange - 30)) boss.damage(k.juicioDamage);
    emitFx(k.ctx, { k: 'juicioSlash', x: cx, y: cy, radius: k.juicioRange });
  }

  if (k.juicioMs <= 0) {
    // Detonación final con bonus de ejecución sobre la vida faltante
    emitFx(k.ctx, { k: 'sfx', name: 'explosion' });
    emitFx(k.ctx, { k: 'shake', ms: 260, intensity: 0.016 });
    emitFx(k.ctx, { k: 'ring', x: cx, y: cy, radius: k.juicioRange * 0.4, color: 0xfde047, alpha: 0.7, scale: 2.8, ms: 320 });
    for (const e of world.enemies) {
      if (dist(cx, cy, e.body.x, e.body.y) <= k.juicioRange + 20) {
        const missing = e.maxHp - e.hp;
        juicioHit(k, e, Math.round(k.juicioDamage * 2.5 + missing * JUICIO_EXECUTE_MISSING_HP_RATIO));
      }
    }
    if (boss && boss.overlaps(cx, cy, k.juicioRange)) boss.damage(Math.round(k.juicioDamage * 2.5));
    if (k.juicioTier3 && k.juicioKilled) {
      addMana(k.ctx.run(), JUICIO_TIER3_MANA_REFUND);
      emitFx(k.ctx, { k: 'toast', msg: `⚡ Juicio Tier III: +${JUICIO_TIER3_MANA_REFUND} de maná devuelto.` });
    }
  }
}
