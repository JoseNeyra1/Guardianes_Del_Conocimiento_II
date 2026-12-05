import Phaser from 'phaser';
import { createPlayerAnims, preloadPlayerSprite } from '../game/playerSprite';
import { generateGameTextures } from '../game/textures';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  preload(): void {
    preloadPlayerSprite(this);
  }

  create(): void {
    generateGameTextures(this);
    createPlayerAnims(this);
    this.scene.start('play');
  }
}
