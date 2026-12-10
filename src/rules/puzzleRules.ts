import { CODEX_ENTITIES, type CodexEntity } from '../data/codexEntities';
import { SeededRng } from './prng';
import { checkBeam } from './puzzles/haces';
import { renderWall } from './puzzles/muro';
import { isOrthogonalStep } from './puzzles/nazca';
import { BASIC_PUZZLE_KIND, PUZZLE_FORMATS } from './puzzles/registry';
import { MAX_NODES, MIN_NODES, type ChestTier, type PuzzleKind, type PuzzleRoomState } from './puzzles/types';

export * from './puzzles/types';
export { ACTIVE_PUZZLE_KINDS, ALL_PUZZLE_KINDS, PUZZLE_FORMATS } from './puzzles/registry';
export { checkBeam, traceBeam, type BeamTrace } from './puzzles/haces';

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
  /**
   * v0.25.3: contenido del profesor. El formato básico de respaldo va de 3 elementos, y si ni así
   * alcanzan las fichas de la clase, la sala sale con las culturas de prueba (nunca una sala rota).
   */
  classContent?: boolean;
}

/** v0.25.3: las opciones de sala para el contenido de una clase (o las de prueba si no hay). */
export function puzzleOptionsFor(content: { entities: readonly CodexEntity[]; review: readonly CodexEntity[] } | null): PuzzleGenOptions {
  return content ? { pool: content.entities, fill: content.review, classContent: true } : {};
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

  const attempts: { kind: PuzzleKind; pool: CodexEntity[]; fallback: boolean; maxNodes: number }[] = [
    { kind, pool: primary, fallback: false, maxNodes: wanted },
    { kind, pool: filled, fallback: filled.length > primary.length, maxNodes: wanted },
    // Con contenido de la clase, el básico es de 3 elementos (decisión «avisar y rellenar»)
    { kind: BASIC_PUZZLE_KIND, pool: filled, fallback: true, maxNodes: opts.classContent ? MIN_NODES : wanted }
  ];
  if (opts.classContent) attempts.push({ kind: BASIC_PUZZLE_KIND, pool: uniqueById(CODEX_ENTITIES), fallback: true, maxNodes: MIN_NODES });
  for (const at of attempts) {
    const def = PUZZLE_FORMATS[at.kind];
    for (let n = at.maxNodes; n >= MIN_NODES; n--) {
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
        broken: built.nodes.map(() => false),
        failed: false,
        trail: [],
        trailBy: null,
        binOf: {},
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

/**
 * v0.22.1 ALTAR: rompe la estatua `idx`. Una sola oportunidad: si debía quedar en pie, el altar
 * falla (el cofre se abre en COMÚN, empobrecido); si con esta ya no queda ninguna de las que
 * sobraban, se resuelve (ÉPICO y más botín).
 */
export function breakStatue(state: PuzzleRoomState, idx: number): PuzzleActionResult & { brokeNow: boolean } {
  const none = { solvedNow: false, mistakeNow: false, progressText: '', brokeNow: false };
  if (state.solved || state.kind !== 'ALTAR' || idx < 0 || idx >= state.broken.length || state.broken[idx]) return none;
  state.broken[idx] = true;
  if (state.expectedLit[idx]) {
    state.failed = true;
    state.solved = true;
    state.mistakes = 1;
    state.chestTier = 'COMUN';
    return {
      solvedNow: false,
      mistakeNow: true,
      brokeNow: true,
      progressText: `¡${state.nodes[idx].shortName} debía quedar en pie! Los dioses se enojan: el cofre se abre empobrecido (COMÚN).`
    };
  }
  const left = state.expectedLit.filter((keep, i) => !keep && !state.broken[i]).length;
  if (left === 0) {
    state.solved = true;
    state.chestTier = 'EPICO';
    return { solvedNow: true, mistakeNow: false, brokeNow: true, progressText: '¡Sacrificio aceptado! El cofre se abre con más botín.' };
  }
  return { solvedNow: false, mistakeNow: false, brokeNow: true, progressText: `Estatua rota. Faltan ${left}.` };
}

/** Lo que pasó al pisar una baldosa de Nazca. */
export type NazcaStepResult =
  | { kind: 'none' }
  | { kind: 'start' }
  | { kind: 'advance' }
  | { kind: 'solved' }
  /** Se borra la estela sin contar error (salir del tablero o moverse en diagonal). */
  | { kind: 'cancel'; reason: string }
  | { kind: 'mistake'; reason: string };

function nazcaMistake(state: PuzzleRoomState, reason: string): NazcaStepResult {
  state.trail = [];
  state.trailBy = null;
  state.mistakes += 1;
  state.chestTier = computeChestTier(state.mistakes);
  return { kind: 'mistake', reason };
}

/**
 * v0.22.1 NAZCA: el jugador `by` está sobre la baldosa `cell` (null: fuera del tablero).
 * Pisar la S (re)empieza la estela; solo cuenta la estela de quien la empezó.
 */
export function nazcaStep(state: PuzzleRoomState, by: string, cell: number | null): NazcaStepResult {
  const b = state.board;
  if (state.solved || state.kind !== 'NAZCA' || !b) return { kind: 'none' };
  if (cell === b.start) {
    const mine = state.trailBy === by && state.trail.length > 0;
    if (mine && state.trail.length > 1) return nazcaMistake(state, '¡Cruzaste tu propia estela!');
    if (mine) return { kind: 'none' };
    // Cualquiera que pise la S empieza (o retoma) la estela
    state.trail = [b.start];
    state.trailBy = by;
    return { kind: 'start' };
  }
  if (state.trailBy !== by || state.trail.length === 0) return { kind: 'none' };
  if (cell === null) {
    state.trail = [];
    state.trailBy = null;
    return { kind: 'cancel', reason: 'Saliste del tablero: la estela se borra. Vuelve a pisar la S.' };
  }
  const last = state.trail[state.trail.length - 1];
  if (cell === last) return { kind: 'none' };
  if (!isOrthogonalStep(last, cell, b.size)) {
    state.trail = [];
    state.trailBy = null;
    return { kind: 'cancel', reason: 'Sin diagonales: la estela se borra. Vuelve a pisar la S.' };
  }
  if (state.trail.includes(cell)) return nazcaMistake(state, '¡Cruzaste tu propia estela!');
  if (!b.cells[cell].ok) return nazcaMistake(state, `¡Esa baldosa (${b.cells[cell].symbol}) no cumple la regla!`);
  state.trail.push(cell);
  if (cell === b.end) {
    const need = b.cells.filter((c) => c.ok).length;
    if (state.trail.length < need) return nazcaMistake(state, `Llegaste a la meta sin pisar todas las baldosas (${state.trail.length}/${need}).`);
    state.solved = true;
    return { kind: 'solved' };
  }
  return { kind: 'advance' };
}

/**
 * v0.22.2 BALANZAS: pone la pieza en el altar `idx` (o en el suelo con null). Un altar admite
 * varias piezas.
 */
export function placePieceOnAltar(state: PuzzleRoomState, pieceId: string, idx: number | null): void {
  if (state.solved || state.kind !== 'BALANZAS') return;
  const p = state.pedestals.find((q) => q.id === pieceId);
  if (p) p.placedOnNode = idx;
}

/** v0.22.2 BALANZAS: valida en el cofre (cada pieza en su altar y las distractoras fuera). */
export function validateBalanzas(state: PuzzleRoomState): PuzzleActionResult {
  if (state.solved || state.kind !== 'BALANZAS') return { solvedNow: false, mistakeNow: false, progressText: '' };
  if (!state.pedestals.some((p) => p.placedOnNode !== null)) {
    return { solvedNow: false, mistakeNow: false, progressText: 'Lleva las reliquias a los altares antes de validar.' };
  }
  if (state.pedestals.every((p) => p.placedOnNode === (state.binOf[p.id] ?? null))) {
    state.solved = true;
    return { solvedNow: true, mistakeNow: false, progressText: '¡Las balanzas se equilibran! Cofre desbloqueado.' };
  }
  state.mistakes += 1;
  state.chestTier = computeChestTier(state.mistakes);
  return {
    solvedNow: false,
    mistakeNow: true,
    progressText: `¡Las balanzas se inclinan! Hay reliquias en el altar equivocado (o faltan). Cofre: ${state.chestTier}`
  };
}

/**
 * v0.22.2 MURO: encaja la tablilla en el primer hueco libre de la inscripción. Si no es la que va
 * ahí, cuenta como error (la tablilla vuelve al suelo).
 */
export function insertTablet(state: PuzzleRoomState, tabletId: string): PuzzleActionResult & { accepted: boolean } {
  const w = state.wall;
  if (state.solved || state.kind !== 'MURO' || !w) return { solvedNow: false, mistakeNow: false, progressText: '', accepted: false };
  if (w.answers[w.filled] !== tabletId) {
    state.mistakes += 1;
    state.chestTier = computeChestTier(state.mistakes);
    return {
      solvedNow: false,
      mistakeNow: true,
      accepted: false,
      progressText: `¡Esa tablilla no va en el hueco ${w.filled + 1}! Cae al suelo. Cofre: ${state.chestTier}`
    };
  }
  const tab = state.pedestals.find((p) => p.id === tabletId);
  if (tab) {
    tab.used = true;
    tab.placedOnNode = null;
  }
  w.filled += 1;
  state.noteText = wallNoteText(state);
  if (w.filled === w.answers.length) {
    state.solved = true;
    return { solvedNow: true, mistakeNow: false, accepted: true, progressText: '¡La crónica está completa! Cofre desbloqueado.' };
  }
  return { solvedNow: false, mistakeNow: false, accepted: true, progressText: `Tablilla encajada (${w.filled}/${w.answers.length}).` };
}

/** v0.22.2 MURO: la frase del pilar con lo que ya se llenó. */
export function wallSentence(state: PuzzleRoomState): string {
  const w = state.wall;
  if (!w) return '';
  const words = w.answers.map((id) => state.pedestals.find((p) => p.id === id)?.relicName ?? '');
  return renderWall(w, words);
}

/** v0.22.3 HACES: gira 90° el espejo de la celda `cell`. true si había un espejo. */
export function rotateMirror(state: PuzzleRoomState, cell: number): boolean {
  const c = state.beam?.cells[cell];
  if (state.solved || state.kind !== 'HACES' || !c || c.t !== 'mirror') return false;
  c.mirror = c.mirror === '/' ? '\\' : '/';
  return true;
}

/** v0.22.3 HACES: valida en el cofre el camino del haz. */
export function validateBeam(state: PuzzleRoomState): PuzzleActionResult {
  if (state.solved || state.kind !== 'HACES' || !state.beam) return { solvedNow: false, mistakeNow: false, progressText: '' };
  const c = checkBeam(state.beam);
  if (c.ok) {
    state.solved = true;
    return { solvedNow: true, mistakeNow: false, progressText: '¡La luz llega al receptor por los prismas correctos! Cofre desbloqueado.' };
  }
  state.mistakes += 1;
  state.chestTier = computeChestTier(state.mistakes);
  const why = !c.reached
    ? 'la luz no llega al receptor'
    : c.forbidden > 0
      ? `la luz atraviesa ${c.forbidden === 1 ? 'un prisma prohibido' : `${c.forbidden} prismas prohibidos`}`
      : `faltan ${c.missing === 1 ? '1 prisma' : `${c.missing} prismas`} por atravesar`;
  return { solvedNow: false, mistakeNow: true, progressText: `¡No es así: ${why}! Cofre: ${state.chestTier}` };
}

/** v0.22.3 INTIHUATANA: gira el anillo `ring` un paso (−1 o +1). */
export function turnRing(state: PuzzleRoomState, ring: number, delta: -1 | 1): boolean {
  const r = state.rings?.[ring];
  if (state.solved || state.kind !== 'INTIHUATANA' || !r) return false;
  r.pos = (r.pos + delta + r.options.length) % r.options.length;
  return true;
}

/** v0.22.3 INTIHUATANA: valida en el cofre la fila alineada sobre la franja dorada. */
export function validateIntihuatana(state: PuzzleRoomState): PuzzleActionResult {
  if (state.solved || state.kind !== 'INTIHUATANA' || !state.rings) return { solvedNow: false, mistakeNow: false, progressText: '' };
  const off = state.rings.filter((r) => r.pos !== r.answer).length;
  if (off === 0) {
    state.solved = true;
    return { solvedNow: true, mistakeNow: false, progressText: '¡El Intihuatana amarra al sol! Cofre desbloqueado.' };
  }
  state.mistakes += 1;
  state.chestTier = computeChestTier(state.mistakes);
  return {
    solvedNow: false,
    mistakeNow: true,
    progressText: `¡La fila no es de una sola cultura (${off === 1 ? '1 anillo fuera de lugar' : `${off} anillos fuera de lugar`})! Cofre: ${state.chestTier}`
  };
}

function wallNoteText(state: PuzzleRoomState): string {
  return `${wallSentence(state)}\n\nPista: ${state.wall?.hint ?? ''}.\n\nCarga las tablillas con [E] y encájalas en el pilar, en orden: cada una llena el primer hueco libre.`;
}
