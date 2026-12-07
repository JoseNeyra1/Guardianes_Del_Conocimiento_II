import type Phaser from 'phaser';
import type { DungeonMap, DungeonRoom } from '../../rules/dungeonGenerator';
import type { RunState } from '../../rules/runState';
import type { ChestKind } from '../../rules/economy';

/**
 * Id del jugador que causa una acción. Hoy siempre es LOCAL_PLAYER; en el cooperativo
 * (v0.11) cada jugador tendrá el suyo y las salas sabrán quién pulsó [E].
 */
export type PlayerId = string;
export const LOCAL_PLAYER: PlayerId = 'local';

export interface RoomHeader {
  title: string;
  subtitle: string;
}

/**
 * API que PlayScene ofrece a las salas. Las salas no tocan los campos privados de la
 * escena: solo usan esto. Para darles algo nuevo se agrega aquí y en `PlayScene.roomCtx`.
 */
export interface RoomCtx {
  /** Solo para dibujar la vista de la sala (imágenes, textos, tweens). */
  readonly scene: Phaser.Scene;
  readonly dungeon: DungeonMap;
  readonly floor: number;
  readonly run: RunState;
  playerPos(id: PlayerId): { x: number; y: number };
  /** Registra objetos de la sala para borrarlos al salir de ella. */
  addDecor(...objs: Phaser.GameObjects.GameObject[]): void;
  /** Posición de la puerta que lleva a `roomId`, si la sala actual la tiene. */
  doorTo(roomId: string): { x: number; y: number } | undefined;
  showToast(msg: string): void;
  setDoorsLocked(locked: boolean): void;
  spawnPixelSparks(x: number, y: number, color: number, count?: number): void;
  spawnDecorativeCornerPots(): void;
  spawnInteriorProps(room: DungeonRoom): void;
  /** Recalcula los stats (equipo, bendiciones, hojas) y redibuja el HUD. */
  refreshStats(): void;
  syncHud(): void;
  healPlayer(id: PlayerId, amount: number): void;
  openNormalChest(kind: ChestKind, room: DungeonRoom): void;
  /** Quita la ★ del minimapa si marcaba esta sala. */
  clearHintFor(roomId: string): void;
  /** true la primera vez que se pide en el piso 1 (guía de flechas al jefe). */
  takeFloorOneGuide(): boolean;
  /** Salas que todavía viven en PlayScene (COMBAT, PUZZLE, BOSS) hasta la fase 3. */
  readonly legacy: {
    setup(room: DungeonRoom): void;
    interact(room: DungeonRoom): void;
  };
}

/** Contrato de un tipo de sala. Un tipo nuevo = un archivo con esto + una línea en `index.ts`. */
export interface RoomHandler {
  /** Arma la sala al entrar: objetos, colisiones y estado de las puertas. */
  setup(room: DungeonRoom, ctx: RoomCtx): void;
  /** Tecla [E] del jugador `by`. */
  onInteract?(room: DungeonRoom, ctx: RoomCtx, by: PlayerId): void;
  /** Título y subtítulo del HUD. */
  header(room: DungeonRoom, ctx: RoomCtx): RoomHeader;
}
