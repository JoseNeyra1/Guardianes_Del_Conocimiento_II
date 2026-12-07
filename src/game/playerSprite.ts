import Phaser from 'phaser';
import type { Rarity } from '../data/balanceConfig';
import { CLASS_BY_ID, DEFAULT_CLASS, type ClassId } from '../data/classCatalog';
import { lpcDirection, type LpcDirection } from '../rules/lpcDirection';

/**
 * Sprite del jugador hecho con capas LPC (Liberated Pixel Cup).
 * Las hojas las genera `tools/lpc/compose-knight.mjs`; los créditos están en
 * `public/lpc/CREDITS.txt` y en la pantalla de créditos.
 *
 * Todas las hojas (caballero, espada y escudo) tienen el mismo formato: frames
 * de 128x128 con el cuerpo centrado, así que basta con poner el mismo frame en
 * cada capa para que la espada siga la mano y el escudo el brazo.
 */
export const PLAYER_SHEET = 'player_lpc';

/**
 * v0.9.0: hoja y animaciones de la clase en juego. Solo se carga la hoja de la clase
 * elegida (cada una ocupa ~7,7 MB de memoria de vídeo). Las filas son las mismas en todas
 * las clases (quieto 0, caminar 4, ataque 8); cambia el número de cuadros del ataque.
 */
let activeClass: ClassId = DEFAULT_CLASS;
const sheetOf = (c: ClassId) => CLASS_BY_ID[c].sheet;

export function setPlayerClass(classId: ClassId): void {
  activeClass = classId;
}

/** Clave de la textura del jugador según la clase (por defecto, la activa). */
export function playerSheetKey(classId: ClassId = activeClass): string {
  return sheetOf(classId).key;
}
const FRAME = 128;
const COLUMNS = 9;
/** Filas del sheet (ver knight.json). LPC ordena: arriba, izquierda, abajo, derecha. */
const ROWS = { idle: 0, walk: 4, slash: 8 } as const;
const FRAMES = { idle: 2, walk: 9 } as const;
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

const SHEET_OPTS = { frameWidth: FRAME, frameHeight: FRAME };
/** `lpc_sword_bronze_bg` → `lpc/sword_bronze_bg.png` */
const gearUrl = (key: string) => `${key.replace(/^lpc_/, 'lpc/')}.png`;

/**
 * v0.6.0 (optimización): cada hoja ocupa ~7,7 MB de memoria de vídeo. Al arrancar
 * solo se cargan el caballero y la espada inicial (bronce); el resto de espadas y
 * escudos se cargan la primera vez que se equipan (ver PlayerGearLayers).
 */
export function preloadPlayerSprite(scene: Phaser.Scene, classId: ClassId = activeClass): void {
  const sheet = sheetOf(classId);
  scene.load.spritesheet(sheet.key, sheet.url, SHEET_OPTS);
  // La espada inicial solo la lleva el caballero
  if (!CLASS_BY_ID[classId].usesShield) return;
  for (const side of ['bg', 'fg'] as const) {
    const key = swordKey('COMUN', side);
    scene.load.spritesheet(key, gearUrl(key), SHEET_OPTS);
  }
}

export function createPlayerAnims(scene: Phaser.Scene, classId: ClassId = activeClass): void {
  const sheet = sheetOf(classId);
  const frames = { ...FRAMES, slash: sheet.attackFrames };
  for (const [name, row] of Object.entries(ROWS) as [keyof typeof ROWS, number][]) {
    DIRS.forEach((dir, i) => {
      const start = (row + i) * COLUMNS;
      const key = `${sheet.animPrefix}_${name}_${dir}`;
      if (scene.anims.exists(key)) return;
      scene.anims.create({
        key,
        frames: scene.anims.generateFrameNumbers(sheet.key, { start, end: start + frames[name] - 1 }),
        frameRate: name === 'walk' ? 14 : name === 'slash' ? sheet.attackFrameRate : 2,
        repeat: name === 'slash' ? 0 : -1
      });
    });
  }
}

/** Elige la animación cada frame: el ataque termina antes de volver a caminar o quedarse quieto. */
export function updatePlayerAnim(player: Phaser.Physics.Arcade.Sprite, aimAngle: number, moving: boolean, classId: ClassId = activeClass): void {
  const prefix = sheetOf(classId).animPrefix;
  const current = player.anims.currentAnim?.key ?? '';
  if (current.startsWith(`${prefix}_slash`) && player.anims.isPlaying) return;
  player.anims.play(`${prefix}_${moving ? 'walk' : 'idle'}_${lpcDirection(aimAngle)}`, true);
}

/** Animación de ataque (tajo del caballero, disparo del pistolero). */
export function playPlayerSlash(player: Phaser.Physics.Arcade.Sprite, aimAngle: number, classId: ClassId = activeClass): void {
  player.anims.play(`${sheetOf(classId).animPrefix}_slash_${lpcDirection(aimAngle)}`);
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

  /** Hojas ya pedidas al cargador (para no pedirlas dos veces). */
  private readonly requested = new Set<string>();

  constructor(private readonly scene: Phaser.Scene, private readonly player: Phaser.Physics.Arcade.Sprite) {
    const make = (depth: number) =>
      scene.add
        .image(player.x, player.y, player.texture.key, PLAYER_START_FRAME)
        .setOrigin(player.originX, player.originY)
        .setDepth(depth)
        .setVisible(false);
    const base = player.depth;
    this.shieldBg = make(base - 0.6);
    this.swordBg = make(base - 0.3);
    this.shieldFg = make(base + 0.3);
    this.swordFg = make(base + 0.6);
  }

  /** true si la hoja ya está cargada; si no, la pide (la capa se ve en cuanto llegue). */
  private ensureLoaded(key: string): boolean {
    if (this.scene.textures.exists(key)) return true;
    if (!this.requested.has(key)) {
      this.requested.add(key);
      this.scene.load.spritesheet(key, gearUrl(key), SHEET_OPTS);
      // Si falla la descarga no se reintenta cada frame: la capa simplemente no se ve.
      if (!this.scene.load.isLoading()) this.scene.load.start();
    }
    return false;
  }

  /** v0.13.5: borra las capas (el compañero se fue de la partida). */
  destroy(): void {
    for (const img of [this.shieldBg, this.swordBg, this.shieldFg, this.swordFg]) img.destroy();
  }

  update(gear: PlayerGear): void {
    const p = this.player;
    const frame = p.frame.name;
    const sync = (img: Phaser.GameObjects.Image, wanted: string | null) => {
      const key = wanted !== null && this.ensureLoaded(wanted) ? wanted : null;
      img.setVisible(key !== null && p.visible);
      if (key === null) return;
      // v0.6.0: solo cambiar textura/frame cuando de verdad cambian
      if (img.texture.key !== key) img.setTexture(key, frame);
      else if (img.frame.name !== frame) img.setFrame(frame);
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
