import { BALANCE } from '../../data/balanceConfig';
import {
  createCrowBrain,
  crowDamageTakenMultiplier,
  crowVolleyAngles,
  stepCrowBrain,
  type CrowBrain
} from '../../rules/enemyAi';
import { sfx } from '../soundFx';
import { keepDistance, randBetween } from './movement';
import type { ActiveEnemy, EnemyDef } from './types';

const brainOf = (e: ActiveEnemy): CrowBrain => e.brain as CrowBrain;

/** Cuervo: se aleja, apunta, lanza una ráfaga de 3 y descansa en el suelo (vulnerable). */
export const crowEnemy: EnemyDef = {
  kind: 'crow',
  textures: ['enemy_crow', 'enemy_crow_walk'],
  burstColor: 0x8b5cf6,
  bodyRadius: 13,

  createBrain: () => createCrowBrain(randBetween(BALANCE.enemies.crow.cooldownMs)),

  update(e, f) {
    const cfg = BALANCE.enemies.crow;
    const { body } = f;
    const c = brainOf(e);
    const res = stepCrowBrain(c, f.deltaMs, { distToPlayer: f.dist, nextCooldownMs: randBetween(cfg.cooldownMs) });

    if (res.fireVolley) {
      for (const a of crowVolleyAngles(f.angleToPlayer)) {
        f.fireProjectile(e.sprite.x, e.sprite.y, a, {
          speed: cfg.bulletSpeed,
          damage: cfg.bulletDamage,
          texture: 'bullet_crow'
        });
      }
      sfx.crowCaw();
    }

    if (c.phase === 'KEEP_AWAY') {
      e.sprite.clearTint();
      e.sprite.setTexture(this.textures[f.animFrame]);
      keepDistance(e, body, f.dist, f.angleToPlayer, cfg.keepAwayMin, cfg.keepAwayMax, cfg.flySpeed);
    } else if (c.phase === 'AIM') {
      body.setVelocity(0, 0);
      e.sprite.setTexture(this.textures[Math.floor(f.now / 60) % 2]);
      e.sprite.setTint(0xc4b5fd);
    } else {
      // REST: posado en el suelo, vulnerable (recibe ×1.5)
      body.setVelocity(0, 0);
      e.sprite.clearTint();
      e.sprite.setTexture('enemy_crow_rest');
    }
  },

  damageModifiers: (e, out) => {
    const mult = crowDamageTakenMultiplier(brainOf(e));
    if (mult !== 1) out.push({ kind: 'multiplicador', id: 'cuervo-descanso', value: mult });
  }
};
