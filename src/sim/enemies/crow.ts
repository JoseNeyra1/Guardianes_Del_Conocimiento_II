import { BALANCE } from '../../data/balanceConfig';
import {
  createCrowBrain,
  crowDamageTakenMultiplier,
  crowVolleyAngles,
  stepCrowBrain,
  type CrowBrain
} from '../../rules/enemyAi';
import { keepDistance, randBetween, setVelocity } from './movement';
import type { EnemyBehavior, SimEnemy } from './types';

const brainOf = (e: SimEnemy): CrowBrain => e.brain as CrowBrain;

/** Cuervo: se aleja, apunta, lanza una ráfaga de 3 y descansa en el suelo (vulnerable). */
export const crowBehavior: EnemyBehavior = {
  kind: 'crow',
  bodyRadius: 13,

  createBrain: (_alive, rng) => createCrowBrain(randBetween(rng, BALANCE.enemies.crow.cooldownMs)),

  update(e, f) {
    const cfg = BALANCE.enemies.crow;
    const c = brainOf(e);
    const res = stepCrowBrain(c, f.dtMs, { distToPlayer: f.dist, nextCooldownMs: randBetween(f.rng, cfg.cooldownMs) });

    if (res.fireVolley) {
      for (const a of crowVolleyAngles(f.angleToPlayer)) {
        f.fire(e, a, { speed: cfg.bulletSpeed, damage: cfg.bulletDamage, look: 'crow' });
      }
      f.cue(e, 'caw');
    }

    if (c.phase === 'KEEP_AWAY') {
      e.pose = 'walk';
      keepDistance(e, f.bounds, f.dist, f.angleToPlayer, cfg.keepAwayMin, cfg.keepAwayMax, cfg.flySpeed);
    } else if (c.phase === 'AIM') {
      e.pose = 'aim';
      setVelocity(e, 0, 0);
    } else {
      // REST: posado en el suelo, vulnerable (recibe ×1.5)
      e.pose = 'rest';
      setVelocity(e, 0, 0);
    }
  },

  damageModifiers: (e, out) => {
    const mult = crowDamageTakenMultiplier(brainOf(e));
    if (mult !== 1) out.push({ kind: 'multiplicador', id: 'cuervo-descanso', value: mult });
  }
};
