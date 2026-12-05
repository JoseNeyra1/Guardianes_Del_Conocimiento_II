import Phaser from 'phaser';
import { GAME_H, GAME_W } from './game/roomGeometry';
import { BootScene } from './scenes/BootScene';
import { HudScene } from './scenes/HudScene';
import { PlayScene } from './scenes/PlayScene';
import { initCodexModal } from './ui/codexModal';
import { initGeneratorModal } from './ui/generatorModal';
import { initGamePanel } from './ui/gamePanel';
import { runLoginFlow } from './ui/loginScreen';
import './rules/telemetry';

initCodexModal();
initGamePanel();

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

// v0.5.0: primero la pantalla de entrada (alumno o invitado); después se crea el juego
void runLoginFlow().then(() => {
  const game = new Phaser.Game(config);
  Object.assign(window, { game });

  initGeneratorModal((req) => {
    const play = game.scene.getScene('play') as PlayScene | undefined;
    if (play && game.scene.isActive('play')) {
      play.applyGeneratorConfig(req);
    }
  });
});
