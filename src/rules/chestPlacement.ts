import type { GridPos } from '../data/roomTemplates';
import { GRID_COLS, GRID_ROWS } from '../game/roomGeometry';

/** Celda central de la sala (13x7): ahí aparece el cofre si está libre. */
export const ROOM_CENTER_TILE: GridPos = { col: Math.floor(GRID_COLS / 2), row: Math.floor(GRID_ROWS / 2) };

/**
 * Elige la celda del cofre de recompensa: el centro si está libre; si no, la
 * celda libre más cercana, probando primero a la derecha y a la izquierda en
 * la misma fila y luego en las filas de arriba y abajo. Nunca usa el borde
 * (fila/columna 0 o última) para no tapar las puertas.
 */
export function findChestTile(blocked: GridPos[], start: GridPos = ROOM_CENTER_TILE): GridPos {
  const taken = new Set(blocked.map((p) => `${p.col},${p.row}`));
  const free = (c: number, r: number) =>
    c > 0 && c < GRID_COLS - 1 && r > 0 && r < GRID_ROWS - 1 && !taken.has(`${c},${r}`);

  for (let dr = 0; dr < GRID_ROWS; dr++) {
    for (const r of dr === 0 ? [start.row] : [start.row - dr, start.row + dr]) {
      for (let dc = 0; dc < GRID_COLS; dc++) {
        for (const c of dc === 0 ? [start.col] : [start.col + dc, start.col - dc]) {
          if (free(c, r)) return { col: c, row: r };
        }
      }
    }
  }
  return start;
}
