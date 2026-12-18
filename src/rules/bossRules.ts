import { BOSS_SEALS, ROMAN_SLOTS, type BossSealConcept, type RomanSlot } from '../data/codexData';
import { buildFinalMinigame, type FinalMinigameKind, type FinalMinigameState } from './finalBossRules';
import { SeededRng } from './prng';
import type { CodexEntity } from '../data/codexEntities';
import { buildLanes, buildLaser, buildOptics, buildOrbit, buildPillars, buildSpheres, buildTurrets, type MiniBossMinigameKind, type MiniBossMinigameState } from './miniBossRules';

export type BossPhaseState = 'COMBAT' | 'SHIELDED_MINIGAME' | 'VULNERABLE' | 'DEFEATED';

export type BossMinigameKind = 'ORBS_4' | 'SAFE_ZONES_3_STEPS' | FinalMinigameKind | MiniBossMinigameKind | 'PILARES_SALTOS' | 'MAREAS_VELOZ' | 'ORBITA_INVERSA' | 'LASER_DOBLE';

export interface BossOrbOption {
  slot: RomanSlot;
  seal: BossSealConcept;
  isCorrect: boolean;
}

export interface OrbsMinigameState {
  kind: 'ORBS_4';
  prompt: string;
  options: BossOrbOption[];
  timeRemainingMs: number;
}

export interface SafeZonesMinigameState {
  kind: 'SAFE_ZONES_3_STEPS';
  /** 1 = 1ra ronda de 4 zonas, 2 = 2da ronda de 4 zonas, 3 = 3ra ronda: ataca TODO el suelo pero tira un Orbe */
  step: 1 | 2 | 3;
  prompt: string;
  zones: BossOrbOption[];
  safeSlot: RomanSlot | null; // null en step 3 (todo el suelo hace daño)
  ruptureOrbActive: boolean; // true en step 3
  stepTimerMs: number;
}

export type ActiveBossMinigame = OrbsMinigameState | SafeZonesMinigameState | FinalMinigameState | MiniBossMinigameState;

export interface BossState {
  maxHp: number;
  hp: number;
  phase: BossPhaseState;
  /** Umbrales de bloqueo como fracción de la vida máxima, de mayor a menor (N parametrizable). */
  thresholds: number[];
  triggeredThresholds: boolean[];
  /** Minijuego que dispara cada umbral (misma longitud que thresholds). */
  minigamePlan: BossMinigameKind[];
  vulnerableRemainingMs: number;
  vulnerableDurationMs: number;
  vulnerableDamageMultiplier: number;
  healRatioOnFail: number;
  activeMinigame: ActiveBossMinigame | null;
  rngSeedCounter: number;
  seedBase: string;
  /**
   * v0.27.0: fichas para los íconos de los minijuegos de los minijefes (las de la clase, o las de
   * prueba), las de repaso para completar, y la cultura del jefe. Copias sin textos largos.
   */
  pool: CodexEntity[];
  fillPool: CodexEntity[];
  cultureId: string | null;
}

export interface BossStateOptions {
  thresholds?: number[];
  minigamePlan?: BossMinigameKind[];
  healRatioOnFail?: number;
  vulnerableDurationMs?: number;
  vulnerableDamageMultiplier?: number;
  seedBase?: string;
  pool?: readonly CodexEntity[];
  fillPool?: readonly CodexEntity[];
  cultureId?: string | null;
}

/** v0.27.0: la ficha sin sus textos largos (viaja en la foto de la partida). */
function slimEntity(e: CodexEntity): CodexEntity {
  return { ...e, summary: '', hito: '', codexText: undefined, hint: undefined, wall: undefined, tags: [] };
}

/** Plan clásico de los 3 jefes de piso: 75% orbes, 50% y 25% cataclismo. */
export const DEFAULT_BOSS_THRESHOLDS = [0.75, 0.5, 0.25];
export const DEFAULT_MINIGAME_PLAN: BossMinigameKind[] = ['ORBS_4', 'SAFE_ZONES_3_STEPS', 'SAFE_ZONES_3_STEPS'];

export function createBossState(maxHp: number = 600, opts: BossStateOptions = {}): BossState {
  const thresholds = [...(opts.thresholds ?? DEFAULT_BOSS_THRESHOLDS)].sort((a, b) => b - a);
  const plan = opts.minigamePlan ?? DEFAULT_MINIGAME_PLAN;
  const minigamePlan = thresholds.map((_, i) => plan[i] ?? plan[plan.length - 1] ?? 'ORBS_4');
  return {
    maxHp,
    hp: maxHp,
    phase: 'COMBAT',
    thresholds,
    triggeredThresholds: thresholds.map(() => false),
    minigamePlan,
    vulnerableRemainingMs: 0,
    vulnerableDurationMs: opts.vulnerableDurationMs ?? 6500,
    vulnerableDamageMultiplier: opts.vulnerableDamageMultiplier ?? 2.25,
    healRatioOnFail: opts.healRatioOnFail ?? 0.14,
    activeMinigame: null,
    rngSeedCounter: 1,
    seedBase: opts.seedBase ?? 'boss',
    pool: (opts.pool ?? []).map(slimEntity),
    fillPool: (opts.fillPool ?? []).map(slimEntity),
    cultureId: opts.cultureId ?? null
  };
}

/** Cantidad de bloqueos ya disparados (sirve de "fase" del jefe final). */
export function brokenLockCount(state: BossState): number {
  return state.triggeredThresholds.filter(Boolean).length;
}

/**
 * Aplica daño al jefe respetando:
 * - Inmunidad durante SHIELDED_MINIGAME
 * - Multiplicador de daño durante VULNERABLE ("te permite pegarle más duro")
 * - N bloqueos exactos en cada umbral de la vida máxima
 */
export function applyDamageToBoss(
  state: BossState,
  rawDamage: number
): {
  dealtDamage: number;
  blockedByShield: boolean;
  triggeredLockIndex: number | null;
  defeatedNow: boolean;
} {
  if (state.phase === 'DEFEATED') {
    return { dealtDamage: 0, blockedByShield: false, triggeredLockIndex: null, defeatedNow: false };
  }
  if (state.phase === 'SHIELDED_MINIGAME') {
    return { dealtDamage: 0, blockedByShield: true, triggeredLockIndex: null, defeatedNow: false };
  }

  const mult = state.phase === 'VULNERABLE' ? state.vulnerableDamageMultiplier : 1;
  return applyBossHpLoss(state, Math.round(rawDamage * mult));
}

/**
 * v0.8.8: resta vida ya calculada (por el pipeline de daño) respetando los umbrales de bloqueo.
 * No mira escudos ni multiplicadores: eso lo hacen los modificadores del jefe.
 */
export function applyBossHpLoss(
  state: BossState,
  effectiveDamage: number
): {
  dealtDamage: number;
  blockedByShield: boolean;
  triggeredLockIndex: number | null;
  defeatedNow: boolean;
} {
  if (state.phase === 'DEFEATED' || state.phase === 'SHIELDED_MINIGAME') {
    return { dealtDamage: 0, blockedByShield: state.phase === 'SHIELDED_MINIGAME', triggeredLockIndex: null, defeatedNow: false };
  }
  let nextHp = Math.max(0, state.hp - effectiveDamage);

  // Verificar si cruza el siguiente bloqueo sin activar (solo el umbral más alto pendiente)
  for (let i = 0; i < state.thresholds.length; i++) {
    if (!state.triggeredThresholds[i]) {
      const lockHp = Math.round(state.maxHp * state.thresholds[i]);
      if (nextHp <= lockHp) {
        nextHp = lockHp;
        const dealt = state.hp - nextHp;
        state.hp = nextHp;
        state.triggeredThresholds[i] = true;
        state.phase = 'SHIELDED_MINIGAME';
        state.vulnerableRemainingMs = 0;
        state.activeMinigame = buildMinigame(state.minigamePlan[i], i, state.rngSeedCounter++, state.seedBase, state);
        return { dealtDamage: dealt, blockedByShield: false, triggeredLockIndex: i, defeatedNow: false };
      }
      break;
    }
  }

  const dealt = state.hp - nextHp;
  state.hp = nextHp;
  if (state.hp <= 0) {
    state.phase = 'DEFEATED';
    state.activeMinigame = null;
    return { dealtDamage: dealt, blockedByShield: false, triggeredLockIndex: null, defeatedNow: true };
  }

  return { dealtDamage: dealt, blockedByShield: false, triggeredLockIndex: null, defeatedNow: false };
}

export function buildMinigame(
  kind: BossMinigameKind,
  lockIndex: number,
  seedNum: number,
  seedBase: string = 'boss',
  src?: Pick<BossState, 'pool' | 'fillPool' | 'cultureId'>
): ActiveBossMinigame {
  const rng = new SeededRng(`${seedBase}_mg_${lockIndex}_${seedNum}`);

  // v0.27.0: minijuegos de los minijefes (íconos de las fichas activas)
  const pool = src?.pool ?? [];
  const fill = src?.fillPool ?? [];
  const culture = src?.cultureId ?? null;
  if (kind === 'TORRETAS') return buildTurrets(rng, pool, fill, culture);
  if (kind === 'PILARES' || kind === 'PILARES_SALTOS') return buildPillars(rng, pool, fill, culture, kind === 'PILARES_SALTOS');
  if (kind === 'ESFERAS') return buildSpheres(rng, pool, fill, culture);
  if (kind === 'OPTICA') return buildOptics(rng, pool, fill, culture);
  if (kind === 'LASER' || kind === 'LASER_DOBLE') return buildLaser(rng, pool, fill, culture, kind === 'LASER_DOBLE');
  if (kind === 'ORBITA' || kind === 'ORBITA_INVERSA') return buildOrbit(rng, pool, fill, culture, kind === 'ORBITA_INVERSA');
  if (kind === 'MAREAS' || kind === 'MAREAS_VELOZ') return buildLanes(rng, pool, fill, culture, kind === 'MAREAS_VELOZ');

  if (kind === 'ORBS_4') {
    // Bloqueo del Eclipse en el 1.er umbral; Bloqueo Solar en los siguientes (si el plan los usa)
    const useSolar = lockIndex >= 1;
    const targetSealId = useSolar ? 'seal_aurora' : 'seal_eclipse';
    const prompt = useSolar
      ? '¡BLOQUEO SOLAR! Golpea el orbe del Sello de la Aurora [Códice TAB]'
      : '¡BLOQUEO DEL ECLIPSE! Golpea el orbe del Sello del Eclipse [Códice TAB]';
    const shuffledSeals = rng.shuffle(BOSS_SEALS);
    const options: BossOrbOption[] = ROMAN_SLOTS.map((slot, idx) => ({
      slot,
      seal: shuffledSeals[idx],
      isCorrect: shuffledSeals[idx].id === targetSealId
    }));
    return { kind: 'ORBS_4', prompt, options, timeRemainingMs: 9500 };
  }

  if (kind === 'SAFE_ZONES_3_STEPS') {
    // Ronda 1: Fuego Telúrico -> Sello de Obsidiana
    const zones = buildZoneOptions(rng, 'seal_obsidiana');
    const safe = zones.find((z) => z.isCorrect)!.slot;
    return {
      kind: 'SAFE_ZONES_3_STEPS',
      step: 1,
      prompt: 'RONDA 1/3 — ¡FUEGO TELÚRICO! Párate en la zona que absorbe el magma',
      zones,
      safeSlot: safe,
      ruptureOrbActive: false,
      stepTimerMs: 5200
    };
  }

  return buildFinalMinigame(kind, rng);
}

function buildZoneOptions(rng: SeededRng, correctSealId: string): BossOrbOption[] {
  const shuffled = rng.shuffle(BOSS_SEALS);
  return ROMAN_SLOTS.map((slot, idx) => ({
    slot,
    seal: shuffled[idx],
    isCorrect: shuffled[idx].id === correctSealId
  }));
}

/**
 * Falla el minijuego activo: el jefe se cura y vuelve a COMBAT. Devuelve la curación.
 * v0.27.0: la curación no pasa del techo del umbral anterior (el 100 % en el primero), así un
 * umbral ya usado no se vuelve a cruzar y no hay bucles.
 */
export function bossHealCeiling(state: BossState): number {
  const used = state.triggeredThresholds.lastIndexOf(true);
  return used <= 0 ? state.maxHp : Math.round(state.maxHp * state.thresholds[used - 1]);
}

export function failBossMinigame(state: BossState): number {
  const before = state.hp;
  state.hp = Math.min(bossHealCeiling(state), state.hp + Math.round(state.maxHp * state.healRatioOnFail));
  const heal = Math.max(0, state.hp - before);
  state.phase = 'COMBAT';
  state.activeMinigame = null;
  return heal;
}

/**
 * Resuelve el golpe del jugador a uno de los 4 orbes en el minijuego ORBS_4.
 * - Correcto -> quita el escudo, entra en VULNERABLE (daño multiplicado).
 * - Incorrecto -> cura al jefe y se acaba el minijuego (vuelve a COMBAT).
 */
export function resolveOrbStrike(state: BossState, slot: RomanSlot): { correct: boolean; healedAmount: number } {
  if (state.phase !== 'SHIELDED_MINIGAME' || !state.activeMinigame || state.activeMinigame.kind !== 'ORBS_4') {
    return { correct: false, healedAmount: 0 };
  }
  const chosen = state.activeMinigame.options.find((o) => o.slot === slot);
  if (chosen && chosen.isCorrect) {
    enterBossVulnerable(state, 6500);
    return { correct: true, healedAmount: 0 };
  }
  return { correct: false, healedAmount: failBossMinigame(state) };
}

/**
 * Resuelve cuando expira el tiempo de una fase de SAFE_ZONES_3_STEPS.
 * - En step 1 y step 2: evalúa si el jugador estaba en safeSlot (si no, recibe mucho daño) y pasa al siguiente step.
 * - En step 3: si el jugador NO golpeó el orbe antes de que explote todo el suelo, recibe mucho daño y termina el bloqueo.
 */
export function resolveSafeZoneDetonation(
  state: BossState,
  playerCurrentZone: RomanSlot | null
): { playerTookHeavyDamage: boolean; nextStep: 1 | 2 | 3 | 'ENDED' } {
  if (state.phase !== 'SHIELDED_MINIGAME' || !state.activeMinigame || state.activeMinigame.kind !== 'SAFE_ZONES_3_STEPS') {
    return { playerTookHeavyDamage: false, nextStep: 'ENDED' };
  }

  const mg = state.activeMinigame;
  if (mg.step === 1) {
    const safe = playerCurrentZone !== null && playerCurrentZone === mg.safeSlot;
    const rng = new SeededRng(`boss_zone_step2_${state.rngSeedCounter++}`);
    const nextZones = buildZoneOptions(rng, 'seal_aurora');
    mg.step = 2;
    mg.zones = nextZones;
    mg.safeSlot = nextZones.find((z) => z.isCorrect)!.slot;
    mg.prompt = 'RONDA 2/3 — ¡VACÍO ASTRAL! Corre a la zona que repele la tormenta oscura';
    mg.stepTimerMs = 5200;
    return { playerTookHeavyDamage: !safe, nextStep: 2 };
  }

  if (mg.step === 2) {
    const safe = playerCurrentZone !== null && playerCurrentZone === mg.safeSlot;
    mg.step = 3;
    mg.zones = [];
    mg.safeSlot = null; // ¡Todo el suelo atacará!
    mg.ruptureOrbActive = true;
    mg.prompt = 'RONDA 3/3 — ¡ATAQUE A TODO EL SUELO! ¡Golpea el Orbe de Ruptura para volverlo Vulnerable!';
    mg.stepTimerMs = 6000;
    return { playerTookHeavyDamage: !safe, nextStep: 3 };
  }

  // Step 3 expiró sin golpear el orbe: detona todo el suelo, daña al jugador y acaba el minijuego
  state.phase = 'COMBAT';
  state.activeMinigame = null;
  return { playerTookHeavyDamage: true, nextStep: 'ENDED' };
}

/**
 * En la 3ra ronda de SAFE_ZONES_3_STEPS, si el jugador golpea el Orbe que arroja el jefe,
 * cancela el ataque al suelo, rompe el bloqueo y pone al jefe en VULNERABLE.
 */
export function strikeThirdWaveRuptureOrb(state: BossState): boolean {
  if (
    state.phase !== 'SHIELDED_MINIGAME' ||
    !state.activeMinigame ||
    state.activeMinigame.kind !== 'SAFE_ZONES_3_STEPS' ||
    state.activeMinigame.step !== 3 ||
    !state.activeMinigame.ruptureOrbActive
  ) {
    return false;
  }
  enterBossVulnerable(state, 6800);
  return true;
}

export function enterBossVulnerable(state: BossState, durationMs: number = state.vulnerableDurationMs): void {
  state.phase = 'VULNERABLE';
  state.vulnerableRemainingMs = durationMs;
  state.activeMinigame = null;
}

export function stepBossTimers(
  state: BossState,
  deltaMs: number
): { orbTimeoutHealed: number; vulnerableEnded: boolean; finalTimeoutHealed: number; miniTimeoutHealed: number } {
  const out = { orbTimeoutHealed: 0, vulnerableEnded: false, finalTimeoutHealed: 0, miniTimeoutHealed: 0 };
  if (state.phase === 'VULNERABLE') {
    state.vulnerableRemainingMs -= deltaMs;
    if (state.vulnerableRemainingMs <= 0) {
      state.vulnerableRemainingMs = 0;
      state.phase = 'COMBAT';
      out.vulnerableEnded = true;
    }
    return out;
  }
  if (state.phase !== 'SHIELDED_MINIGAME' || !state.activeMinigame) return out;

  const mg = state.activeMinigame;
  if (mg.kind === 'ORBS_4') {
    mg.timeRemainingMs -= deltaMs;
    if (mg.timeRemainingMs <= 0) out.orbTimeoutHealed = failBossMinigame(state);
  } else if (mg.kind === 'TORRETAS' || mg.kind === 'PILARES' || mg.kind === 'ESFERAS' || mg.kind === 'MAREAS' || mg.kind === 'ORBITA' || mg.kind === 'OPTICA' || mg.kind === 'LASER') {
    mg.timeRemainingMs -= deltaMs;
    if (mg.timeRemainingMs <= 0) out.miniTimeoutHealed = Math.max(1, failBossMinigame(state));
  } else if (mg.kind === 'FINAL_STONE' && mg.stage === 'SURVIVE') {
    mg.surviveRemainingMs -= deltaMs;
    if (mg.surviveRemainingMs <= 0) {
      mg.stage = 'STONES';
      mg.prompt = '¡LAS PIEDRAS CAYERON! Agarra [E] la piedra de la cultura que esculpió el Lanzón y lánzala [Clic] al Amaru';
    }
  } else if (mg.kind !== 'SAFE_ZONES_3_STEPS') {
    mg.timeRemainingMs -= deltaMs;
    if (mg.timeRemainingMs <= 0) out.finalTimeoutHealed = failBossMinigame(state);
  }
  return out;
}
