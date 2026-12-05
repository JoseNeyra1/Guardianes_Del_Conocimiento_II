import { describe, expect, it } from 'vitest';
import { findChestTile, ROOM_CENTER_TILE } from '../rules/chestPlacement';

describe('findChestTile (cofre fuera de obstáculos y pinchos)', () => {
  it('usa el centro si está libre', () => {
    expect(findChestTile([])).toEqual(ROOM_CENTER_TILE);
  });

  it('si el centro tiene pinchos, se mueve una celda a la derecha', () => {
    expect(findChestTile([{ col: 6, row: 3 }])).toEqual({ col: 7, row: 3 });
  });

  it('si centro y derecha están ocupados, va a la izquierda', () => {
    expect(findChestTile([{ col: 6, row: 3 }, { col: 7, row: 3 }])).toEqual({ col: 5, row: 3 });
  });

  it('si toda la fila central está ocupada, cambia de fila sin usar los bordes', () => {
    const row = Array.from({ length: 13 }, (_, col) => ({ col, row: 3 }));
    const tile = findChestTile(row);
    expect(tile).toEqual({ col: 6, row: 2 });
  });
});
