import { BALANCE } from '../../../data/balanceConfig';
import { STATUS } from '../../../data/statusCatalog';
import { gainManaOnSwordHit } from '../../../rules/mana';
import { bossAlive, damageBoss, makeBossVulnerable, stunBoss } from '../../boss/bossSim';
import { damageEnemy, stunEnemy } from '../../enemySim';
import { setPlayerVelocity } from '../../player/playerSim';
import { clamp, emitFx } from '../types';
import type { WarriorKitSim } from './kit';
import type { WarriorSim } from './index';
import { noteWarriorHit, warriorDamage } from './shared';

const S = BALANCE.warrior.slam;

/**
 * Guerrero · Clic derecho: MAZAZO EN LÍNEA. Se prepara quieto (0,3 s) y golpea el suelo en una
 * línea hacia el cursor. Lo que toca recibe daño, queda aturdido y vulnerable lo que dure el
 * aturdimiento: de 0,5 s junto al guerrero a 1,5 s en la cabeza del mazo (el final de la línea),
 * donde además pega más. El jefe final recibe el daño y el vulnerable, pero no se aturde.
 */

/** ¿El mazazo está en curso (preparación o golpe)? El guerrero queda quieto. */
export function isSlamming(k: WarriorSim): boolean {
  return k.slamWindupMs > 0 || k.slamStrikeMs > 0;
}

export function startSlam(kit: WarriorKitSim): void {
  const k = kit.sim;
  if (k.isLockingMovement() || k.slamCooldownMs > 0) return;
  // Con la piedra del Amaru en la mano no hay mazazo (el clic la lanza)
  if (kit.ctx.boss()?.carryingStone()) return;
  k.slamAngle = kit.aim;
  k.slamWindupMs = S.windupMs;
  setPlayerVelocity(kit.player, 0, 0);
  emitFx(kit.ctx, { k: 'sfx', name: 'skillCharge' });
}

/** Lo que alcanza la línea desde (x, y) hacia `angle`: cuánto avanza a lo largo (o null si no la toca). */
export function slamAlong(x: number, y: number, angle: number, tx: number, ty: number, r: number): number | null {
  const dx = tx - x;
  const dy = ty - y;
  const along = dx * Math.cos(angle) + dy * Math.sin(angle);
  const across = Math.abs(-dx * Math.sin(angle) + dy * Math.cos(angle));
  if (along < -r || along > S.length + r || across > S.width / 2 + r) return null;
  return clamp(along, 0, S.length);
}

/** Daño y aturdimiento según dónde cae a lo largo de la línea (la cabeza del mazo, al final). */
export function slamEffect(base: number, along: number): { damage: number; stunMs: number; sweet: boolean } {
  const sweet = along >= S.length - S.sweetLength;
  const t = sweet ? 1 : along / (S.length - S.sweetLength);
  return {
    damage: Math.round(base * (sweet ? S.sweetDamageMult : S.damageMult)),
    stunMs: Math.round(S.stunMinMs + (S.stunMaxMs - S.stunMinMs) * t),
    sweet
  };
}

function strike(kit: WarriorKitSim): void {
  const { env, ctx, player: p } = kit;
  const k = kit.sim;
  const world = env.world();
  const x = p.body.x;
  const y = p.body.y;
  const a = k.slamAngle;
  const base = warriorDamage(kit);
  emitFx(ctx, { k: 'playerSlash', angle: a });
  emitFx(ctx, { k: 'sfx', name: 'explosion' });
  emitFx(ctx, { k: 'shake', ms: 120, intensity: 0.006 });
  emitFx(ctx, { k: 'slamCrack', x, y, angle: a, length: S.length, width: S.width, sweetFrom: S.length - S.sweetLength });

  let hit = false;
  for (const e of world.enemies) {
    if (e.dead) continue;
    const along = slamAlong(x, y, a, e.body.x, e.body.y, e.body.r);
    if (along === null) continue;
    const fx = slamEffect(base, along);
    hit = true;
    noteWarriorHit(kit, e.id);
    if (damageEnemy(world, e, fx.damage, x, y, 0)) continue;
    stunEnemy(e, fx.stunMs);
    e.status.add(STATUS.vulnerable, fx.stunMs);
    emitFx(ctx, { k: 'sparks', x: e.body.x, y: e.body.y, color: fx.sweet ? 0xfacc15 : 0xa8a29e, n: fx.sweet ? 12 : 7 });
  }
  const b = ctx.boss() ? bossAlive(world) : null;
  if (b) {
    const along = slamAlong(x, y, a, b.body.x, b.body.y, b.body.r);
    if (along !== null) {
      const fx = slamEffect(base, along);
      if (damageBoss(world, fx.damage)) hit = true;
      stunBoss(world, fx.stunMs);
      makeBossVulnerable(world, fx.stunMs);
    }
  }
  if (hit) gainManaOnSwordHit(env.run());
  // Acertijos: el golpe cae en la cabeza del mazo
  if (env.roomKind() === 'PUZZLE') {
    const head = S.length - S.sweetLength / 2;
    env.puzzleSwordHit(x + Math.cos(a) * head, y + Math.sin(a) * head, S.sweetLength / 2);
  }
}

export function stepSlam(kit: WarriorKitSim, dt: number): void {
  const k = kit.sim;
  if (k.slamCooldownMs > 0) k.slamCooldownMs = Math.max(0, k.slamCooldownMs - dt);
  if (k.slamWindupMs > 0) {
    k.slamWindupMs -= dt;
    if (k.slamWindupMs <= 0) {
      k.slamWindupMs = 0;
      k.slamStrikeMs = S.strikeMs;
      strike(kit);
    }
  } else if (k.slamStrikeMs > 0) {
    k.slamStrikeMs -= dt;
    if (k.slamStrikeMs <= 0) {
      k.slamStrikeMs = 0;
      k.slamCooldownMs = S.recoveryMs;
    }
  }
}
