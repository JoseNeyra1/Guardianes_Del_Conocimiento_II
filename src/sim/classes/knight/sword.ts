import { gainManaOnSwordHit } from '../../../rules/mana';
import { bossSwordArc, resetBossSwing } from '../../boss/bossSim';
import { swordSwing } from '../../player/swordSwing';
import { emitFx } from '../types';
import type { KnightKitSim } from './kit';

/**
 * Caballero · Clic / J: ESPADA. Tajo en combo de 3; con la piedra del Amaru en la mano, la lanza.
 * El golpe final con el atributo ONDA_FINAL (espada maestra, Tier III) lanza una onda corta.
 */
export function swordPrimary(kit: KnightKitSim, angle: number): void {
  const { env, player: p, ctx, sim } = kit;
  const boss = ctx.boss();
  if (boss?.carryingStone()) {
    boss.throwStone(p.body.x, p.body.y, angle);
    return;
  }
  if (p.state.attackCooldownMs > 0) return;
  // Sin arma (Sierra lanzada), con escudo levantado o durante una habilidad no hay ataque básico
  if (sim.isSwordAway() || kit.shieldHeld || sim.isLockingMovement()) return;
  const world = env.world();
  const stats = env.stats();
  const swing = swordSwing(world, p, env.run(), angle, stats.swordDamage);
  if (!swing) return;
  emitFx(ctx, { k: 'playerSlash', angle });
  emitFx(ctx, { k: 'sfx', name: 'swordSlash' });
  emitFx(ctx, { k: 'swordArc', angle, radius: swing.radius, arcHalf: swing.arcHalf, finisher: swing.isFinisher });
  if (env.roomKind() === 'BOSS') resetBossSwing(world);

  // Atributo Tier III de la espada maestra: el golpe final lanza una onda corta
  if (swing.isFinisher && stats.attributes.includes('ONDA_FINAL')) {
    sim.spawnWave(p.body.x, p.body.y, angle, {
      damage: Math.round(stats.swordDamage * 0.8),
      range: 260,
      speed: 640,
      pierce: true,
      destroyBullets: false,
      stunMs: 0,
      scale: 0.7
    });
  }
  // Los enemigos ya recibieron el golpe en `swordSwing`: aquí sus chispas
  for (const e of swing.hits) emitFx(ctx, { k: 'sparks', x: e.body.x, y: e.body.y, color: 0xfef08a, n: 6 });
  if (env.roomKind() === 'PUZZLE') env.puzzleSwordHit(swing.hitX, swing.hitY, 46);
  if (env.roomKind() === 'BOSS') {
    const hpBefore = world.boss?.state.hp ?? 0;
    bossSwordArc(world, swing.hitX, swing.hitY, swing.radius * 0.75, swing.damage, p.body);
    if ((world.boss?.state.hp ?? 0) < hpBefore) gainManaOnSwordHit(env.run());
  }
}
