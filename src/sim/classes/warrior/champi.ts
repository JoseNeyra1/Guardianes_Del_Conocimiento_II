import { BALANCE } from '../../../data/balanceConfig';
import { gainManaOnSwordHit } from '../../../rules/mana';
import { bossSwordArc, resetBossSwing } from '../../boss/bossSim';
import { damageEnemy } from '../../enemySim';
import { setPlayerVelocity } from '../../player/playerSim';
import { startComboSwing, type ComboTiming } from '../../player/state';
import { enemiesInSwing } from '../../player/swing';
import { SWING_LUNGE } from '../../player/swordSwing';
import { emitFx } from '../types';
import type { WarriorKitSim } from './kit';
import { noteWarriorHit, warriorDamage } from './shared';

const C = BALANCE.warrior.champi;

/** Combo del champi: 2 mazazos iguales, 290 ms cada uno. */
export const CHAMPI_COMBO: ComboTiming = { hits: C.comboHits, hitCooldownMs: C.hitCooldownMs, finisherCooldownMs: C.hitCooldownMs };

/** Daño de un mazazo a algo que está a `dist` del guerrero: la cabeza del mazo pega ×1,3. */
export function champiDamage(base: number, dist: number): { damage: number; sweet: boolean } {
  const sweet = dist >= C.sweetSpotFrom;
  return { damage: sweet ? Math.round(base * C.sweetSpotMult) : base, sweet };
}

/**
 * Guerrero · Clic / J: CHAMPI. Combo de 2 mazazos de derecha a izquierda, más lentos, anchos y
 * fuertes que la espada, con más empuje. Con la piedra del Amaru en la mano, la lanza.
 */
export function champiPrimary(kit: WarriorKitSim, angle: number): void {
  const { env, player: p, ctx } = kit;
  const boss = ctx.boss();
  if (boss?.carryingStone()) {
    boss.throwStone(p.body.x, p.body.y, angle);
    return;
  }
  const swing = startComboSwing(p.state, angle, CHAMPI_COMBO);
  if (!swing) return;
  const world = env.world();
  for (const e of world.enemies) e.hitThisSwing = false;
  setPlayerVelocity(p, Math.cos(angle) * SWING_LUNGE, Math.sin(angle) * SWING_LUNGE);

  const x = p.body.x;
  const y = p.body.y;
  const base = warriorDamage(kit);
  emitFx(ctx, { k: 'playerSlash', angle });
  emitFx(ctx, { k: 'sfx', name: 'swordSlash' });
  emitFx(ctx, { k: 'maceArc', angle, radius: C.radius, arcHalf: C.arcHalf, sweetFrom: C.sweetSpotFrom });

  const hits = enemiesInSwing(world, x, y, angle, C.radius, C.arcHalf);
  for (const e of hits) {
    const { damage, sweet } = champiDamage(base, Math.hypot(e.body.x - x, e.body.y - y));
    noteWarriorHit(kit, e.id);
    damageEnemy(world, e, damage, x, y, C.knockback);
    emitFx(ctx, { k: 'sparks', x: e.body.x, y: e.body.y, color: sweet ? 0xfacc15 : 0xd6d3d1, n: sweet ? 10 : 6 });
  }
  // Maná por golpe acertado, uno por mazazo (como la espada)
  if (hits.length > 0) gainManaOnSwordHit(env.run());

  const hitX = x + Math.cos(angle) * (C.radius * 0.55);
  const hitY = y + Math.sin(angle) * (C.radius * 0.55);
  if (env.roomKind() === 'PUZZLE') env.puzzleSwordHit(hitX, hitY, 46);
  if (env.roomKind() === 'BOSS') {
    resetBossSwing(world);
    const b = world.boss;
    const hpBefore = b?.state.hp ?? 0;
    const { damage } = champiDamage(base, b ? Math.hypot(b.body.x - x, b.body.y - y) : 0);
    bossSwordArc(world, hitX, hitY, C.radius * 0.75, damage, { x, y });
    if ((world.boss?.state.hp ?? 0) < hpBefore) gainManaOnSwordHit(env.run());
  }
}
