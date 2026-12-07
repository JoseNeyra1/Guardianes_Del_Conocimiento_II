import { ROOM_INNER_H, ROOM_INNER_W, ROOM_INNER_X, ROOM_INNER_Y, GAME_H } from '../sim/room/layout';

/** v0.11.4: las medidas viven en `sim/room/layout.ts` (sin Phaser); aquí se reexportan. */
export * from '../sim/room/layout';

/**
 * v0.8.5: medidas de la sala actual. Las salas XL son más grandes que la pantalla; las de una
 * celda usan las medidas de siempre (ROOM_INNER_*). PlayScene las cambia al entrar a cada sala.
 * La esquina superior izquierda no cambia: las XL crecen hacia la derecha y hacia abajo.
 */
export const ROOM_BOUNDS = { x: ROOM_INNER_X, y: ROOM_INNER_Y, w: ROOM_INNER_W, h: ROOM_INNER_H };

/** Ajusta ROOM_BOUNDS a una caja de `cellsW × cellsH` celdas. */
export function setRoomBounds(cellsW: number, cellsH: number): void {
  ROOM_BOUNDS.w = ROOM_INNER_W * cellsW;
  ROOM_BOUNDS.h = ROOM_INNER_H * cellsH;
}

/** Tamaño del mundo (lo que la cámara puede recorrer) para la sala actual. */
export function worldSize(): { w: number; h: number } {
  return {
    w: ROOM_BOUNDS.x * 2 + ROOM_BOUNDS.w,
    h: ROOM_BOUNDS.y + ROOM_BOUNDS.h + (GAME_H - ROOM_INNER_Y - ROOM_INNER_H)
  };
}
