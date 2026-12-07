import Phaser from 'phaser';
import { createPlayerAnims, preloadPlayerSprite, setPlayerClass } from '../game/playerSprite';
import { chosenClass, chosenNet } from '../game/runContext';
import type { ClassId } from '../data/classCatalog';

/** v0.13.1: las clases que se dibujan: la propia y las de los compañeros. */
const classesInPlay = (): ClassId[] => [...new Set([chosenClass(), ...(chosenNet()?.heroes ?? []).map((h) => h.classId)])];
import { generateGameTextures } from '../game/textures';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  preload(): void {
    // v0.9.0: solo la hoja de la clase elegida
    setPlayerClass(chosenClass());
    for (const c of classesInPlay()) preloadPlayerSprite(this, c);
  }

  create(): void {
    generateGameTextures(this);
    for (const c of classesInPlay()) createPlayerAnims(this, c);
    this.scene.start('play');
  }
}
