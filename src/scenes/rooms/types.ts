import type Phaser from 'phaser';
import type { GridPos } from '../../data/roomTemplates';
import type { BossSystem } from '../../game/BossSystem';
import type { EnemySystem } from '../../game/EnemySystem';
import type { PuzzleRoomSystem } from '../../game/PuzzleRoomSystem';
import type { DungeonMap, DungeonRoom } from '../../rules/dungeonGenerator';
import type { RunState } from '../../rules/runState';
import type { XpGrantResult } from '../../rules/progression';
import type { SimWorld } from '../../sim/world';
import type { RoomUse } from '../../sim/room/roomUse';

/** v0.12.0: lo que dejó un cofre normal al abrirse (oro, equipo, hoja). */
export type ChestUse = Extract<RoomUse, { kind: 'chest' }>;

/**
 * Id del jugador que causa una acción. Hoy siempre es LOCAL_PLAYER; en el cooperativo
 * (v0.11) cada jugador tendrá el suyo y las salas sabrán quién pulsó [E].
 */
export type { PlayerId } from '../../sim/player/state';
import type { PlayerId } from '../../sim/player/state';
export const LOCAL_PLAYER: PlayerId = 'local';

export interface RoomHeader {
  title: string;
  subtitle: string;
}

/** Rocas, pinchos y antorchas de una sala, en celdas de la cuadrícula. */
export interface TerrainLayout {
  obstacles: GridPos[];
  hazards: GridPos[];
  torches?: GridPos[];
}

/** Sistemas de PlayScene que usan las salas complejas (todavía con Phaser; v0.9 los separa). */
export interface RoomSystems {
  enemies: EnemySystem;
  puzzles: PuzzleRoomSystem;
  boss: BossSystem;
}

/**
 * API que PlayScene ofrece a las salas. Las salas no tocan los campos privados de la
 * escena: solo usan esto. Para darles algo nuevo se agrega aquí y en `PlayScene.buildRoomCtx`.
 */
export interface RoomCtx {
  /** Solo para dibujar la vista de la sala (imágenes, textos, tweens). */
  readonly scene: Phaser.Scene;
  readonly dungeon: DungeonMap;
  readonly floor: number;
  readonly run: RunState;
  readonly systems: RoomSystems;
  /** v0.11.4: la simulación de la partida (terreno, enemigos y lógica de la sala). */
  readonly world: SimWorld;
  playerPos(id: PlayerId): { x: number; y: number };
  /** Sprite del jugador (para los sistemas que crean colisiones con él). */
  playerSprite(id: PlayerId): Phaser.Physics.Arcade.Sprite;
  /** Hacia dónde apunta el jugador (cursor o última dirección de movimiento). */
  aimAngle(id: PlayerId): number;
  /** Registra objetos de la sala para borrarlos al salir de ella. */
  addDecor(...objs: Phaser.GameObjects.GameObject[]): void;
  /** Posición de la puerta que lleva a `roomId`, si la sala actual la tiene. */
  doorTo(roomId: string): { x: number; y: number } | undefined;
  showToast(msg: string): void;
  setDoorsLocked(locked: boolean): void;
  spawnPixelSparks(x: number, y: number, color: number, count?: number): void;
  spawnDecorativeCornerPots(): void;
  /** Crea rocas (sólidas), pinchos (dañan) y antorchas animadas. */
  spawnTerrain(terrain: TerrainLayout | undefined): void;
  /** Hace que `obj` choque con las paredes de la sala mientras dure la sala. */
  collideWithWalls(obj: Phaser.GameObjects.GameObject): void;
  /** Recalcula los stats (equipo, bendiciones, hojas) y redibuja el HUD. */
  refreshStats(): void;
  syncHud(): void;
  healPlayer(id: PlayerId, amount: number): void;
  damagePlayer(id: PlayerId, amount: number, srcX?: number, srcY?: number): void;
  giveXp(amount: number, x: number, y: number): void;
  /** v0.12.0: número flotante y subida de nivel de una XP que ya dio la partida. */
  showXpGain(amount: number, grant: XpGrantResult, x: number, y: number): void;
  /**
   * v0.12.0: [E] del jugador `by`: la partida resuelve lo que tenga al alcance (cofre, santuario,
   * atril, acertijo, trampilla, piedra del Amaru) y devuelve qué pasó para dibujarlo.
   */
  interact(by: PlayerId): RoomUse | null;
  /** Aviso, eventos y HUD de un cofre normal ya abierto por la partida. */
  showChestLoot(use: ChestUse): void;
  /** Aviso si falta una hoja clave; marca con ★ en el minimapa dónde está. null si ya la tiene. */
  missingPageHint(pageId: string): string | null;
  /** Quita la ★ del minimapa si marcaba esta sala. */
  clearHintFor(roomId: string): void;
  /** true la primera vez que se pide en el piso 1 (guía de flechas al jefe). */
  takeFloorOneGuide(): boolean;
  /** Ejecuta `fn` dentro de `ms` milisegundos (se cancela si la escena se reinicia). */
  later(ms: number, fn: () => void): void;
  /** v0.11.5: cuánto va del paso anterior al actual (para dibujar interpolado). */
  simAlpha(): number;
  descendToNextFloor(): void;
  /** Nueva run desde el piso 1 con otra semilla (tras derrotar al jefe final). */
  restartRun(): void;
}

/** Contrato de un tipo de sala. Un tipo nuevo = un archivo con esto + una línea en `index.ts`. */
export interface RoomHandler {
  /** Arma la sala al entrar: objetos, colisiones y estado de las puertas. */
  setup(room: DungeonRoom, ctx: RoomCtx): void;
  /** Cada frame mientras el jugador está en la sala. */
  update?(delta: number, room: DungeonRoom, ctx: RoomCtx): void;
  /** Tecla [E] del jugador `by`. */
  onInteract?(room: DungeonRoom, ctx: RoomCtx, by: PlayerId): void;
  /** Título y subtítulo del HUD. */
  header(room: DungeonRoom, ctx: RoomCtx): RoomHeader;
  /** true mientras haya enemigos (sin regeneración pasiva de maná). Por defecto false. */
  isCombat?(room: DungeonRoom): boolean;
  /**
   * true si la sala todavía guarda su recompensa (y con ella su hoja clave).
   * Por defecto: el cofre de la sala sigue cerrado.
   */
  hasPendingReward?(room: DungeonRoom): boolean;
}
