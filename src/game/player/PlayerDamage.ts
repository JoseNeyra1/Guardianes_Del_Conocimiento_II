import Phaser from 'phaser';
import { BALANCE } from '../../data/balanceConfig';
import { addMana } from '../../rules/mana';
import { computeDamageTaken } from '../../rules/stats';
import { debugCheats } from '../../ui/debugPanel';
import { gameEvents } from '../gameEvents';
import type { PlayerShield } from './PlayerShield';
import { PLAYER_TIMING, isPlayerIntangible, type PlayerState } from './PlayerState';
import type { PlayerHost } from './types';

/**
 * Daño al jugador. Si se conoce el origen (srcX/srcY) el escudo puede bloquearlo dentro de su arco.
 * Orden: inmunidades → escudo (% bloqueado o bloqueo perfecto) → defensa del pipeline.
 */
export class PlayerDamage {
  constructor(
    private readonly host: PlayerHost,
    private readonly state: PlayerState,
    private readonly shield: PlayerShield
  ) {}

  /** ¿Ignora el daño ahora? (invulnerable tras un golpe, en pleno dash o durante una habilidad) */
  isImmune(): boolean {
    return isPlayerIntangible(this.state) || this.host.skills().isInvulnerable();
  }

  take(amount: number, srcX?: number, srcY?: number): void {
    const { host, state } = this;
    if (debugCheats.infiniteHp) return;
    if (this.isImmune()) return;
    const scene = host.scene;
    const player = host.sprite;
    const stats = host.stats();
    const run = host.run();

    const block = this.shield.blockFor(srcX, srcY);
    if (block.pct > 0) {
      gameEvents.emit('shield-block', { by: host.playerId, perfect: block.perfect, pct: block.pct });
      if (block.perfect) {
        host.sparks(player.x, player.y, 0xfde047, 10);
        host.toast('🛡️ ¡BLOQUEO PERFECTO!');
        // Guardia de Descarga (escudo maestro Épico): aturde a los enemigos cercanos
        if (stats.attributes.includes('GUARDIA_DE_DESCARGA')) {
          const r = BALANCE.shield.perfectStunRadius;
          const ring = scene.add.circle(player.x, player.y, 20, 0x93c5fd, 0.6).setDepth(13);
          scene.tweens.add({ targets: ring, scale: r / 20, alpha: 0, duration: 280, onComplete: () => ring.destroy() });
          const enemies = host.enemies();
          for (const e of enemies.activeEnemies) {
            if (Phaser.Math.Distance.Between(player.x, player.y, e.sprite.x, e.sprite.y) <= r) {
              enemies.stunEnemy(e, BALANCE.shield.perfectStunMs);
            }
          }
        }
        state.invulnMs = PLAYER_TIMING.perfectBlockInvulnMs;
        return;
      }
    }

    const taken = computeDamageTaken(amount, stats.defense, block.pct);
    if (taken <= 0) return;
    run.hp = Math.max(0, run.hp - taken);
    state.invulnMs = PLAYER_TIMING.hurtInvulnMs;
    gameEvents.emit('player-damaged', { by: host.playerId, amount: taken });
    scene.cameras.main.shake(150, 0.009);
    player.setTint(0xf87171);
    host.sparks(player.x, player.y, 0xef4444, 7);
    // Armadura maestra Épica: recuperas maná al recibir golpes
    if (stats.attributes.includes('MANA_AL_GOLPE')) addMana(run, 10);

    if (run.hp <= 0) {
      run.counters.deaths += 1;
      gameEvents.emit('player-downed', { by: host.playerId, floor: host.floor(), room: host.currentRoom().kind, level: run.level });
      run.hp = stats.maxHp;
      host.toast('💀 Caíste en combate — Renaciendo en la Cámara de Inicio con salud completa.');
      host.onDowned();
    }
    host.syncHud();
  }
}
