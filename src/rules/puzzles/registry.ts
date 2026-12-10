import { ALTAR } from './altar';
import { ANTORCHAS } from './antorchas';
import { BALANZAS } from './balanzas';
import { HACES } from './haces';
import { INTERRUPTORES } from './interruptores';
import { INTIHUATANA } from './intihuatana';
import { MURO } from './muro';
import { NAZCA } from './nazca';
import { PEDESTALES } from './pedestales';
import type { PuzzleFormatDef, PuzzleKind } from './types';

/**
 * v0.22.0: REGISTRO DE FORMATOS DE SALA. Cada formato dice cómo se arma, cómo se comprueba que
 * tiene solución y qué hoja clave usa. La simulación (`sim/room/puzzle.ts`) y la vista
 * (`game/PuzzleRoomSystem.ts`) resuelven las acciones y el dibujo de cada uno.
 */
export const PUZZLE_FORMATS: Record<PuzzleKind, PuzzleFormatDef> = {
  INTERRUPTORES,
  ANTORCHAS,
  PEDESTALES,
  ALTAR,
  NAZCA,
  BALANZAS,
  MURO,
  HACES,
  INTIHUATANA
};

/** Todos los formatos. */
export const ALL_PUZZLE_KINDS = Object.keys(PUZZLE_FORMATS) as PuzzleKind[];

/** Formatos que el generador sortea en las partidas normales (v0.22.3: los 9). */
export const ACTIVE_PUZZLE_KINDS: PuzzleKind[] = ALL_PUZZLE_KINDS;

/** Formato básico al que se baja si las fichas no alcanzan para el pedido. */
export const BASIC_PUZZLE_KIND: PuzzleKind = 'INTERRUPTORES';
