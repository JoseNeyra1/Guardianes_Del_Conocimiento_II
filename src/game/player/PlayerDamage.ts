import type { SimEvent } from '../../sim/events';
import { gameEvents } from '../gameEvents';
import type { PlayerHost } from './types';

/**
 * Daño al jugador. v0.12.5: lo resuelve la partida (`applyMatchEvent`: inmunidades, escudo,
 * defensa, caída y el aturdimiento de la Guardia de Descarga) y llega como evento `playerHit`;
 * aquí van sus efectos (chispas, sacudida, avisos y los eventos del juego).
 */
export class PlayerDamage {
  constructor(private readonly host: PlayerHost) {}

  onHit(ev: Extract<SimEvent, { type: 'playerHit' }>): void {
    const { host } = this;
    const player = host.sprite;
    if (ev.blockedPct > 0) {
      gameEvents.emit('shield-block', { by: host.playerId, perfect: ev.perfect, pct: ev.blockedPct });
      if (ev.perfect) {
        host.sparks(player.x, player.y, 0xfde047, 10);
        host.toast('🛡️ ¡BLOQUEO PERFECTO!');
        return;
      }
    }
    if (ev.taken <= 0) return;
    gameEvents.emit('player-damaged', { by: host.playerId, amount: ev.taken });
    host.scene.cameras.main.shake(150, 0.009);
    player.setTint(0xf87171);
    host.sparks(player.x, player.y, 0xef4444, 7);
    if (ev.downed) {
      // La sala es en la que cayó: la partida lo lleva a la de inicio en este mismo paso
      gameEvents.emit('player-downed', { by: host.playerId, floor: host.floor(), room: host.currentRoom().kind, level: host.run().level });
      host.toast('💀 Caíste en combate — Renaciendo en la Cámara de Inicio con salud completa.');
    }
    host.syncHud();
  }
}
