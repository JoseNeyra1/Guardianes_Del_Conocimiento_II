import Phaser from 'phaser';
import type { Rarity } from '../data/balanceConfig';
import { lpcDirection, type LpcDirection } from '../rules/lpcDirection';

/**
 * Sprite del jugador hecho con capas LPC (Liberated Pixel Cup).
 * Las hojas las genera `tools/lpc/compose-knight.mjs`; los créditos están en
 * `public/lpc/CREDITS.txt` y en la pantalla de créditos (K).
 *
 * Todas las hojas (caballero, espada y escudo) tienen el mismo formato: frames
 * de 128x128 con el cuerpo centrado, así que basta con poner el mismo frame en
 * cada capa para que la espada siga la mano y el escudo el brazo.
 */
export const PLAYER_SHEET = 'player_lpc';
const FRAME = 128;
const COLUMNS = 9;
/** Filas del sheet (ver knight.json). LPC ordena: arriba, izquierda, abajo, derecha. */
const ROWS = { idle: 0, walk: 4, slash: 8 } as const;
const FRAMES = { idle: 2, walk: 9, slash: 6 } as const;
const DIRS: LpcDirection[] = ['up', 'left', 'down', 'right'];

/** Centro del torso dentro del frame de 128x128: ahí van x/y del jugador y su cuerpo físico. */
export const PLAYER_ORIGIN = { x: 0.5, y: 76 / FRAME };
export const PLAYER_BODY = { radius: 13, offsetX: 51, offsetY: 63 };
/** Frame inicial: quieto mirando hacia abajo. */
export const PLAYER_START_FRAME = (ROWS.idle + 2) * COLUMNS;

const SWORD_METAL: Record<Rarity, string> = { COMUN: 'bronze', RARO: 'steel', EPICO: 'gold' };
const SHIELD_LOOK: Record<Rarity, string> = { COMUN: 'comun', RARO: 'raro', EPICO: 'epico' };
const swordKey = (r: Rarity, side: 'bg' | 'fg') => `lpc_sword_${SWORD_METAL[r]}_${side}`;
const shieldKey = (r: Rarity, side: 'bg' | 'fg') => `lpc_shield_${SHIELD_LOOK[r]}_${side}`;

export function preloadPlayerSprite(scene: Phaser.Scene): void {
  const opts = { frameWidth: FRAME, frameHeight: FRAME };
  scene.load.spritesheet(PLAYER_SHEET, 'lpc/knight.png', opts);
  for (const side of ['bg', 'fg'] as const) {
    for (const metal of new Set(Object.values(SWORD_METAL))) {
      scene.load.spritesheet(`lpc_sword_${metal}_${side}`, `lpc/sword_${metal}_${side}.png`, opts);
    }
    for (const look of Object.values(SHIELD_LOOK)) {
      scene.load.spritesheet(`lpc_shield_${look}_${side}`, `lpc/shield_${look}_${side}.png`, opts);
    }
  }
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

export interface PlayerGear {
  /** Rareza de la espada equipada; null = sin espada visible (p. ej. Sierra lanzada). */
  sword: Rarity | null;
  /** Rareza del escudo equipado; null = sin escudo. */
  shield: Rarity | null;
}

/**
 * Capas de espada y escudo sobre el caballero. Las de detrás ("bg") van bajo el
 * cuerpo y las de delante ("fg") encima; todas copian el frame del jugador.
 */
export class PlayerGearLayers {
  private readonly shieldBg: Phaser.GameObjects.Image;
  private readonly swordBg: Phaser.GameObjects.Image;
  private readonly shieldFg: Phaser.GameObjects.Image;
  private readonly swordFg: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene, private readonly player: Phaser.Physics.Arcade.Sprite) {
    const make = (depth: number) =>
      scene.add
        .image(player.x, player.y, PLAYER_SHEET, PLAYER_START_FRAME)
        .setOrigin(player.originX, player.originY)
        .setDepth(depth)
        .setVisible(false);
    const base = player.depth;
    this.shieldBg = make(base - 0.6);
    this.swordBg = make(base - 0.3);
    this.shieldFg = make(base + 0.3);
    this.swordFg = make(base + 0.6);
  }

  update(gear: PlayerGear): void {
    const p = this.player;
    const frame = p.frame.name;
    const sync = (img: Phaser.GameObjects.Image, key: string | null) => {
      img.setVisible(key !== null && p.visible);
      if (key === null) return;
      if (img.texture.key !== key) img.setTexture(key, frame);
      else img.setFrame(frame);
      img.setPosition(p.x, p.y).setAlpha(p.alpha);
      if (p.isTinted) img.setTint(p.tintTopLeft);
      else img.clearTint();
    };
    sync(this.swordBg, gear.sword ? swordKey(gear.sword, 'bg') : null);
    sync(this.swordFg, gear.sword ? swordKey(gear.sword, 'fg') : null);
    sync(this.shieldBg, gear.shield ? shieldKey(gear.shield, 'bg') : null);
    sync(this.shieldFg, gear.shield ? shieldKey(gear.shield, 'fg') : null);
  }
}
