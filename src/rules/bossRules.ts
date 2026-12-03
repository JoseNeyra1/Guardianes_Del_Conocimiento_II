import { BOSS_SEALS, ROMAN_SLOTS, type BossSealConcept, type RomanSlot } from '../data/codexData';
import { SeededRng } from './prng';

export type BossPhaseState = 'COMBAT' | 'SHIELDED_MINIGAME' | 'VULNERABLE' | 'DEFEATED';

export type BossMinigameKind = 'ORBS_4' | 'SAFE_ZONES_3_STEPS';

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
  ruptureOrbActive: boolean;  // true en step 3
  stepTimerMs: number;
}

export type ActiveBossMinigame = OrbsMinigameState | SafeZonesMinigameState;

export interface BossState {
  maxHp: number;
  hp: number;
  phase: BossPhaseState;
  thresholds: readonly [number, number, number]; // [0.75, 0.50, 0.25]
  triggeredThresholds: [boolean, boolean, boolean];
  vulnerableRemainingMs: number;
  vulnerableDamageMultiplier: number;
  healRatioOnFail: number;
  activeMinigame: ActiveBossMinigame | null;
  rngSeedCounter: number;
}

export function createBossState(maxHp: number = 600): BossState {
  return {
    maxHp,
    hp: maxHp,
    phase: 'COMBAT',
    thresholds: [0.75, 0.5, 0.25],
    triggeredThresholds: [false, false, false],
    vulnerableRemainingMs: 0,
    vulnerableDamageMultiplier: 2.25,
    healRatioOnFail: 0.14,
    activeMinigame: null,
    rngSeedCounter: 1
  };
}

/**
 * Aplica daño al jefe respetando:
 * - Inmunidad durante SHIELDED_MINIGAME
 * - Multiplicador de daño durante VULNERABLE ("te permite pegarle más duro")
 * - 3 bloqueos exactos al 75%, 50% y 25% de la vida máxima
 */
export function applyDamageToBoss(
  state: BossState,
  rawDamage: number
): {
  dealtDamage: number;
  blockedByShield: boolean;
  triggeredLockIndex: 0 | 1 | 2 | null;
  defeatedNow: boolean;
} {
  if (state.phase === 'DEFEATED') {
    return { dealtDamage: 0, blockedByShield: false, triggeredLockIndex: null, defeatedNow: false };
  }
  if (state.phase === 'SHIELDED_MINIGAME') {
    return { dealtDamage: 0, blockedByShield: true, triggeredLockIndex: null, defeatedNow: false };
  }

  const mult = state.phase === 'VULNERABLE' ? state.vulnerableDamageMultiplier : 1;
  const effectiveDamage = Math.round(rawDamage * mult);
  let nextHp = Math.max(0, state.hp - effectiveDamage);

  // Verificar si cruza el siguiente bloqueo sin activar (75% -> idx 0, 50% -> idx 1, 25% -> idx 2)
  for (let i = 0; i < 3; i++) {
    if (!state.triggeredThresholds[i]) {
      const lockHp = Math.round(state.maxHp * state.thresholds[i]);
      if (nextHp <= lockHp) {
        nextHp = lockHp;
        const dealt = state.hp - nextHp;
        state.hp = nextHp;
        state.triggeredThresholds[i] = true;
        state.phase = 'SHIELDED_MINIGAME';
        state.vulnerableRemainingMs = 0;
        // 75% -> 4 Orbes | 50% -> 4 Zonas (x2 + Orbe a la 3ra) | 25% -> 4 Zonas o 4 Orbes alternado
        const mgKind: BossMinigameKind = i === 1 ? 'SAFE_ZONES_3_STEPS' : i === 0 ? 'ORBS_4' : 'SAFE_ZONES_3_STEPS';
        state.activeMinigame = buildMinigame(mgKind, i as 0 | 1 | 2, state.rngSeedCounter++);
        return {
          dealtDamage: dealt,
          blockedByShield: false,
          triggeredLockIndex: i as 0 | 1 | 2,
          defeatedNow: false
        };
      }
      // Solo puede cruzar el umbral más alto pendiente a la vez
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
  lockIndex: 0 | 1 | 2,
  seedNum: number
): ActiveBossMinigame {
  const rng = new SeededRng(`boss_mg_${lockIndex}_${seedNum}`);
  const shuffledSeals = rng.shuffle(BOSS_SEALS);

  if (kind === 'ORBS_4') {
    const useSolar = lockIndex === 2;
    const targetSealId = useSolar ? 'seal_aurora' : 'seal_eclipse';
    const prompt = useSolar
      ? '¡BLOQUEO SOLAR! Golpea el orbe del Sello de la Aurora [Códice TAB]'
      : '¡BLOQUEO DEL ECLIPSE! Golpea el orbe del Sello del Eclipse [Códice TAB]';

    const options: BossOrbOption[] = ROMAN_SLOTS.map((slot, idx) => ({
      slot,
      seal: shuffledSeals[idx],
      isCorrect: shuffledSeals[idx].id === targetSealId
    }));

    return {
      kind: 'ORBS_4',
      prompt,
      options,
      timeRemainingMs: 9500
    };
  }

  // SAFE_ZONES_3_STEPS — Ronda 1: Fuego Telúrico -> Sello de Obsidiana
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

function buildZoneOptions(rng: SeededRng, correctSealId: string): BossOrbOption[] {
  const shuffled = rng.shuffle(BOSS_SEALS);
  return ROMAN_SLOTS.map((slot, idx) => ({
    slot,
    seal: shuffled[idx],
    isCorrect: shuffled[idx].id === correctSealId
  }));
}

/**
 * Resuelve el golpe del jugador a uno de los 4 orbes en el minijuego ORBS_4.
 * - Correcto -> quita el escudo, entra en VULNERABLE (daño multiplicado).
 * - Incorrecto -> cura al jefe y se acaba el minijuego (vuelve a COMBAT).
 */
export function resolveOrbStrike(
  state: BossState,
  slot: RomanSlot
): { correct: boolean; healedAmount: number } {
  if (state.phase !== 'SHIELDED_MINIGAME' || !state.activeMinigame || state.activeMinigame.kind !== 'ORBS_4') {
    return { correct: false, healedAmount: 0 };
  }
  const chosen = state.activeMinigame.options.find((o) => o.slot === slot);
  if (chosen && chosen.isCorrect) {
    enterBossVulnerable(state, 6500);
    return { correct: true, healedAmount: 0 };
  }

  const heal = Math.round(state.maxHp * state.healRatioOnFail);
  state.hp = Math.min(state.maxHp, state.hp + heal);
  state.phase = 'COMBAT';
  state.activeMinigame = null;
  return { correct: false, healedAmount: heal };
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
  if (
    state.phase !== 'SHIELDED_MINIGAME' ||
    !state.activeMinigame ||
    state.activeMinigame.kind !== 'SAFE_ZONES_3_STEPS'
  ) {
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

export function enterBossVulnerable(state: BossState, durationMs: number = 6500): void {
  state.phase = 'VULNERABLE';
  state.vulnerableRemainingMs = durationMs;
  state.activeMinigame = null;
}

export function stepBossTimers(
  state: BossState,
  deltaMs: number
): { orbTimeoutHealed: number; vulnerableEnded: boolean } {
  if (state.phase === 'VULNERABLE') {
    state.vulnerableRemainingMs -= deltaMs;
    if (state.vulnerableRemainingMs <= 0) {
      state.vulnerableRemainingMs = 0;
      state.phase = 'COMBAT';
      return { orbTimeoutHealed: 0, vulnerableEnded: true };
    }
  } else if (
    state.phase === 'SHIELDED_MINIGAME' &&
    state.activeMinigame &&
    state.activeMinigame.kind === 'ORBS_4'
  ) {
    state.activeMinigame.timeRemainingMs -= deltaMs;
    if (state.activeMinigame.timeRemainingMs <= 0) {
      const heal = Math.round(state.maxHp * state.healRatioOnFail);
      state.hp = Math.min(state.maxHp, state.hp + heal);
      state.phase = 'COMBAT';
      state.activeMinigame = null;
      return { orbTimeoutHealed: heal, vulnerableEnded: false };
    }
  }
  return { orbTimeoutHealed: 0, vulnerableEnded: false };
}
