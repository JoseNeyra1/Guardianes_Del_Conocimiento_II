import { CULTURE_GLYPHS, ROMAN_SLOTS, type GlyphConcept, type RomanSlot } from '../data/codexData';
import { SeededRng } from './prng';

export type PuzzleKind = 'SECUENCIAL' | 'BOOLEANO' | 'PARES';

export type ChestTier = 'EPICO' | 'RARO' | 'COMUN';

export interface SlotAssignment {
  slot: RomanSlot;
  concept: GlyphConcept;
}

export interface MovablePedestalState {
  id: string;
  conceptId: string;
  relicName: string;
  relicIcon: string;
  placedOnSlot: RomanSlot | null;
  floorX?: number;
  floorY?: number;
}

export interface PuzzleRoomState {
  kind: PuzzleKind;
  seed: string;
  noteTitle: string;
  noteText: string;
  codexHint: string;
  slots: Record<RomanSlot, GlyphConcept>;
  // Estado para SECUENCIAL
  expectedSequence: RomanSlot[];
  pressedSequence: RomanSlot[];
  // Estado para BOOLEANO
  expectedBoolean: Record<RomanSlot, boolean>;
  currentBoolean: Record<RomanSlot, boolean>;
  // Estado para PARES
  pedestals: MovablePedestalState[];
  // Resultado y calidad del cofre central
  solved: boolean;
  mistakes: number;
  chestTier: ChestTier;
}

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

export function createPuzzleInstance(kind: PuzzleKind, seed: string): PuzzleRoomState {
  const rng = new SeededRng(seed);
  const shuffledConcepts = rng.shuffle(CULTURE_GLYPHS);
  const slots = {
    I: shuffledConcepts[0],
    II: shuffledConcepts[1],
    III: shuffledConcepts[2],
    IV: shuffledConcepts[3]
  } as Record<RomanSlot, GlyphConcept>;

  let noteTitle = '';
  let noteText = '';
  const codexHint = 'Abre el Códice [TAB] → Cap. I "Las Cuatro Eras" para consultar qué cultura es cada glifo.';

  // 1) SECUENCIAL
  const ascending = rng.next() >= 0.35;
  const sortedSlots = [...ROMAN_SLOTS].sort((a, b) =>
    ascending ? slots[a].year - slots[b].year : slots[b].year - slots[a].year
  );

  // 2) BOOLEANO
  const boolVariant = rng.int(0, 2);
  const expectedBoolean: Record<RomanSlot, boolean> = { I: false, II: false, III: false, IV: false };
  for (const s of ROMAN_SLOTS) {
    const c = slots[s];
    if (boolVariant === 0) expectedBoolean[s] = c.region === 'COSTA';
    else if (boolVariant === 1) expectedBoolean[s] = c.region === 'SIERRA';
    else expectedBoolean[s] = c.year < 0;
  }

  // 3) PARES
  const shuffledRelics = rng.shuffle(CULTURE_GLYPHS);
  const pedestals: MovablePedestalState[] = shuffledRelics.map((c, idx) => ({
    id: `ped_${idx}_${c.id}`,
    conceptId: c.id,
    relicName: c.relicName,
    relicIcon: c.relicIcon,
    placedOnSlot: null
  }));

  if (kind === 'SECUENCIAL') {
    noteTitle = 'NOTA ANTIGUA — SECUENCIA (I, II, III, IV)';
    noteText = ascending
      ? '«Pulsa los botones en orden desde la cultura MÁS ANTIGUA hasta la MÁS RECIENTE.»'
      : '«Pulsa los botones en orden desde la cultura MÁS RECIENTE hasta la MÁS ANTIGUA.»';
  } else if (kind === 'BOOLEANO') {
    noteTitle = 'NOTA ANTIGUA — ANTORCHAS BOOLEANAS (I, II, III, IV)';
    if (boolVariant === 0) {
      noteText = '«Enciende SOLO las antorchas de culturas de la COSTA y valida en el altar central.»';
    } else if (boolVariant === 1) {
      noteText = '«Enciende SOLO las antorchas de culturas de la SIERRA y valida en el altar central.»';
    } else {
      noteText = '«Enciende SOLO las antorchas de culturas anteriores a nuestra era (a.C.) y valida en el centro.»';
    }
  } else {
    noteTitle = 'NOTA ANTIGUA — EMPAREJAR PEDESTALES (I, II, III, IV)';
    noteText = '«Acércate y pulsa [E] para agarrar cada pilar de Reliquia, y vuelve a pulsar [E] sobre la base (I–IV) de su cultura creadora.»';
  }

  return {
    kind,
    seed,
    noteTitle,
    noteText,
    codexHint,
    slots,
    expectedSequence: sortedSlots,
    pressedSequence: [],
    expectedBoolean,
    currentBoolean: { I: false, II: false, III: false, IV: false },
    pedestals,
    solved: false,
    mistakes: 0,
    chestTier: 'EPICO'
  };
}

/**
 * Procesa pulsar uno de los botones I, II, III o IV en un acertijo SECUENCIAL.
 */
export function pressSequentialButton(state: PuzzleRoomState, slot: RomanSlot): PuzzleActionResult {
  if (state.solved || state.kind !== 'SECUENCIAL') {
    return { solvedNow: false, mistakeNow: false, progressText: '' };
  }
  if (state.pressedSequence.includes(slot)) {
    return {
      solvedNow: false,
      mistakeNow: false,
      progressText: `Progreso: ${state.pressedSequence.join(' → ')}`
    };
  }

  const nextIdx = state.pressedSequence.length;
  if (state.expectedSequence[nextIdx] === slot) {
    state.pressedSequence.push(slot);
    if (state.pressedSequence.length === ROMAN_SLOTS.length) {
      state.solved = true;
      return {
        solvedNow: true,
        mistakeNow: false,
        progressText: '¡Secuencia correcta! Cofre desbloqueado.'
      };
    }
    return {
      solvedNow: false,
      mistakeNow: false,
      progressText: `Sello ${state.pressedSequence.length}/4 activado (${state.pressedSequence.join(' → ')})`
    };
  }

  // Error: reinicia secuencia y degrada el cofre
  state.pressedSequence = [];
  state.mistakes += 1;
  state.chestTier = computeChestTier(state.mistakes);
  return {
    solvedNow: false,
    mistakeNow: true,
    progressText: `¡Orden incorrecto! Consulta el Códice [TAB]. Cofre ahora: ${state.chestTier}`
  };
}

/**
 * Alterna el encendido de una antorcha en un acertijo BOOLEANO.
 */
export function toggleBooleanTorch(state: PuzzleRoomState, slot: RomanSlot): boolean {
  if (state.solved || state.kind !== 'BOOLEANO') return false;
  state.currentBoolean[slot] = !state.currentBoolean[slot];
  return state.currentBoolean[slot];
}

/**
 * Valida la combinación actual de antorchas encendidas en BOOLEANO.
 */
export function validateBooleanTorches(state: PuzzleRoomState): PuzzleActionResult {
  if (state.solved || state.kind !== 'BOOLEANO') {
    return { solvedNow: false, mistakeNow: false, progressText: '' };
  }
  const allMatch = ROMAN_SLOTS.every((s) => state.currentBoolean[s] === state.expectedBoolean[s]);
  if (allMatch) {
    state.solved = true;
    return {
      solvedNow: true,
      mistakeNow: false,
      progressText: '¡Antorchas exactas! Cofre central desbloqueado.'
    };
  }
  state.mistakes += 1;
  state.chestTier = computeChestTier(state.mistakes);
  return {
    solvedNow: false,
    mistakeNow: true,
    progressText: `¡Combinación errónea! Revisa el Códice [TAB]. Cofre: ${state.chestTier}`
  };
}

/**
 * Registra en qué base (I..IV o null) está apoyado un pedestal móvil y evalúa si los 4 pares están listos.
 */
export function placePedestalOnBase(
  state: PuzzleRoomState,
  pedestalId: string,
  slot: RomanSlot | null
): { allPlaced: boolean; solvedNow: boolean } {
  if (state.solved || state.kind !== 'PARES') {
    return { allPlaced: false, solvedNow: false };
  }
  if (slot !== null) {
    for (const p of state.pedestals) {
      if (p.id !== pedestalId && p.placedOnSlot === slot) {
        p.placedOnSlot = null;
      }
    }
  }
  const target = state.pedestals.find((p) => p.id === pedestalId);
  if (target) {
    target.placedOnSlot = slot;
  }

  const allPlaced = ROMAN_SLOTS.every((s) => state.pedestals.some((p) => p.placedOnSlot === s));
  if (!allPlaced) {
    return { allPlaced: false, solvedNow: false };
  }

  // Si los 4 están colocados y todos coinciden automáticamente, desbloquea al instante
  const allCorrect = ROMAN_SLOTS.every((s) => {
    const p = state.pedestals.find((item) => item.placedOnSlot === s);
    return p && p.conceptId === state.slots[s].id;
  });

  if (allCorrect) {
    state.solved = true;
    return { allPlaced: true, solvedNow: true };
  }
  return { allPlaced: true, solvedNow: false };
}

/**
 * Permite validar explícitamente los pedestales en el altar central si puso las 4 bases pero con error.
 */
export function validatePairsPedestals(state: PuzzleRoomState): PuzzleActionResult {
  if (state.solved || state.kind !== 'PARES') {
    return { solvedNow: false, mistakeNow: false, progressText: '' };
  }
  const placedCount = state.pedestals.filter((p) => p.placedOnSlot !== null).length;
  if (placedCount < 4) {
    return {
      solvedNow: false,
      mistakeNow: false,
      progressText: `Coloca los 4 pedestales sobre las bases I, II, III y IV (${placedCount}/4).`
    };
  }
  const allCorrect = ROMAN_SLOTS.every((s) => {
    const p = state.pedestals.find((item) => item.placedOnSlot === s);
    return p && p.conceptId === state.slots[s].id;
  });
  if (allCorrect) {
    state.solved = true;
    return {
      solvedNow: true,
      mistakeNow: false,
      progressText: '¡Reliquias emparejadas! Cofre desbloqueado.'
    };
  }
  state.mistakes += 1;
  state.chestTier = computeChestTier(state.mistakes);
  return {
    solvedNow: false,
    mistakeNow: true,
    progressText: `¡Hay pedestales en la base equivocada! Consulta el Códice [TAB]. Cofre: ${state.chestTier}`
  };
}
