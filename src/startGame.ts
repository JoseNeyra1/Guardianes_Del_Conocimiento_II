import Phaser from 'phaser';
import { GAME_H, GAME_W } from './game/roomGeometry';
import { BootScene } from './scenes/BootScene';
import { HudScene } from './scenes/HudScene';
import { PlayScene } from './scenes/PlayScene';
import { initGeneratorModal } from './ui/generatorModal';
import { initDebugPanel } from './ui/debugPanel';

/**
 * v0.6.0 (optimización): Phaser y las escenas viven en este módulo, que `main.ts`
 * carga con import() dinámico. Así la pantalla de entrada aparece sin esperar a
 * descargar y ejecutar el motor del juego.
 */
const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game-container',
  width: GAME_W,
  height: GAME_H,
  pixelArt: true,
  roundPixels: true,
  backgroundColor: '#0e0a12',
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH
  },
  physics: {
    default: 'arcade',
    arcade: {
      gravity: { x: 0, y: 0 },
      debug: false
    }
  },
  scene: [BootScene, PlayScene, HudScene]
};

export function startGame(): void {
  const game = new Phaser.Game(config);
  Object.assign(window, { game });

  initGeneratorModal((req) => {
    const play = game.scene.getScene('play') as PlayScene | undefined;
    if (play && game.scene.isActive('play')) {
      play.applyGeneratorConfig(req);
    }
  });

  const withPlay = (fn: (play: PlayScene) => void) => () => {
    const play = game.scene.getScene('play') as PlayScene | undefined;
    if (play && game.scene.isActive('play')) fn(play);
  };
  initDebugPanel({
    killAll: withPlay((p) => p.debugKillAll()),
    openDoors: withPlay((p) => p.debugOpenDoors()),
    nextFloor: withPlay((p) => p.debugNextFloor()),
    combatRoom: withPlay((p) => p.debugCombatRoom()),
    bossRoom: withPlay((p) => p.debugBossRoom()),
    codexPages: withPlay((p) => p.debugCodexPages()),
    puzzleRoom: withPlay((p) => p.debugPuzzleRoom()),
    lowHp: (all) => withPlay((p) => p.debugLowHp(all))()
  });
}
