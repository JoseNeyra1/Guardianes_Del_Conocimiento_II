import { CULTURE_GLYPHS, ROMAN_SLOTS, type GlyphConcept, type RomanSlot } from '../data/codexData';
import { BALANCE } from '../data/balanceConfig';
import { enterBossVulnerable, failBossMinigame, type BossState } from './bossRules';
import type { SeededRng } from './prng';

/**
 * JEFE FINAL — "Amaru, Devorador de Eras" (Piso IV).
 * 5 umbrales, cada uno con su propio minijuego (Plan v0.6, T9.3–T9.7). Reglas puras.
 */

export type FinalMinigameKind =
  | 'FINAL_TOTEMS'
  | 'FINAL_QUADRANTS'
  | 'FINAL_ORBS_PILLARS'
  | 'FINAL_POLARITY'
  | 'FINAL_STONE';

export const FINAL_MINIGAME_PLAN: FinalMinigameKind[] = [
  'FINAL_TOTEMS',
  'FINAL_QUADRANTS',
  'FINAL_ORBS_PILLARS',
  'FINAL_POLARITY',
  'FINAL_STONE'
];

export type CultureCriterion = 'SIERRA' | 'COSTA' | 'AC' | 'DC';

export const CRITERION_TEXT: Record<CultureCriterion, string> = {
  SIERRA: 'de la SIERRA',
  COSTA: 'de la COSTA',
  AC: 'de la era a.C.',
  DC: 'de la era d.C.'
};

export function conceptMatches(concept: GlyphConcept, criterion: CultureCriterion): boolean {
  if (criterion === 'SIERRA') return concept.region === 'SIERRA';
  if (criterion === 'COSTA') return concept.region === 'COSTA';
  if (criterion === 'AC') return concept.year < 0;
  return concept.year > 0;
}

// ---------- 1. Tótems (selección booleana bajo fuego) ----------
export interface FinalTotem {
  slot: RomanSlot;
  concept: GlyphConcept;
  lit: boolean;
  shouldLight: boolean;
}
export interface FinalTotemsState {
  kind: 'FINAL_TOTEMS';
  prompt: string;
  criterion: CultureCriterion;
  totems: FinalTotem[];
  timeRemainingMs: number;
  totalMs: number;
}

// ---------- 2. Cuadrantes (secuencia cronológica) ----------
export interface FinalQuadrantsState {
  kind: 'FINAL_QUADRANTS';
  prompt: string;
  quadrants: { slot: RomanSlot; concept: GlyphConcept }[];
  expected: RomanSlot[];
  progress: number;
  mistakes: number;
  maxMistakes: number;
  lastSteppedSlot: RomanSlot | null;
  timeRemainingMs: number;
  totalMs: number;
}

// ---------- 3. Orbes y pilares ----------
export interface FinalRelicOrb {
  id: string;
  conceptId: string;
  relicName: string;
  relicIcon: string;
  delivered: boolean;
}
export interface FinalOrbsPillarsState {
  kind: 'FINAL_ORBS_PILLARS';
  prompt: string;
  orbs: FinalRelicOrb[];
  pillars: { slot: RomanSlot; concept: GlyphConcept }[];
  carriedOrbId: string | null;
  delivered: number;
  needed: number;
  timeRemainingMs: number;
  totalMs: number;
}

// ---------- 4. Polaridad binaria ----------
export interface FinalPolarityState {
  kind: 'FINAL_POLARITY';
  prompt: string;
  criterion: CultureCriterion;
  collected: number;
  needed: number;
  timeRemainingMs: number;
  totalMs: number;
}

// ---------- 5. Supervivencia y piedra ----------
export interface FinalStoneState {
  kind: 'FINAL_STONE';
  prompt: string;
  stage: 'SURVIVE' | 'STONES';
  surviveRemainingMs: number;
  stones: { slot: RomanSlot; concept: GlyphConcept; crumbled: boolean }[];
  correctConceptId: string;
  carryingConceptId: string | null;
  timeRemainingMs: number;
  totalMs: number;
}

export type FinalMinigameState =
  | FinalTotemsState
  | FinalQuadrantsState
  | FinalOrbsPillarsState
  | FinalPolarityState
  | FinalStoneState;

function slotsWithConcepts(rng: SeededRng): { slot: RomanSlot; concept: GlyphConcept }[] {
  const shuffled = rng.shuffle(CULTURE_GLYPHS);
  return ROMAN_SLOTS.map((slot, i) => ({ slot, concept: shuffled[i] }));
}

export function buildFinalMinigame(kind: FinalMinigameKind, rng: SeededRng): FinalMinigameState {
  if (kind === 'FINAL_TOTEMS') {
    const criterion = rng.pick<CultureCriterion>(['SIERRA', 'COSTA', 'AC', 'DC']);
    const totems = slotsWithConcepts(rng).map((s) => ({
      ...s,
      lit: false,
      shouldLight: conceptMatches(s.concept, criterion)
    }));
    return {
      kind,
      prompt: `SELLO 1/5 — Enciende [espada] SOLO los tótems de culturas ${CRITERION_TEXT[criterion]} y golpea el sello central`,
      criterion,
      totems,
      timeRemainingMs: 15000,
      totalMs: 15000
    };
  }

  if (kind === 'FINAL_QUADRANTS') {
    const quadrants = slotsWithConcepts(rng);
    const ascending = rng.next() < 0.6;
    const expected = [...quadrants]
      .sort((a, b) => (ascending ? a.concept.year - b.concept.year : b.concept.year - a.concept.year))
      .map((q) => q.slot);
    return {
      kind,
      prompt: `SELLO 2/5 — Pisa los cuadrantes de la cultura ${ascending ? 'MÁS ANTIGUA a la MÁS RECIENTE' : 'MÁS RECIENTE a la MÁS ANTIGUA'}`,
      quadrants,
      expected,
      progress: 0,
      mistakes: 0,
      maxMistakes: 2,
      lastSteppedSlot: null,
      timeRemainingMs: 20000,
      totalMs: 20000
    };
  }

  if (kind === 'FINAL_ORBS_PILLARS') {
    const chosen = rng.shuffle(CULTURE_GLYPHS).slice(0, 3);
    const pillarConcepts = rng.shuffle(chosen);
    const pillarSlots: RomanSlot[] = ['I', 'II', 'IV'];
    return {
      kind,
      prompt: 'SELLO 3/5 — Toca una reliquia para cargarla y llévala al pilar de SU cultura (¡error = el Amaru se cura!)',
      orbs: chosen.map((c, i) => ({
        id: `relic_orb_${i}`,
        conceptId: c.id,
        relicName: c.relicName,
        relicIcon: c.relicIcon,
        delivered: false
      })),
      pillars: pillarSlots.map((slot, i) => ({ slot, concept: pillarConcepts[i] })),
      carriedOrbId: null,
      delivered: 0,
      needed: 3,
      timeRemainingMs: 24000,
      totalMs: 24000
    };
  }

  if (kind === 'FINAL_POLARITY') {
    const criterion = rng.pick<CultureCriterion>(['SIERRA', 'COSTA', 'AC', 'DC']);
    return {
      kind,
      prompt: `SELLO 4/5 — ABSORBE (tócalos) solo los orbes de culturas ${CRITERION_TEXT[criterion]}; esquiva los falsos`,
      criterion,
      collected: 0,
      needed: 5,
      timeRemainingMs: 22000,
      totalMs: 22000
    };
  }

  // FINAL_STONE
  const stones = slotsWithConcepts(rng).map((s) => ({ ...s, crumbled: false }));
  return {
    kind: 'FINAL_STONE',
    prompt: 'SELLO 5/5 — ¡FRENESÍ! Sobrevive hasta que caigan las piedras sagradas',
    stage: 'SURVIVE',
    surviveRemainingMs: 9000,
    stones,
    correctConceptId: 'chavin',
    carryingConceptId: null,
    timeRemainingMs: 20000,
    totalMs: 20000
  };
}

function activeFinal<K extends FinalMinigameKind>(
  state: BossState,
  kind: K
): Extract<FinalMinigameState, { kind: K }> | null {
  if (state.phase !== 'SHIELDED_MINIGAME' || !state.activeMinigame) return null;
  if (state.activeMinigame.kind !== kind) return null;
  return state.activeMinigame as Extract<FinalMinigameState, { kind: K }>;
}

export interface FinalResolution {
  success: boolean;
  failed: boolean;
  healed: number;
  /** Daño de castigo al jugador que el motor debe aplicar (0 si no hay). */
  punishDamage: number;
}

const NONE: FinalResolution = { success: false, failed: false, healed: 0, punishDamage: 0 };

function succeed(state: BossState): FinalResolution {
  enterBossVulnerable(state, BALANCE.finalBoss.vulnerableMs);
  return { success: true, failed: false, healed: 0, punishDamage: 0 };
}

function fail(state: BossState): FinalResolution {
  const healed = failBossMinigame(state);
  return { success: false, failed: true, healed, punishDamage: BALANCE.finalBoss.failPunishDamage };
}

// ---------- Tótems ----------
export function toggleFinalTotem(state: BossState, slot: RomanSlot): boolean {
  const mg = activeFinal(state, 'FINAL_TOTEMS');
  if (!mg) return false;
  const t = mg.totems.find((x) => x.slot === slot);
  if (!t) return false;
  t.lit = !t.lit;
  return t.lit;
}

export function validateFinalTotems(state: BossState): FinalResolution {
  const mg = activeFinal(state, 'FINAL_TOTEMS');
  if (!mg) return NONE;
  const ok = mg.totems.every((t) => t.lit === t.shouldLight);
  return ok ? succeed(state) : fail(state);
}

// ---------- Cuadrantes ----------
export function stepOnFinalQuadrant(
  state: BossState,
  slot: RomanSlot
): FinalResolution & { correctStep: boolean; reset: boolean; ignored: boolean } {
  const mg = activeFinal(state, 'FINAL_QUADRANTS');
  if (!mg || mg.lastSteppedSlot === slot) return { ...NONE, correctStep: false, reset: false, ignored: true };
  mg.lastSteppedSlot = slot;
  if (mg.expected[mg.progress] === slot) {
    mg.progress += 1;
    if (mg.progress >= mg.expected.length) return { ...succeed(state), correctStep: true, reset: false, ignored: false };
    return { ...NONE, correctStep: true, reset: false, ignored: false };
  }
  // Error: orden estricto, la secuencia se reinicia
  mg.mistakes += 1;
  mg.progress = 0;
  if (mg.mistakes > mg.maxMistakes) return { ...fail(state), correctStep: false, reset: true, ignored: false };
  return { ...NONE, correctStep: false, reset: true, ignored: false };
}

/** Salir de todos los cuadrantes permite volver a pisar el mismo. */
export function leaveFinalQuadrants(state: BossState): void {
  const mg = activeFinal(state, 'FINAL_QUADRANTS');
  if (mg) mg.lastSteppedSlot = null;
}

// ---------- Orbes y pilares ----------
export function pickFinalRelicOrb(state: BossState, orbId: string): boolean {
  const mg = activeFinal(state, 'FINAL_ORBS_PILLARS');
  if (!mg || mg.carriedOrbId) return false;
  const orb = mg.orbs.find((o) => o.id === orbId && !o.delivered);
  if (!orb) return false;
  mg.carriedOrbId = orb.id;
  return true;
}

export function deliverFinalRelicOrb(
  state: BossState,
  pillarSlot: RomanSlot
): FinalResolution & { correctDelivery: boolean; healedWrong: number } {
  const mg = activeFinal(state, 'FINAL_ORBS_PILLARS');
  if (!mg || !mg.carriedOrbId) return { ...NONE, correctDelivery: false, healedWrong: 0 };
  const orb = mg.orbs.find((o) => o.id === mg.carriedOrbId)!;
  const pillar = mg.pillars.find((p) => p.slot === pillarSlot);
  if (!pillar) return { ...NONE, correctDelivery: false, healedWrong: 0 };
  mg.carriedOrbId = null;

  if (pillar.concept.id === orb.conceptId) {
    orb.delivered = true;
    mg.delivered += 1;
    if (mg.delivered >= mg.needed) return { ...succeed(state), correctDelivery: true, healedWrong: 0 };
    return { ...NONE, correctDelivery: true, healedWrong: 0 };
  }
  // Orbe equivocado: cura al Amaru (pero el minijuego sigue)
  const heal = Math.round(state.maxHp * state.healRatioOnFail * 0.5);
  state.hp = Math.min(state.maxHp, state.hp + heal);
  return { ...NONE, correctDelivery: false, healedWrong: heal };
}

// ---------- Polaridad ----------
export function absorbFinalPolarityOrb(
  state: BossState,
  conceptId: string
): FinalResolution & { correctOrb: boolean } {
  const mg = activeFinal(state, 'FINAL_POLARITY');
  if (!mg) return { ...NONE, correctOrb: false };
  const concept = CULTURE_GLYPHS.find((c) => c.id === conceptId);
  if (!concept) return { ...NONE, correctOrb: false };
  if (conceptMatches(concept, mg.criterion)) {
    mg.collected += 1;
    if (mg.collected >= mg.needed) return { ...succeed(state), correctOrb: true };
    return { ...NONE, correctOrb: true };
  }
  mg.collected = Math.max(0, mg.collected - 1);
  return { ...NONE, correctOrb: false, punishDamage: 12 };
}

// ---------- Piedra ----------
export function grabFinalStone(state: BossState, slot: RomanSlot): { grabbed: boolean; correct: boolean } {
  const mg = activeFinal(state, 'FINAL_STONE');
  if (!mg || mg.stage !== 'STONES' || mg.carryingConceptId) return { grabbed: false, correct: false };
  const stone = mg.stones.find((s) => s.slot === slot && !s.crumbled);
  if (!stone) return { grabbed: false, correct: false };
  if (stone.concept.id !== mg.correctConceptId) {
    // La piedra equivocada se desmorona en las manos
    stone.crumbled = true;
    return { grabbed: false, correct: false };
  }
  mg.carryingConceptId = stone.concept.id;
  return { grabbed: true, correct: true };
}

/** La piedra lanzada impacta al Amaru: rompe el último bloqueo. */
export function finalStoneHitsBoss(state: BossState): FinalResolution {
  const mg = activeFinal(state, 'FINAL_STONE');
  if (!mg || !mg.carryingConceptId) return NONE;
  return succeed(state);
}

/** La piedra lanzada falló el blanco: vuelve a aparecer en su sitio. */
export function finalStoneMissed(state: BossState): void {
  const mg = activeFinal(state, 'FINAL_STONE');
  if (mg) mg.carryingConceptId = null;
}
