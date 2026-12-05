import Phaser from 'phaser';
import { lpcDirection, type LpcDirection } from '../rules/lpcDirection';

/**
 * Sprite del jugador hecho con capas LPC (Liberated Pixel Cup).
 * El sheet lo genera `tools/lpc/compose-knight.mjs`; los créditos están en
 * `public/assets/lpc/CREDITS.txt` y en la pantalla de créditos del panel.
 */
export const PLAYER_SHEET = 'player_lpc';
const FRAME = 64;
const COLUMNS = 9;
/** Filas del sheet (ver knight.json). LPC ordena: arriba, izquierda, abajo, derecha. */
const ROWS = { idle: 0, walk: 4, slash: 8 } as const;
const FRAMES = { idle: 2, walk: 9, slash: 6 } as const;
const DIRS: LpcDirection[] = ['up', 'left', 'down', 'right'];

/** Centro del torso dentro del frame de 64x64: ahí van x/y del jugador y su cuerpo físico. */
export const PLAYER_ORIGIN = { x: 0.5, y: 44 / FRAME };
export const PLAYER_BODY = { radius: 13, offsetX: 19, offsetY: 31 };

export function preloadPlayerSprite(scene: Phaser.Scene): void {
  scene.load.spritesheet(PLAYER_SHEET, 'assets/lpc/knight.png', { frameWidth: FRAME, frameHeight: FRAME });
}

export function createPlayerAnims(scene: Phaser.Scene): void {
  for (const [name, row] of Object.entries(ROWS) as [keyof typeof ROWS, number][]) {
    DIRS.forEach((dir, i) => {
      const start = (row + i) * COLUMNS;
      const key = `player_${name}_${dir}`;
      if (scene.anims.exists(key)) return;
      scene.anims.create({
        key,
        frames: scene.anims.generateFrameNumbers(PLAYER_SHEET, { start, end: start + FRAMES[name] - 1 }),
        frameRate: name === 'walk' ? 14 : name === 'slash' ? 26 : 2,
        repeat: name === 'slash' ? 0 : -1
      });
    });
  }
}

/** Elige la animación cada frame: el tajo termina antes de volver a caminar o quedarse quieto. */
export function updatePlayerAnim(player: Phaser.Physics.Arcade.Sprite, aimAngle: number, moving: boolean): void {
  const current = player.anims.currentAnim?.key ?? '';
  if (current.startsWith('player_slash') && player.anims.isPlaying) return;
  player.anims.play(`player_${moving ? 'walk' : 'idle'}_${lpcDirection(aimAngle)}`, true);
}

export function playPlayerSlash(player: Phaser.Physics.Arcade.Sprite, aimAngle: number): void {
  player.anims.play(`player_slash_${lpcDirection(aimAngle)}`);
}

/** Imagen fantasma (dash, embiste) con el mismo frame y anclaje que el jugador. */
export function playerGhost(scene: Phaser.Scene, player: Phaser.Physics.Arcade.Sprite): Phaser.GameObjects.Image {
  return scene.add
    .image(player.x, player.y, player.texture.key, player.frame.name)
    .setOrigin(player.originX, player.originY);
}
