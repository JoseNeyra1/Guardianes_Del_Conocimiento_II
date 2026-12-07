import Phaser from 'phaser';
import { gainManaOnSwordHit } from '../../rules/mana';
import { swordSwing } from '../../sim/player/swordSwing';
import { playPlayerSlash, playerGhost } from '../playerSprite';
import { sfx } from '../soundFx';
import type { PlayerState } from './PlayerState';
import type { PlayerHost } from './types';

/**
 * Combo de espada de 3 golpes y efectos del dash.
 * v0.11.2: los temporizadores del combo y del dash, y a qué enemigos alcanza el tajo, son de la
 * simulación; el dash lo empieza la simulación con el comando y aquí solo se dibuja la estela.
 */
export class PlayerCombat {
  constructor(
    private readonly host: PlayerHost,
    private readonly state: PlayerState,
    /** ¿Tiene el escudo levantado? (no se puede atacar con él arriba) */
    private readonly shieldHeld: () => boolean
  ) {}

  swordAttack(angle: number): void {
    const { host, state } = this;
    const scene = host.scene;
    const player = host.sprite;
    const room = host.currentRoom();
    const boss = host.boss();
    const enemies = host.enemies();
    const skills = host.skills();

    // Sello 5/5 del Amaru: con la piedra en la mano, el clic la lanza
    if (!host.inHub() && room.kind === 'BOSS' && boss.isCarryingStone()) {
      boss.throwStone(player.x, player.y, angle);
      return;
    }
    if (state.attackCooldownMs > 0) return;
    // Sin arma (Sierra lanzada), con escudo levantado o durante una habilidad no hay ataque básico
    if (skills.isSwordAway() || this.shieldHeld() || skills.isLockingMovement()) return;

    // v0.11.6: el tajo (combo, impulso, alcance, daño y maná) es la regla de la simulación
    const stats = host.stats();
    const swing = swordSwing(host.simWorld(), host.simPlayer(), host.run(), angle, stats.swordDamage);
    if (!swing) return;
    playPlayerSlash(player, angle);

    sfx.swordSlash();
    boss.resetSwingFlags();

    const isFinisher = swing.isFinisher;
    const slashRadius = swing.radius;
    const arcHalf = swing.arcHalf;
    const slashColor = isFinisher ? 0xfacc15 : 0xf97316;

    // Estela de espada escalonada estilo Pixel Art + chispas cuadradas
    const slashGfx = scene.add.graphics().setDepth(13);
    slashGfx.lineStyle(isFinisher ? 8 : 6, 0x110c15, 0.9);
    slashGfx.beginPath();
    slashGfx.arc(player.x, player.y, slashRadius, angle - arcHalf, angle + arcHalf, false);
    slashGfx.strokePath();

    slashGfx.lineStyle(isFinisher ? 6 : 4, slashColor, 0.98);
    slashGfx.beginPath();
    slashGfx.arc(player.x, player.y, slashRadius - 2, angle - arcHalf, angle + arcHalf, false);
    slashGfx.strokePath();

    slashGfx.lineStyle(2, 0xfef9c3, 0.95);
    slashGfx.beginPath();
    slashGfx.arc(player.x, player.y, slashRadius - 6, angle - arcHalf * 0.8, angle + arcHalf * 0.8, false);
    slashGfx.strokePath();

    scene.tweens.add({
      targets: slashGfx,
      alpha: 0,
      duration: 155,
      onComplete: () => slashGfx.destroy()
    });

    const hitCenterX = swing.hitX;
    const hitCenterY = swing.hitY;
    const dmg = swing.damage;

    // Atributo Tier III de la espada maestra: el golpe final lanza una onda corta
    if (isFinisher && stats.attributes.includes('ONDA_FINAL')) {
      skills.spawnWave(player.x, player.y, angle, {
        damage: Math.round(stats.swordDamage * 0.8),
        range: 260,
        speed: 640,
        pierce: true,
        destroyBullets: false,
        stunMs: 0,
        scale: 0.7
      });
    }

    // 1. Enemigos comunes: ya recibieron el golpe en la simulación; aquí las chispas y sus bajas
    for (const enemy of swing.hits) host.sparks(enemy.body.x, enemy.body.y, 0xfef08a, 6);
    enemies.flushEvents();

    // 2. Impactar mecanismos de sala de acertijo
    if (room.kind === 'PUZZLE') {
      host.puzzles().handleSwordHit(room, hitCenterX, hitCenterY, 46);
    }

    // 3. Impactar Jefe u Orbes del Jefe
    if (room.kind === 'BOSS' && !host.inHub()) {
      const hpBefore = boss.state?.hp ?? 0;
      boss.handlePlayerSwordArc(hitCenterX, hitCenterY, slashRadius * 0.75, dmg);
      const hpAfter = boss.state?.hp ?? 0;
      if (hpAfter < hpBefore) gainManaOnSwordHit(host.run());
    }
  }

  /** El dash empezó en la simulación (evento `playerDashed`): sonido, chispas y estela. */
  dashEffects(): void {
    const { host } = this;
    const scene = host.scene;
    const player = host.sprite;
    sfx.dash();
    host.sparks(player.x, player.y + 10, 0x38bdf8, 5);

    for (let i = 1; i <= 2; i++) {
      scene.time.delayedCall(i * 40, () => {
        const ghost = playerGhost(scene, player).setAlpha(0.55).setTintFill(0x38bdf8).setDepth(9);
        scene.tweens.add({
          targets: ghost,
          alpha: 0,
          duration: 180,
          onComplete: () => ghost.destroy()
        });
      });
    }
  }
}
