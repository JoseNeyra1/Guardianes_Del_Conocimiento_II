import type { CodexEntity } from '../../data/codexEntities';
import type { SeededRng } from '../prng';

/**
 * v0.22.0: TIPOS DE LAS SALAS DE ACERTIJO MODULARES.
 *
 * Una sala tiene N nodos (3 a 6) alrededor del cofre. Cada nodo muestra una ficha del Códice.
 * El estado es datos planos: viaja tal cual en la foto de la partida (`dun`).
 */

/** Formatos de sala. 0.22.0 trae los 3 de siempre en el molde nuevo; 0.22.1–0.22.3 suman los demás. */
export type PuzzleKind = 'INTERRUPTORES' | 'ANTORCHAS' | 'PEDESTALES' | 'ALTAR' | 'NAZCA' | 'BALANZAS' | 'MURO';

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
  Partial<Pick<PuzzleRoomState, 'expectedSequence' | 'expectedLit' | 'criterionId' | 'pedestals' | 'distractors' | 'board' | 'binOf' | 'wall'>>;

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
