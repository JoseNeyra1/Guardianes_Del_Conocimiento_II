import { SKILL_BY_ID, TAJO_FULL_CHARGE_DAMAGE_MULT, TAJO_FULL_CHARGE_MANA_MULT, TAJO_MIN_CHARGE_MS, TAJO_TIER3 } from '../../../data/skillCatalog';
import { hasMana, trySpendMana } from '../../../rules/mana';
import { computeSkillStats } from '../../../rules/skills';
import { damageEnemy, destroyEnemyBulletsInCircle, pullEnemyTowards, setEnemyVelocity, stunEnemy } from '../../enemySim';
import { allocId } from '../../world';
import { clamp, dist, emitFx } from '../types';
import { failCast, preCheck, stopPlayer } from './shared';
import { TAJO_SPEED, TAJO_STUN_MS, type SimWave, type WaveOpts } from './common';
import type { KnightSim } from './index';

/**
 * Caballero · F TAJO DE ONDA CARGADA (mantener): onda que atraviesa; en Tier III es lenta,
 * grande y arrastra. `spawnWave` también la usa el atributo ONDA_FINAL de la espada maestra.
 */

export function startTajoCharge(k: KnightSim): void {
  if (k.tajoCharging) return;
  if (!preCheck(k, 'tajo')) return;
  const st = computeSkillStats(k.ctx.run(), 'tajo');
  if (!hasMana(k.ctx.run(), st.manaCost)) return failCast(k, 'mana', 'tajo');
  k.tajoCharging = true;
  k.tajoChargeMs = 0;
  k.tajoChargeSfxMs = 0;
  stopPlayer(k);
}

/** Soltar [F]: lanza la onda si se cargó lo mínimo. */
export function releaseTajo(k: KnightSim): void {
  if (!k.tajoCharging) return;
  k.tajoCharging = false;
  if (k.tajoChargeMs < TAJO_MIN_CHARGE_MS) return;

  const run = k.ctx.run();
  const st = computeSkillStats(run, 'tajo');
  let ratio = k.tajoChargeRatio();
  let cost = st.manaCost * (1 + (TAJO_FULL_CHARGE_MANA_MULT - 1) * ratio);
  if (!hasMana(run, cost)) {
    // Con poco maná la carga se limita a lo que puedes pagar
    ratio = clamp((run.mana / st.manaCost - 1) / (TAJO_FULL_CHARGE_MANA_MULT - 1), 0, 1);
    cost = st.manaCost * (1 + (TAJO_FULL_CHARGE_MANA_MULT - 1) * ratio);
  }
  if (!trySpendMana(run, cost)) return failCast(k, 'mana', 'tajo');

  const dmg = Math.round(st.damage * (1 + (TAJO_FULL_CHARGE_DAMAGE_MULT - 1) * ratio));
  const a = k.ctx.aim();
  const p = k.ctx.player.body;
  if (st.hasTier3) {
    // v0.10.0 Tier III: onda lenta y grande que arrastra y daña por golpes repetidos
    spawnWave(k, p.x, p.y, a, {
      damage: 0,
      range: st.range,
      speed: TAJO_TIER3.speed,
      pierce: true,
      destroyBullets: false,
      stunMs: 0,
      scale: (1 + ratio * 0.6) * TAJO_TIER3.scale,
      tickMs: TAJO_TIER3.tickMs,
      tickDamage: Math.max(1, Math.round(dmg * TAJO_TIER3.tickDamageRatio)),
      push: TAJO_TIER3.push,
      radius: TAJO_TIER3.radius
    });
  } else {
    spawnWave(k, p.x, p.y, a, {
      damage: dmg,
      range: st.range,
      speed: TAJO_SPEED,
      // Atraviesa enemigos y recorre todo su alcance
      pierce: true,
      destroyBullets: false,
      stunMs: TAJO_STUN_MS,
      scale: 1 + ratio * 0.6
    });
  }
  k.cooldowns.tajo = SKILL_BY_ID.tajo.cooldownMs;
  emitFx(k.ctx, { k: 'shake', ms: 120, intensity: 0.006 });
  emitFx(k.ctx, { k: 'skillCast', id: 'tajo', tier: st.tier, level: run.level, charge: Math.round(ratio * 100) });
}

export function stepTajoCharge(k: KnightSim, dt: number): void {
  if (!k.tajoCharging) return;
  const st = computeSkillStats(k.ctx.run(), 'tajo');
  k.tajoChargeMs = Math.min(st.durationMs, k.tajoChargeMs + dt);
  k.tajoChargeSfxMs -= dt;
  if (k.tajoChargeSfxMs <= 0 && k.tajoChargeMs < st.durationMs) {
    k.tajoChargeSfxMs = 180;
    emitFx(k.ctx, { k: 'sfx', name: 'skillCharge' });
  }
}

/** Onda a ras del suelo (Tajo y atributo ONDA_FINAL de la espada maestra). */
export function spawnWave(k: KnightSim, x: number, y: number, angle: number, opts: WaveOpts): void {
  k.waves.push({
    id: allocId(k.ctx.world),
    x,
    y,
    dirX: Math.cos(angle),
    dirY: Math.sin(angle),
    angle,
    scale: opts.scale ?? 1,
    traveled: 0,
    range: opts.range,
    speed: opts.speed,
    damage: opts.damage,
    pierce: opts.pierce,
    destroyBullets: opts.destroyBullets,
    stunMs: opts.stunMs,
    hit: new Set(),
    hitBoss: false,
    tickMs: opts.tickMs ?? 0,
    tickDamage: opts.tickDamage ?? 0,
    tickTimer: 0,
    push: opts.push ?? 0,
    radius: opts.radius ?? 40
  });
}

export function stepWaves(k: KnightSim, dt: number): void {
  if (k.waves.length === 0) return;
  const { world } = k.ctx;
  const boss = k.ctx.boss();
  const b = world.room.bounds;
  const survivors: SimWave[] = [];
  for (const w of k.waves) {
    const step = (w.speed * dt) / 1000;
    w.x += w.dirX * step;
    w.y += w.dirY * step;
    w.traveled += step;
    let consumed = false;

    // Tajo Tier III: arrastra a los que toca y los golpea cada `tickMs`
    if (w.tickMs > 0) {
      w.tickTimer -= dt;
      const tick = w.tickTimer <= 0;
      if (tick) w.tickTimer += w.tickMs;
      for (const e of world.enemies) {
        if (e.dead) continue;
        if (dist(w.x, w.y, e.body.x, e.body.y) > w.radius) continue;
        if (tick) {
          emitFx(k.ctx, { k: 'sparks', x: e.body.x, y: e.body.y, color: 0x7dd3fc, n: 3 });
          if (damageEnemy(world, e, w.tickDamage, w.x, w.y, 0)) continue;
        }
        if (w.push > 0) {
          // Lo lleva pegado al frente de la onda: corre a lo sumo `push` para alcanzarlo
          const fx = w.x + w.dirX * 22;
          const fy = w.y + w.dirY * 22;
          const d = dist(e.body.x, e.body.y, fx, fy);
          if (d > 4) pullEnemyTowards(e, fx, fy, Math.min(w.push, Math.max(w.speed, d * 8)));
          else setEnemyVelocity(e, w.dirX * w.speed, w.dirY * w.speed);
        }
      }
      if (tick && boss && boss.overlaps(w.x, w.y, w.radius - 20)) boss.damage(w.tickDamage);
    } else {
      for (const e of world.enemies) {
        if (w.hit.has(e.id)) continue;
        if (dist(w.x, w.y, e.body.x, e.body.y) <= 40) {
          w.hit.add(e.id);
          emitFx(k.ctx, { k: 'sparks', x: e.body.x, y: e.body.y, color: 0x7dd3fc, n: 6 });
          const killed = damageEnemy(world, e, w.damage, w.x - w.dirX * 40, w.y - w.dirY * 40, 360);
          if (!killed && w.stunMs > 0) stunEnemy(e, w.stunMs);
          if (!w.pierce) {
            consumed = true;
            break;
          }
        }
      }
      if (!consumed && !w.hitBoss && boss && boss.overlaps(w.x, w.y, 12)) {
        w.hitBoss = true;
        boss.damage(w.damage);
        if (!w.pierce) consumed = true;
      }
    }
    if (w.destroyBullets) {
      destroyEnemyBulletsInCircle(world, w.x, w.y, 34);
      boss?.destroyBulletsInCircle(w.x, w.y, 34);
    }
    const outOfRoom = w.x < b.minX + 16 || w.x > b.maxX - 16 || w.y < b.minY + 16 || w.y > b.maxY - 16;
    // Al final del recorrido la onda se desvanece (la vista la apaga; ya no hace daño)
    if (!(consumed || outOfRoom || w.traveled >= w.range)) survivors.push(w);
  }
  k.waves = survivors;
}
