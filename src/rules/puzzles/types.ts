import type { CodexEntity } from '../../data/codexEntities';
import type { SeededRng } from '../prng';

/**
 * v0.22.0: TIPOS DE LAS SALAS DE ACERTIJO MODULARES.
 *
 * Una sala tiene N nodos (3 a 6) alrededor del cofre. Cada nodo muestra una ficha del Códice.
 * El estado es datos planos: viaja tal cual en la foto de la partida (`dun`).
 */

/** Formatos de sala. 0.22.0 trae los 3 de siempre en el molde nuevo; 0.22.1–0.22.3 suman los demás (9 en total). */
export type PuzzleKind =
  | 'INTERRUPTORES'
  | 'ANTORCHAS'
  | 'PEDESTALES'
  | 'ALTAR'
  | 'NAZCA'
  | 'BALANZAS'
  | 'MURO'
  | 'HACES'
  | 'INTIHUATANA';

export type ChestTier = 'EPICO' | 'RARO' | 'COMUN';

export const MIN_NODES = 3;
export const MAX_NODES = 6;
export const NODE_LABELS = ['I', 'II', 'III', 'IV', 'V', 'VI'] as const;

/** Lo que la sala necesita saber de una ficha (copia: la sala no depende de la lista original). */
export interface PuzzleNodeView {
  entityId: string;
  symbol: string;
  name: string;
  shortName: string;
  color: string;
  colorHex: number;
  yearLabel: string;
  relicName: string;
  relicIcon: string;
}

export interface MovablePedestalState {
  id: string;
  conceptId: string;
  relicName: string;
  relicIcon: string;
  /** Índice del nodo (base) donde está encajado, o null. */
  placedOnNode: number | null;
  floorX?: number;
  floorY?: number;
  /** MURO (v0.22.2): la tablilla ya está encajada en la inscripción (no se ve ni se agarra). */
  used?: boolean;
}

/** v0.22.2: inscripción del Muro del Cronista. `parts` son los textos entre huecos (K + 1). */
export interface CronistaWall {
  parts: string[];
  /** Id de la tablilla que va en cada hueco, en orden. */
  answers: string[];
  /** Huecos ya completados (se llenan en orden). */
  filled: number;
  /** Texto que se ve después de la frase (pista, no es hueco). */
  hint: string;
}

/** v0.22.1: una baldosa del tablero de Nazca. `ok`: cumple la regla (forma parte del camino). */
export interface NazcaCell {
  entityId: string | null;
  symbol: string;
  color: string;
  ok: boolean;
}

/** v0.22.1: tablero de Nazca (lado × lado baldosas, índice = fila × lado + columna). */
export interface NazcaBoard {
  size: number;
  cells: NazcaCell[];
  start: number;
  end: number;
  /** Un camino válido (el generado). Hay que pisar todas las baldosas `ok`; otro orden también vale. */
  path: number[];
}

/** v0.22.3: espejo de los Haces de luz. Un golpe o [E] lo gira 90° (de `/` a `\\` y al revés). */
export type BeamMirror = '/' | '\\';

/** v0.22.3: una celda del tablero de los Haces de luz (índice = fila × lado + columna). */
export interface BeamCell {
  t: 'empty' | 'block' | 'mirror' | 'prism';
  /** Espejo: cómo está girado ahora. */
  mirror?: BeamMirror;
  /** Prisma: la ficha que muestra y si el haz debe atravesarlo (`ok`) o no. */
  entityId?: string;
  symbol?: string;
  color?: string;
  ok?: boolean;
}

/** v0.22.3: entrada o salida del haz: arriba (N) o abajo (S) del tablero, en la columna `col`. */
export interface BeamPort {
  side: 'N' | 'S';
  col: number;
}

/** v0.22.3: tablero de los Haces de luz. */
export interface BeamBoard {
  size: number;
  cells: BeamCell[];
  emitter: BeamPort;
  receptor: BeamPort;
  /** Giro de cada espejo en la solución generada (null en las celdas sin espejo). */
  solution: (BeamMirror | null)[];
}

/** v0.22.3: un anillo del Intihuatana (del centro hacia fuera). */
export interface IntiRing {
  /** Qué columna del Códice muestra (Cultura, Periodo, Año, Reliquia). */
  field: string;
  options: string[];
  /** Opción correcta (la de la ficha que pide la nota). */
  answer: number;
  /** Opción que está ahora sobre la franja dorada. */
  pos: number;
}

export interface PuzzleRoomState {
  kind: PuzzleKind;
  seed: string;
  noteTitle: string;
  noteText: string;
  codexHint: string;
  /** Un elemento por nodo; el índice es el nodo (I = 0). */
  nodes: PuzzleNodeView[];
  // INTERRUPTORES: índices de nodo en el orden pedido y los ya pulsados
  expectedSequence: number[];
  pressedSequence: number[];
  // ANTORCHAS: qué nodos deben quedar encendidos y cuáles lo están
  expectedLit: boolean[];
  lit: boolean[];
  criterionId?: string;
  // PEDESTALES: reliquias que se cargan (las de más son distractores)
  pedestals: MovablePedestalState[];
  // ALTAR (v0.22.1): estatuas rotas; `expectedLit` dice cuáles deben quedar en pie. Una sola oportunidad
  broken: boolean[];
  /** ALTAR: se rompió una que debía quedar (el cofre se abre, pero empobrecido). */
  failed: boolean;
  // BALANZAS (v0.22.2): altar de cada pieza (índice de nodo) o null si es distractora
  binOf: Record<string, number | null>;
  // MURO (v0.22.2): la inscripción con huecos
  wall?: CronistaWall;
  // HACES (v0.22.3): el tablero de espejos y prismas
  beam?: BeamBoard;
  // INTIHUATANA (v0.22.3): los anillos
  rings?: IntiRing[];
  // NAZCA (v0.22.1): el tablero, la estela pisada y quién la va trazando
  board?: NazcaBoard;
  trail: number[];
  trailBy: string | null;
  /** Opciones de más (M − K): reliquias sobrantes en PEDESTALES, antorchas que no van en ANTORCHAS. */
  distractors: number;
  /** Regla «avisar y rellenar»: se completó con otras fichas o se cambió a un formato básico. */
  fallback: boolean;
  solved: boolean;
  mistakes: number;
  chestTier: ChestTier;
}

/** Lo que arma cada formato (el resto del estado lo completa `createPuzzleInstance`). */
export type PuzzleBuild = Pick<PuzzleRoomState, 'noteTitle' | 'noteText' | 'nodes'> &
  Partial<Pick<PuzzleRoomState, 'expectedSequence' | 'expectedLit' | 'criterionId' | 'pedestals' | 'distractors' | 'board' | 'binOf' | 'wall' | 'beam' | 'rings'>>;

export interface PuzzleFormatDef {
  kind: PuzzleKind;
  /** Nombre que se ve en la sala. */
  title: string;
  /** Hoja clave del Códice que ayuda a resolverlo. */
  keyPageId: string;
  /** ¿Admite opciones de más (M > K)? Interruptores no (siempre M = K). */
  distractors: boolean;
  /** Arma el acertijo con `n` nodos usando `pool`; null si esas fichas no alcanzan. */
  build(rng: SeededRng, pool: readonly CodexEntity[], n: number): PuzzleBuild | null;
  /** ¿Tiene solución? Se comprueba antes de colocar la sala. */
  solvable(state: PuzzleRoomState): boolean;
}

export function nodeView(e: CodexEntity): PuzzleNodeView {
  return {
    entityId: e.id,
    symbol: e.symbol,
    name: e.name,
    shortName: e.shortName,
    color: e.color,
    colorHex: e.colorHex,
    yearLabel: e.yearLabel,
    relicName: e.relicName,
    relicIcon: e.relicIcon
  };
}

/** «I–IV», «I–VI»… para los títulos de las notas. */
export function nodeRangeLabel(n: number): string {
  return `I–${NODE_LABELS[n - 1]}`;
}
