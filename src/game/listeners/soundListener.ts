import type { EventBus, GameEventMap } from '../gameEvents';
import { sfx } from '../soundFx';

/** Sonidos que acompañan a un hecho del juego (los de la interfaz se quedan donde están). */
export function installSoundListener(bus: EventBus<GameEventMap>): Array<() => void> {
  return [
    bus.on('level-up', () => sfx.levelUp()),
    bus.on('skill-cast', () => sfx.skillCast()),
    bus.on('player-damaged', () => sfx.playerHurt()),
    bus.on('shield-block', (e) => (e.perfect ? sfx.shieldPerfect() : sfx.shieldBlock())),
    bus.on('consumable-used', (e) => {
      if (e.kind === 'potion') sfx.heal();
    }),
    bus.on('chest-opened', () => sfx.coin()),
    bus.on('puzzle-solved', () => sfx.coin()),
    bus.on('room-cleared', () => sfx.puzzleSolved())
  ];
}
