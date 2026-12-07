import Phaser from 'phaser';
import { BALANCE } from '../../data/balanceConfig';
import { useConsumable } from '../../rules/economy';
import { gameEvents } from '../gameEvents';
import { sfx } from '../soundFx';
import type { PlayerHost } from './types';

interface LiveBomb {
  sprite: Phaser.GameObjects.Image;
  fuseMs: number;
}

/** Poción [1] y bomba [2]. Las bombas en el suelo explotan al acabarse la mecha. */
export class PlayerConsumables {
  private bombs: LiveBomb[] = [];

  constructor(private readonly host: PlayerHost) {}

  usePotion(): void {
    const { host } = this;
    const run = host.run();
    const maxHp = host.stats().maxHp;
    if (run.hp >= maxHp) {
      host.toast('🧪 Ya tienes la vida completa.');
      return;
    }
    if (!useConsumable(run, 'potion')) {
      host.toast('🧪 No te quedan pociones (cómpralas en la Tienda del campamento).');
      return;
    }
    run.hp = Math.min(maxHp, run.hp + BALANCE.economy.potionHeal);
    host.sparks(host.sprite.x, host.sprite.y, 0x4ade80, 10);
    gameEvents.emit('consumable-used', { by: host.playerId, kind: 'potion' });
    host.toast(`🧪 +${BALANCE.economy.potionHeal} de vida.`);
  }

  dropBomb(): void {
    const { host } = this;
    if (host.inHub()) return;
    if (!useConsumable(host.run(), 'bomb')) {
      host.toast('💣 No te quedan bombas (cómpralas en la Tienda del campamento).');
      return;
    }
    const scene = host.scene;
    const sprite = scene.add.image(host.sprite.x, host.sprite.y + 8, 'item_bomb').setDepth(7);
    scene.tweens.add({ targets: sprite, scale: 1.25, yoyo: true, repeat: -1, duration: 180 });
    this.bombs.push({ sprite, fuseMs: BALANCE.economy.bombFuseMs });
    gameEvents.emit('consumable-used', { by: host.playerId, kind: 'bomb' });
  }

  update(delta: number): void {
    for (const b of this.bombs) {
      // v0.6.0: sin copia (la baja usa filter)
      b.fuseMs -= delta;
      if (b.fuseMs <= 0) {
        this.bombs = this.bombs.filter((x) => x !== b);
        this.explode(b);
      }
    }
  }

  /** Al cambiar de sala las bombas sin explotar desaparecen. */
  clear(): void {
    for (const b of this.bombs) b.sprite.destroy();
    this.bombs = [];
  }

  private explode(b: LiveBomb): void {
    const { host } = this;
    const scene = host.scene;
    const { x, y } = b.sprite;
    const r = BALANCE.economy.bombRadius;
    b.sprite.destroy();
    sfx.explosion();
    scene.cameras.main.shake(260, 0.016);
    const ring = scene.add.circle(x, y, r * 0.4, 0xf97316, 0.65).setDepth(13);
    scene.tweens.add({ targets: ring, scale: 2.5, alpha: 0, duration: 320, onComplete: () => ring.destroy() });
    host.sparks(x, y, 0xfb923c, 14);

    const enemies = host.enemies();
    for (const e of [...enemies.activeEnemies]) {
      if (Phaser.Math.Distance.Between(x, y, e.sprite.x, e.sprite.y) <= r) {
        enemies.damageEnemy(e, BALANCE.economy.bombDamage, x, y, 420);
      }
    }
    enemies.destroyBulletsInCircle(x, y, r);
    const boss = host.boss();
    if (host.currentRoom().kind === 'BOSS' && boss.bossOverlaps(x, y, r - 30)) {
      boss.damageBossDirect(BALANCE.economy.bombDamage, (m) => host.toast(m), () => host.onBossDefeated());
    }
    // Las bombas también derriban muros agrietados
    host.blastSecretWalls(x, y, r);
  }
}
