import { EMBISTE_TIER3 } from '../../../data/skillCatalog';
import { embisteDurationMs } from '../../../rules/skills';
import { damageEnemy } from '../../enemySim';
import { dist, emitFx, wrapAngle } from '../types';
import { stopPlayer } from './shared';
import { EMBISTE_SPEED } from './common';
import type { KnightSim } from './index';

/**
 * Caballero · Q EMBISTE LINEAL: carga en línea recta; en Tier III, [Q] otra vez dentro del
 * embiste suelta una ráfaga de estocadas.
 */

export function castEmbiste(k: KnightSim, damage: number, range: number, tier3: boolean): void {
  const a = k.ctx.aim();
  k.embisteDirX = Math.cos(a);
  k.embisteDirY = Math.sin(a);
  k.embisteSpeed = tier3 ? EMBISTE_SPEED * EMBISTE_TIER3.speedMult : EMBISTE_SPEED;
  k.embisteMs = embisteDurationMs(range, EMBISTE_SPEED, tier3);
  k.stabsAvailable = tier3;
  k.stabGraceMs = 0;
  k.embisteHit.clear();
  k.embisteHitBoss = false;
  k.embisteDamage = damage;
  const p = k.ctx.player.body;
  emitFx(k.ctx, { k: 'sparks', x: p.x, y: p.y, color: 0xfbbf24, n: 8 });
}

export function stepEmbiste(k: KnightSim, dt: number): void {
  if (k.embisteMs <= 0) return;
  const { world } = k.ctx;
  k.embisteMs -= dt;
  const p = k.ctx.player.body;
  emitFx(k.ctx, { k: 'ghost', color: 0xfbbf24 });

  for (const e of world.enemies) {
    if (k.embisteHit.has(e.id)) continue;
    if (dist(p.x, p.y, e.body.x, e.body.y) <= 50) {
      k.embisteHit.add(e.id);
      emitFx(k.ctx, { k: 'sparks', x: e.body.x, y: e.body.y, color: 0xfde68a, n: 6 });
      damageEnemy(world, e, k.embisteDamage, p.x, p.y, 430);
    }
  }
  const boss = k.ctx.boss();
  if (boss && !k.embisteHitBoss && boss.overlaps(p.x, p.y, 30)) {
    k.embisteHitBoss = true;
    boss.damage(k.embisteDamage);
  }

  if (k.embisteMs <= 0) {
    // Estocada final: pequeño golpe en área al terminar
    const fx = p.x + k.embisteDirX * 30;
    const fy = p.y + k.embisteDirY * 30;
    emitFx(k.ctx, { k: 'ring', x: fx, y: fy, radius: 14, color: 0xfbbf24, alpha: 0.6, scale: 3.4, ms: 220 });
    for (const e of world.enemies) {
      if (k.embisteHit.has(e.id)) continue;
      if (dist(fx, fy, e.body.x, e.body.y) <= 64) {
        damageEnemy(world, e, Math.round(k.embisteDamage * 0.6), p.x, p.y, 380);
      }
    }
    stopPlayer(k);
    // Tier III: un pequeño margen para pulsar [Q] otra vez
    if (k.stabsAvailable) k.stabGraceMs = EMBISTE_TIER3.graceMs;
  }
}

export function startStabs(k: KnightSim): void {
  const p = k.ctx.player.body;
  k.stabsAvailable = false;
  k.stabGraceMs = 0;
  k.embisteMs = 0;
  stopPlayer(k);
  k.stabAngle = k.ctx.aim();
  k.stabDamage = Math.max(1, Math.round(k.embisteDamage * EMBISTE_TIER3.stabDamageRatio));
  k.stabsLeft = EMBISTE_TIER3.stabs;
  k.stabTickMs = 0;
  k.embisteHitBoss = false;
  emitFx(k.ctx, { k: 'sfx', name: 'skillCast' });
  emitFx(k.ctx, { k: 'sparks', x: p.x, y: p.y, color: 0xfde68a, n: 8 });
  emitFx(k.ctx, { k: 'skillCast', id: 'embiste', tier: 3, level: k.ctx.run().level, charge: 2 });
}

export function stab(k: KnightSim, index: number): void {
  const { world } = k.ctx;
  const p = k.ctx.player.body;
  const t3 = EMBISTE_TIER3;
  if (index % 2 === 0) emitFx(k.ctx, { k: 'playerSlash', angle: k.stabAngle });
  emitFx(k.ctx, { k: 'sfx', name: 'swordSlash' });
  emitFx(k.ctx, { k: 'stab', angle: k.stabAngle, range: t3.stabRange, halfArc: t3.stabHalfArc });

  for (const e of world.enemies) {
    if (e.dead) continue;
    const d = dist(p.x, p.y, e.body.x, e.body.y);
    const diff = Math.abs(wrapAngle(Math.atan2(e.body.y - p.y, e.body.x - p.x) - k.stabAngle));
    if (d <= t3.stabRange + 16 && diff <= t3.stabHalfArc + 0.25) {
      emitFx(k.ctx, { k: 'sparks', x: e.body.x, y: e.body.y, color: 0xfef08a, n: 3 });
      // Empuje mínimo: la ráfaga mantiene al enemigo delante
      damageEnemy(world, e, k.stabDamage, p.x, p.y, t3.stabKnockback);
    }
  }
  const boss = k.ctx.boss();
  if (boss) {
    const bx = p.x + Math.cos(k.stabAngle) * t3.stabRange * 0.7;
    const by = p.y + Math.sin(k.stabAngle) * t3.stabRange * 0.7;
    if (boss.overlaps(bx, by, 30)) boss.damage(k.stabDamage);
  }
}

export function stepStabs(k: KnightSim, dt: number): void {
  if (k.stabGraceMs > 0) {
    k.stabGraceMs -= dt;
    if (k.stabGraceMs <= 0) k.stabsAvailable = false;
  }
  if (k.stabsLeft <= 0) return;
  stopPlayer(k);
  k.stabTickMs -= dt;
  while (k.stabTickMs <= 0 && k.stabsLeft > 0) {
    stab(k, EMBISTE_TIER3.stabs - k.stabsLeft);
    k.stabsLeft -= 1;
    k.stabTickMs += EMBISTE_TIER3.stabIntervalMs;
  }
}
