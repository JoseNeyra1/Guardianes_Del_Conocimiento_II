import Phaser from 'phaser';
import { generateGameTextures } from '../game/textures';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  create(): void {
    generateGameTextures(this);
    this.scene.start('play');
  }
}
