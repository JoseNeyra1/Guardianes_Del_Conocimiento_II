import Phaser from 'phaser';
import { createPlayerAnims, preloadPlayerSprite, setPlayerClass } from '../game/playerSprite';
import { chosenClass } from '../game/runContext';
import { generateGameTextures } from '../game/textures';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  preload(): void {
    // v0.9.0: solo la hoja de la clase elegida
    setPlayerClass(chosenClass());
    preloadPlayerSprite(this);
  }

  create(): void {
    generateGameTextures(this);
    createPlayerAnims(this);
    this.scene.start('play');
  }
}
