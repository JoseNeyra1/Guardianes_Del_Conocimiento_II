import { CODEX_ENTITIES, type CodexEntity } from '../data/codexEntities';
import { SeededRng } from './prng';
import { BASIC_PUZZLE_KIND, PUZZLE_FORMATS } from './puzzles/registry';
import { MAX_NODES, MIN_NODES, type ChestTier, type PuzzleKind, type PuzzleRoomState } from './puzzles/types';

export * from './puzzles/types';
export { ACTIVE_PUZZLE_KINDS, ALL_PUZZLE_KINDS, PUZZLE_FORMATS } from './puzzles/registry';

export interface PuzzleActionResult {
  solvedNow: boolean;
  mistakeNow: boolean;
  progressText: string;
}

export function computeChestTier(mistakes: number): ChestTier {
  if (mistakes <= 0) return 'EPICO';
  if (mistakes === 1) return 'RARO';
  return 'COMUN';
}

export interface PuzzleGenOptions {
  /** Fichas para armar la sala (por defecto, las del Códice de prueba). */
  pool?: readonly CodexEntity[];
  /** Fichas de relleno si `pool` no alcanza (repaso). Por defecto, las del Códice de prueba. */
  fill?: readonly CodexEntity[];
  /** Nodos pedidos (3 a 6). Por defecto, al azar. */
  nodes?: number;
}

function uniqueById(list: readonly CodexEntity[]): CodexEntity[] {
  const seen = new Set<string>();
  return list.filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true)));
}

const CODEX_HINT = 'Abre el Códice [TAB] → Guía del Guardián: la hoja clave de esta sala dice qué es cada glifo.';

/**
 * Arma una sala de acertijo del formato `kind`.
 *
 * Regla «avisar y rellenar» (decisión del 2026-12-09): si las fichas no alcanzan, primero baja de
 * nodos (hasta 3); si aun así no alcanza, completa con las fichas de `fill`; y si tampoco, cambia a
 * Interruptores de 3. Cada intento se comprueba (`solvable`), así que nunca sale una sala sin solución.
 */
export function createPuzzleInstance(kind: PuzzleKind, seed: string, opts: PuzzleGenOptions = {}): PuzzleRoomState {
  const rng = new SeededRng(seed);
  const primary = uniqueById(opts.pool ?? CODEX_ENTITIES);
  const filled = uniqueById([...primary, ...(opts.fill ?? CODEX_ENTITIES)]);
  const wanted = Math.max(MIN_NODES, Math.min(MAX_NODES, opts.nodes ?? rng.int(MIN_NODES, MAX_NODES)));

  const attempts: { kind: PuzzleKind; pool: CodexEntity[]; fallback: boolean }[] = [
    { kind, pool: primary, fallback: false },
    { kind, pool: filled, fallback: filled.length > primary.length },
    { kind: BASIC_PUZZLE_KIND, pool: filled, fallback: true }
  ];
  for (const at of attempts) {
    const def = PUZZLE_FORMATS[at.kind];
    for (let n = wanted; n >= MIN_NODES; n--) {
      const built = def.build(rng, at.pool, n);
      if (!built) continue;
      const state: PuzzleRoomState = {
        kind: at.kind,
        seed,
        codexHint: CODEX_HINT,
        expectedSequence: [],
        pressedSequence: [],
        expectedLit: [],
        lit: built.nodes.map(() => false),
        pedestals: [],
        distractors: 0,
        solved: false,
        mistakes: 0,
        chestTier: 'EPICO',
        ...built,
        fallback: at.fallback || at.kind !== kind
      };
      if (def.solvable(state)) return state;
    }
  }
  throw new Error(`No se pudo armar una sala de acertijo (${kind}) ni con el formato básico.`);
}

/** Pulsar un interruptor (nodo `idx`). Fuera de orden: la secuencia vuelve a cero y suma un error. */
export function pressSequentialButton(state: PuzzleRoomState, idx: number): PuzzleActionResult {
  if (state.solved || state.kind !== 'INTERRUPTORES' || !state.nodes[idx]) {
    return { solvedNow: false, mistakeNow: false, progressText: '' };
  }
  const n = state.nodes.length;
  if (state.pressedSequence.includes(idx)) {
    return { solvedNow: false, mistakeNow: false, progressText: `Progreso: ${state.pressedSequence.length}/${n}` };
  }
  if (state.expectedSequence[state.pressedSequence.length] === idx) {
    state.pressedSequence.push(idx);
    if (state.pressedSequence.length === n) {
      state.solved = true;
      return { solvedNow: true, mistakeNow: false, progressText: '¡Secuencia correcta! Cofre desbloqueado.' };
    }
    return { solvedNow: false, mistakeNow: false, progressText: `Interruptor ${state.pressedSequence.length}/${n} activado` };
  }
  state.pressedSequence = [];
  state.mistakes += 1;
  state.chestTier = computeChestTier(state.mistakes);
  return {
    solvedNow: false,
    mistakeNow: true,
    progressText: `¡Orden incorrecto! Consulta el Códice [TAB]. Cofre ahora: ${state.chestTier}`
  };
}

/** Prende o apaga la antorcha del nodo `idx`. Devuelve si quedó encendida. */
export function toggleBooleanTorch(state: PuzzleRoomState, idx: number): boolean {
  if (state.solved || state.kind !== 'ANTORCHAS' || idx < 0 || idx >= state.lit.length) return false;
  state.lit[idx] = !state.lit[idx];
  return state.lit[idx];
}

/** Valida en el cofre las antorchas encendidas. */
export function validateBooleanTorches(state: PuzzleRoomState): PuzzleActionResult {
  if (state.solved || state.kind !== 'ANTORCHAS') {
    return { solvedNow: false, mistakeNow: false, progressText: '' };
  }
  if (state.lit.every((v, i) => v === state.expectedLit[i])) {
    state.solved = true;
    return { solvedNow: true, mistakeNow: false, progressText: '¡Antorchas exactas! Cofre central desbloqueado.' };
  }
  state.mistakes += 1;
  state.chestTier = computeChestTier(state.mistakes);
  return {
    solvedNow: false,
    mistakeNow: true,
    progressText: `¡Combinación errónea! Revisa el Códice [TAB]. Cofre: ${state.chestTier}`
  };
}

function pedestalsAllCorrect(state: PuzzleRoomState): boolean {
  return state.nodes.every((node, i) => state.pedestals.find((p) => p.placedOnNode === i)?.conceptId === node.entityId);
}

/**
 * Pone un pedestal en la base `idx` (o en el suelo con null) y dice si todas las bases tienen uno.
 * Si todas están llenas y son correctas, se resuelve sola.
 */
export function placePedestalOnBase(
  state: PuzzleRoomState,
  pedestalId: string,
  idx: number | null
): { allPlaced: boolean; solvedNow: boolean } {
  if (state.solved || state.kind !== 'PEDESTALES') return { allPlaced: false, solvedNow: false };
  if (idx !== null) {
    for (const p of state.pedestals) if (p.id !== pedestalId && p.placedOnNode === idx) p.placedOnNode = null;
  }
  const target = state.pedestals.find((p) => p.id === pedestalId);
  if (target) target.placedOnNode = idx;

  const allPlaced = state.nodes.every((_, i) => state.pedestals.some((p) => p.placedOnNode === i));
  if (!allPlaced) return { allPlaced: false, solvedNow: false };
  if (pedestalsAllCorrect(state)) {
    state.solved = true;
    return { allPlaced: true, solvedNow: true };
  }
  return { allPlaced: true, solvedNow: false };
}

/** Valida en el cofre los pedestales (cuando todas las bases tienen uno pero hay alguno mal). */
export function validatePairsPedestals(state: PuzzleRoomState): PuzzleActionResult {
  if (state.solved || state.kind !== 'PEDESTALES') {
    return { solvedNow: false, mistakeNow: false, progressText: '' };
  }
  const n = state.nodes.length;
  const placed = state.nodes.filter((_, i) => state.pedestals.some((p) => p.placedOnNode === i)).length;
  if (placed < n) {
    return { solvedNow: false, mistakeNow: false, progressText: `Coloca un pilar en cada base (${placed}/${n}).` };
  }
  if (pedestalsAllCorrect(state)) {
    state.solved = true;
    return { solvedNow: true, mistakeNow: false, progressText: '¡Reliquias emparejadas! Cofre desbloqueado.' };
  }
  state.mistakes += 1;
  state.chestTier = computeChestTier(state.mistakes);
  return {
    solvedNow: false,
    mistakeNow: true,
    progressText: `¡Hay reliquias en la base equivocada! Consulta el Códice [TAB]. Cofre: ${state.chestTier}`
  };
}
