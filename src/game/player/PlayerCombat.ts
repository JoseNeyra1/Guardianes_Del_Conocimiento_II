import Phaser from 'phaser';
import { gainManaOnSwordHit } from '../../rules/mana';
import { playPlayerSlash, playerGhost } from '../playerSprite';
import { sfx } from '../soundFx';
import { startComboSwing, startDash, type PlayerState } from './PlayerState';
import type { PlayerHost } from './types';

/** Combo de espada de 3 golpes y dash del jugador. */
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

    const swing = startComboSwing(state, angle);
    if (!swing) return;
    playPlayerSlash(player, angle);

    sfx.swordSlash();
    enemies.resetSwingFlags();
    boss.resetSwingFlags();

    const body = player.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(Math.cos(angle) * 240, Math.sin(angle) * 240);

    const isFinisher = swing.isFinisher;
    const slashRadius = isFinisher ? 82 : 70;
    const arcHalf = isFinisher ? 1.15 : 0.92;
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

    const stats = host.stats();
    const hitCenterX = player.x + Math.cos(angle) * (slashRadius * 0.55);
    const hitCenterY = player.y + Math.sin(angle) * (slashRadius * 0.55);
    const dmg = isFinisher ? Math.round(stats.swordDamage * 1.25) : stats.swordDamage;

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

    // 1. Impactar enemigos comunes
    let landedHit = false;
    for (const enemy of [...enemies.activeEnemies]) {
      if (enemy.hitThisSwing) continue;
      const dist = Phaser.Math.Distance.Between(player.x, player.y, enemy.sprite.x, enemy.sprite.y);
      const angToEnemy = Phaser.Math.Angle.Between(player.x, player.y, enemy.sprite.x, enemy.sprite.y);
      const diff = Math.abs(Phaser.Math.Angle.Wrap(angle - angToEnemy));
      if (dist <= slashRadius + 20 && diff <= arcHalf + 0.38) {
        enemy.hitThisSwing = true;
        landedHit = true;
        host.sparks(enemy.sprite.x, enemy.sprite.y, 0xfef08a, 6);
        enemies.damageEnemy(enemy, dmg, player.x, player.y);
      }
    }
    // Maná por golpe acertado (potenciado por el % del Códice); un golpe por tajo
    if (landedHit) gainManaOnSwordHit(host.run());

    // 2. Impactar mecanismos de sala de acertijo
    if (room.kind === 'PUZZLE') {
      host.puzzles().handleSwordHit(room, hitCenterX, hitCenterY, 46, (msg) => host.toast(msg));
    }

    // 3. Impactar Jefe u Orbes del Jefe
    if (room.kind === 'BOSS' && !host.inHub()) {
      const hpBefore = boss.state?.hp ?? 0;
      boss.handlePlayerSwordArc(
        hitCenterX,
        hitCenterY,
        slashRadius * 0.75,
        dmg,
        (msg) => host.toast(msg),
        () => host.onBossDefeated()
      );
      const hpAfter = boss.state?.hp ?? 0;
      if (hpAfter < hpBefore) gainManaOnSwordHit(host.run());
    }
  }

  dash(moveX: number, moveY: number): void {
    const { host, state } = this;
    if (!startDash(state, moveX, moveY)) return;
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
