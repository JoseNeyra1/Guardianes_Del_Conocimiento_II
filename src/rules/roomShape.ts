/**
 * v0.8.5: salas XL (como las de Isaac). Una sala XL ocupa varias celdas del mapa:
 * 2×1, 1×2, L de 3 o 2×2. Las puertas del árbol van en la celda "ancla" (la del árbol
 * original); las celdas extra se agregan en huecos vacíos. v0.17.0: una celda extra que toca
 * otra sala de combate tiene su propia puerta (`cellDoors` en la sala).
 */

export type XlShape = '2x1' | '1x2' | 'L' | '2x2';

/** Celda relativa a la celda ancla de la sala (la ancla es {0,0}). */
export interface CellOffset {
  dx: number;
  dy: number;
}

export interface RoomXl {
  shape: XlShape;
  /** Todas las celdas de la sala, ancla incluida. */
  cells: CellOffset[];
}

/** Celdas que mide una sala de un solo cuarto en baldosas. */
export const CELL_COLS = 13;
export const CELL_ROWS = 7;

const SINGLE: CellOffset[] = [{ dx: 0, dy: 0 }];

/** Formas posibles (celdas dentro de su caja, empezando en 0,0). */
export const XL_SHAPES: Record<XlShape, CellOffset[][]> = {
  '2x1': [[{ dx: 0, dy: 0 }, { dx: 1, dy: 0 }]],
  '1x2': [[{ dx: 0, dy: 0 }, { dx: 0, dy: 1 }]],
  '2x2': [
    [
      { dx: 0, dy: 0 },
      { dx: 1, dy: 0 },
      { dx: 0, dy: 1 },
      { dx: 1, dy: 1 }
    ]
  ],
  // Las 4 L posibles: el cuadrado 2×2 sin una esquina
  L: [0, 1, 2, 3].map((missing) =>
    [
      { dx: 0, dy: 0 },
      { dx: 1, dy: 0 },
      { dx: 0, dy: 1 },
      { dx: 1, dy: 1 }
    ].filter((_, i) => i !== missing)
  )
};

export function roomCells(room: { xl?: RoomXl }): CellOffset[] {
  return room.xl?.cells ?? SINGLE;
}

export interface RoomFootprint {
  /** Desplazamiento de la esquina superior izquierda de la caja respecto a la ancla (≤ 0). */
  minDx: number;
  minDy: number;
  /** Tamaño de la caja en celdas. */
  w: number;
  h: number;
}

export function roomFootprint(room: { xl?: RoomXl }): RoomFootprint {
  const cells = roomCells(room);
  const minDx = Math.min(...cells.map((c) => c.dx));
  const minDy = Math.min(...cells.map((c) => c.dy));
  const maxDx = Math.max(...cells.map((c) => c.dx));
  const maxDy = Math.max(...cells.map((c) => c.dy));
  return { minDx, minDy, w: maxDx - minDx + 1, h: maxDy - minDy + 1 };
}

/** Baldosa (col, fila) donde empieza una celda dentro de la sala (la caja empieza en 0,0). */
export function cellTileOrigin(room: { xl?: RoomXl }, cell: CellOffset): { col: number; row: number } {
  const f = roomFootprint(room);
  return { col: (cell.dx - f.minDx) * CELL_COLS, row: (cell.dy - f.minDy) * CELL_ROWS };
}

export function hasCell(room: { xl?: RoomXl }, dx: number, dy: number): boolean {
  return roomCells(room).some((c) => c.dx === dx && c.dy === dy);
}

/** Celdas absolutas del mapa que ocupa la sala (para el minimapa). */
export function roomGridCells(room: { gx: number; gy: number; xl?: RoomXl }): { gx: number; gy: number }[] {
  return roomCells(room).map((c) => ({ gx: room.gx + c.dx, gy: room.gy + c.dy }));
}
