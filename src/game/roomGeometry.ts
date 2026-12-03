import type { RomanSlot } from '../data/codexData';

export const GAME_W = 1200;
export const GAME_H = 760;

export const TILE_SIZE = 64;
export const GRID_COLS = 13;
export const GRID_ROWS = 7;

export const ROOM_INNER_W = GRID_COLS * TILE_SIZE; // 832
export const ROOM_INNER_H = GRID_ROWS * TILE_SIZE; // 448
export const ROOM_INNER_X = Math.floor((GAME_W - ROOM_INNER_W) / 2); // 184
export const ROOM_INNER_Y = 176;

export const ROOM_CENTER_X = ROOM_INNER_X + ROOM_INNER_W / 2; // 600
export const ROOM_CENTER_Y = ROOM_INNER_Y + ROOM_INNER_H / 2; // 400

export function tileToWorld(col: number, row: number): { x: number; y: number } {
  return {
    x: ROOM_INNER_X + col * TILE_SIZE + TILE_SIZE / 2,
    y: ROOM_INNER_Y + row * TILE_SIZE + TILE_SIZE / 2
  };
}

/**
 * Posiciones de los 4 espacios (I, II, III, IV) en las esquinas alrededor del centro,
 * tal como aparece en la imagen de referencia "cuarto de acertijo.png":
 *   [ I ]          [ II ]
 *         [COFRE]
 *   [III]          [ IV ]
 */
export function getRomanSlotWorldPos(slot: RomanSlot): { x: number; y: number } {
  switch (slot) {
    case 'I':
      return tileToWorld(2, 1);
    case 'II':
      return tileToWorld(10, 1);
    case 'III':
      return tileToWorld(2, 5);
    case 'IV':
      return tileToWorld(10, 5);
  }
}
