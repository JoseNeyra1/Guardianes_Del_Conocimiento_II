import { gainManaOnSwordHit } from '../../rules/mana';
import type { RunState } from '../../rules/runState';
import { damageEnemy } from '../enemySim';
import type { SimEnemy } from '../enemies/types';
import type { SimWorld } from '../world';
import { setPlayerVelocity, type SimPlayer } from './playerSim';
import { startComboSwing } from './state';
import { enemiesInSwing } from './swing';

/**
 * v0.11.6: el TAJO BÁSICO de espada (antes en `game/player/PlayerCombat.ts`): combo, impulso,
 * alcance y daño a los enemigos. La vista dibuja la estela con el resultado; el jefe y los
 * acertijos reciben el golpe en `hitX, hitY`.
 */
export interface SwordSwing {
  angle: number;
  isFinisher: boolean;
  radius: number;
  arcHalf: number;
  /** Centro del golpe (para jefe, orbes, tótems y mecanismos). */
  hitX: number;
  hitY: number;
  damage: number;
  hits: SimEnemy[];
}

/** Impulso del jugador al tajar. */
export const SWING_LUNGE = 240;

/** Empieza un tajo hacia `angle`; null si el combo todavía no lo permite. */
export function swordSwing(world: SimWorld, p: SimPlayer, run: RunState, angle: number, swordDamage: number): SwordSwing | null {
  const swing = startComboSwing(p.state, angle);
  if (!swing) return null;
  for (const e of world.enemies) e.hitThisSwing = false;
  setPlayerVelocity(p, Math.cos(angle) * SWING_LUNGE, Math.sin(angle) * SWING_LUNGE);

  const isFinisher = swing.isFinisher;
  const radius = isFinisher ? 82 : 70;
  const arcHalf = isFinisher ? 1.15 : 0.92;
  const x = p.body.x;
  const y = p.body.y;
  const damage = isFinisher ? Math.round(swordDamage * 1.25) : swordDamage;
  const hits = enemiesInSwing(world, x, y, angle, radius, arcHalf);
  for (const e of hits) damageEnemy(world, e, damage, x, y);
  // Maná por golpe acertado (potenciado por el % del Códice); un golpe por tajo
  if (hits.length > 0) gainManaOnSwordHit(run);
  return {
    angle,
    isFinisher,
    radius,
    arcHalf,
    hitX: x + Math.cos(angle) * (radius * 0.55),
    hitY: y + Math.sin(angle) * (radius * 0.55),
    damage,
    hits
  };
}
