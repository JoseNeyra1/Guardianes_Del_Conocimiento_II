import { buildDerrumbe, buildEmboscada, buildReensamblaje, type AmaruMinigameKind, type AmaruMinigameState } from './amaruRules';
import { buildInti, buildMagmaTides, type KunturMinigameKind, type KunturMinigameState } from './kunturRules';
import { SeededRng } from './prng';
import type { CodexEntity } from '../data/codexEntities';
import { buildLanes, buildLaser, buildOptics, buildOrbit, buildPillars, buildSpheres, buildTurrets, type MiniBossMinigameKind, type MiniBossMinigameState } from './miniBossRules';

export type BossPhaseState = 'COMBAT' | 'SHIELDED_MINIGAME' | 'VULNERABLE' | 'DEFEATED';

export type BossMinigameKind = AmaruMinigameKind | KunturMinigameKind | MiniBossMinigameKind | 'PILARES_SALTOS' | 'MAREAS_VELOZ' | 'ORBITA_INVERSA' | 'LASER_DOBLE';

export type ActiveBossMinigame = AmaruMinigameState | KunturMinigameState | MiniBossMinigameState;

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
  /** v0.27.5: curación al fallar según el umbral (si falta, `healRatioOnFail`). */
  healRatioByLock: number[];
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
  healRatioByLock?: number[];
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

/** Umbrales de los minijefes (75 %, 50 % y 25 %). v0.27.4: sin los 4 Orbes ni el Cataclismo; por defecto, los del Degollador. */
export const DEFAULT_BOSS_THRESHOLDS = [0.75, 0.5, 0.25];
export const DEFAULT_MINIGAME_PLAN: BossMinigameKind[] = ['TORRETAS', 'PILARES', 'PILARES_SALTOS'];

export function createBossState(maxHp: number = 600, opts: BossStateOptions = {}): BossState {
  const thresholds = [...(opts.thresholds ?? DEFAULT_BOSS_THRESHOLDS)].sort((a, b) => b - a);
  const plan = opts.minigamePlan ?? DEFAULT_MINIGAME_PLAN;
  const minigamePlan = thresholds.map((_, i) => plan[i] ?? plan[plan.length - 1] ?? 'TORRETAS');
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
    healRatioByLock: [...(opts.healRatioByLock ?? [])],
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
  // v0.27.4: el Amaru de Piedra (Forma 1 del jefe final)
  if (kind === 'DERRUMBE') return buildDerrumbe(rng, pool, fill, culture);
  if (kind === 'EMBOSCADA') return buildEmboscada(rng, pool, fill, culture);
  if (kind === 'REENSAMBLAJE') return buildReensamblaje(rng, pool, fill, culture);
  // v0.27.5: el Kuntur Solar (Forma 2)
  if (kind === 'MAREAS_MAGMA') return buildMagmaTides(rng, pool, fill, culture);
  if (kind === 'RENACIMIENTO_INTI') return buildInti(rng, pool, fill, culture);

  // Los jefes de hoy tienen todos su plan; por si acaso, unas torretas
  return buildTurrets(rng, pool, fill, culture);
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
  const ratio = state.healRatioByLock[state.triggeredThresholds.lastIndexOf(true)] ?? state.healRatioOnFail;
  state.hp = Math.min(bossHealCeiling(state), state.hp + Math.round(state.maxHp * ratio));
  const heal = Math.max(0, state.hp - before);
  state.phase = 'COMBAT';
  state.activeMinigame = null;
  return heal;
}

export function enterBossVulnerable(state: BossState, durationMs: number = state.vulnerableDurationMs): void {
  state.phase = 'VULNERABLE';
  state.vulnerableRemainingMs = durationMs;
  state.activeMinigame = null;
}

export function stepBossTimers(
  state: BossState,
  deltaMs: number
): { vulnerableEnded: boolean; miniTimeoutHealed: number } {
  const out = { vulnerableEnded: false, miniTimeoutHealed: 0 };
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
  // v0.27.0: minijefes; v0.27.4: y el Amaru
  mg.timeRemainingMs -= deltaMs;
  if (mg.timeRemainingMs <= 0) out.miniTimeoutHealed = Math.max(1, failBossMinigame(state));
  return out;
}
