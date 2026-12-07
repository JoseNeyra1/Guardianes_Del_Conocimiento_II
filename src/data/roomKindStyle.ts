import type { MinimapIcon, RoomKind } from '../rules/dungeonGenerator';

/** Adorno que se dibuja sobre el marco de la puerta (ver `DOOR_ORNAMENTS` en `game/textures.ts`). */
export type DoorOrnament = 'BOSS' | 'TREASURE' | 'PUZZLE' | 'SANCTUARY' | 'SECRET';

/** Puerta especial de un tipo de sala. Texturas: `door_<id>_open` y `door_<id>_closed`. */
export interface DoorStyle {
  id: string;
  /** Piedra del marco (color medio y brillo). */
  stoneMid: string;
  stoneHi: string;
  /** Borde interior con la puerta abierta y cerrada. */
  trimOpen: string;
  trimClosed: string;
  ornament: DoorOrnament;
  /** false: no tiene versión cerrada y usa la puerta normal cerrada (la Sala Secreta). */
  hasClosed: boolean;
  /**
   * Si dos salas vecinas tienen puerta especial, gana la de mayor prioridad
   * (el jefe se ve desde todas sus vecinas).
   */
  priority: number;
}

export interface RoomKindStyle {
  /** Ícono del minimapa. */
  icon: MinimapIcon;
  /** Color del borde de la sala en el minimapa. */
  minimapColor: number;
  /** null: puerta de piedra normal. */
  door: DoorStyle | null;
  /**
   * v0.14.2: suelo propio (texturas `floor_<key>_0..variants-1`). null: las losas del bioma.
   * Antes era una cadena de `room.kind === ...` en PlayScene.
   */
  floor: { key: string; variants: number } | null;
}

/** Puerta de piedra normal (salas sin puerta especial). */
export const DEFAULT_DOOR = { stoneMid: '#574437', stoneHi: '#a88b73', trimOpen: '#b4824c', trimClosed: '#b45309' };

/**
 * v0.8.4: el aspecto de cada tipo de sala en un solo lugar. Al ser `Record<RoomKind, …>`,
 * TypeScript da error si un tipo de sala nuevo no tiene su fila.
 */
export const ROOM_KIND_STYLE: Record<RoomKind, RoomKindStyle> = {
  START: { icon: 'CASA', minimapColor: 0xcbd5e1, door: null, floor: null },
  COMBAT: { icon: 'NONE', minimapColor: 0xcbd5e1, door: null, floor: null },
  BOSS: {
    icon: 'CRANEO',
    minimapColor: 0xf43f5e,
    door: { id: 'boss', stoneMid: '#3d1c26', stoneHi: '#fda4af', trimOpen: '#e11d48', trimClosed: '#f43f5e', ornament: 'BOSS', hasClosed: true, priority: 50 },
    floor: { key: 'boss', variants: 2 }
  },
  SECRET: {
    icon: 'SECRETO',
    minimapColor: 0xc084fc,
    door: { id: 'secret', stoneMid: '#241b29', stoneHi: '#eab308', trimOpen: '#785964', trimClosed: '#785964', ornament: 'SECRET', hasClosed: false, priority: 40 },
    floor: { key: 'secret', variants: 2 }
  },
  CHEST: {
    icon: 'COFRE',
    minimapColor: 0xf59e0b,
    door: { id: 'treasure', stoneMid: '#6b4f2c', stoneHi: '#fde047', trimOpen: '#f59e0b', trimClosed: '#d97706', ornament: 'TREASURE', hasClosed: true, priority: 30 },
    floor: null
  },
  PUZZLE: {
    icon: 'INTERROGACION',
    minimapColor: 0x38bdf8,
    door: { id: 'puzzle', stoneMid: '#24384d', stoneHi: '#7dd3fc', trimOpen: '#0ea5e9', trimClosed: '#0284c7', ornament: 'PUZZLE', hasClosed: true, priority: 20 },
    floor: { key: 'puzzle', variants: 2 }
  },
  SANCTUARY: {
    icon: 'SANTUARIO',
    minimapColor: 0x4ade80,
    door: { id: 'sanctuary', stoneMid: '#1f4033', stoneHi: '#86efac', trimOpen: '#10b981', trimClosed: '#059669', ornament: 'SANCTUARY', hasClosed: true, priority: 10 },
    floor: { key: 'sanctuary', variants: 2 }
  }
};

/**
 * Textura de la puerta entre la sala actual y su vecina: la puerta especial de mayor
 * prioridad entre las dos, o la normal.
 */
export function doorTextureKey(current: RoomKind, neighbor: RoomKind, locked: boolean): string {
  const a = ROOM_KIND_STYLE[current].door;
  const b = ROOM_KIND_STYLE[neighbor].door;
  const door = a && b ? (a.priority >= b.priority ? a : b) : (a ?? b);
  if (!door || (locked && !door.hasClosed)) return locked ? 'door_closed' : 'door_open';
  return `door_${door.id}_${locked ? 'closed' : 'open'}`;
}
