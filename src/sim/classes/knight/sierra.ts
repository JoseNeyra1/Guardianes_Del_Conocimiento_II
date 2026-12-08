import { SIERRA_PULL, SIERRA_TIER3 } from '../../../data/skillCatalog';
import { damageEnemy, pullEnemyTowards, setEnemyVelocity } from '../../enemySim';
import { clamp, dist, emitFx } from '../types';
import { SAW_OUT_SPEED, SAW_RETURN_SPEED, SAW_SPIN_RADIUS, SAW_TICK_MS, type SimSaw } from './common';
import type { KnightSim } from './index';

/**
 * Caballero · R SIERRA REMOTA: lanza la espada, gira atrayendo enemigos y vuelve.
 */

export function castSierra(k: KnightSim, damage: number, range: number, durationMs: number, tier3: boolean): void {
  const p = k.ctx.player.body;
  const a = k.ctx.aim();
  k.saw = {
    x: p.x,
    y: p.y,
    state: 'OUT',
    dirX: Math.cos(a),
    dirY: Math.sin(a),
    traveled: 0,
    range,
    spinMs: durationMs,
    tickMs: 0,
    damage,
    tier3
  };
}

export function sawTick(k: KnightSim, s: SimSaw, radius: number): void {
  const { world } = k.ctx;
  for (const e of world.enemies) {
    if (dist(s.x, s.y, e.body.x, e.body.y) <= radius) {
      emitFx(k.ctx, { k: 'sparks', x: e.body.x, y: e.body.y, color: 0x5eead4, n: 3 });
      damageEnemy(world, e, s.damage, s.x, s.y, 0);
    }
  }
  const boss = k.ctx.boss();
  if (boss && boss.overlaps(s.x, s.y, radius - 20)) boss.damage(s.damage);
}

/** Aspiradora de la Sierra: atrae a los enemigos cercanos hacia (x, y). */
export function sawPull(k: KnightSim, x: number, y: number): void {
  for (const e of k.ctx.world.enemies) {
    if (e.dead) continue;
    const d = dist(x, y, e.body.x, e.body.y);
    if (d > SIERRA_PULL.radius) continue;
    if (d <= SIERRA_PULL.minDist) {
      setEnemyVelocity(e, 0, 0);
      continue;
    }
    pullEnemyTowards(e, x, y, SIERRA_PULL.speed);
  }
}

export function stepSierra(k: KnightSim, dt: number): void {
  const s = k.saw;
  if (!s) return;
  const p = k.ctx.player.body;
  const b = k.ctx.world.room.bounds;
  const minX = b.minX + 16;
  const maxX = b.maxX - 16;
  const minY = b.minY + 16;
  const maxY = b.maxY - 16;

  if (s.state === 'OUT') {
    const step = (SAW_OUT_SPEED * dt) / 1000;
    s.x += s.dirX * step;
    s.y += s.dirY * step;
    s.traveled += step;
    const hitEnemy = k.ctx.world.enemies.some((e) => dist(s.x, s.y, e.body.x, e.body.y) <= 34);
    const hitBoss = k.ctx.boss()?.overlaps(s.x, s.y, 10) ?? false;
    const hitWall = s.x <= minX || s.x >= maxX || s.y <= minY || s.y >= maxY;
    if (hitEnemy || hitBoss || hitWall || s.traveled >= s.range) {
      s.x = clamp(s.x, minX, maxX);
      s.y = clamp(s.y, minY, maxY);
      s.state = 'SPIN';
      s.tickMs = 0;
    }
  } else if (s.state === 'SPIN') {
    s.spinMs -= dt;
    s.tickMs -= dt;
    // v0.10.0: aspiradora. Atrae a los enemigos cercanos hacia el giro
    sawPull(k, s.x, s.y);
    if (s.tickMs <= 0) {
      s.tickMs = SAW_TICK_MS;
      sawTick(k, s, SAW_SPIN_RADIUS);
    }
    if (s.spinMs <= 0) s.state = 'RETURN';
  } else {
    const a = Math.atan2(p.y - s.y, p.x - s.x);
    // Tier III: vuelve lenta buscándote, sigue atrayendo y golpea en el camino
    const step = ((s.tier3 ? SIERRA_TIER3.returnSpeed : SAW_RETURN_SPEED) * dt) / 1000;
    s.x += Math.cos(a) * step;
    s.y += Math.sin(a) * step;
    if (s.tier3) {
      sawPull(k, s.x, s.y);
      s.tickMs -= dt;
      if (s.tickMs <= 0) {
        s.tickMs = SIERRA_TIER3.returnTickMs;
        sawTick(k, s, SIERRA_TIER3.returnRadius);
      }
    }
    if (dist(s.x, s.y, p.x, p.y) <= 28) {
      k.saw = null;
      emitFx(k.ctx, { k: 'sfx', name: 'puzzleStepOk' });
    }
  }
}
