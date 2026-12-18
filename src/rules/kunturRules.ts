import { CODEX_ENTITIES, type CodexEntity } from '../data/codexEntities';
import { AMARU_THRESHOLDS } from './amaruRules';
import type { BossState } from './bossRules';
import { buildLaneWave, glyphOf, hitPillar, pickGroup, pools, type BossGlyph, type LaneWave } from './miniBossRules';
import type { SeededRng } from './prng';

/**
 * v0.27.5: JEFE FINAL, FORMA 2: EL KUNTUR SOLAR (reglas, sin física). Al bajar de 2400 tras el
 * tercer umbral, el Amaru se parte y de la lava se alza el Kuntur, sobre una caldera de magma con
 * Nodos Térmicos. Umbrales en 1200 (Mareas de Magma con Vendaval) y 600 (Renacimiento de Inti);
 * de 600 a 0, el Ocaso de Inti, sin más bloqueos. Si fallas en esta forma, cura el 30 % de la vida
 * de la forma (720 de 2400), sin pasar el techo del umbral anterior.
 */

/** Los 5 umbrales del jefe final, sobre la vida completa (6000 → 4800, 3600, 2400, 1200, 600). */
export const FINAL_THRESHOLDS = [...AMARU_THRESHOLDS, 0.2, 0.1];
/** La vida (fracción) donde empieza la Forma 2. */
export const KUNTUR_FROM = 0.4;
/** Curación al fallar, por umbral: la Forma 1 cura un 50 % del total; la Forma 2, un 30 % de sus 2400 (un 12 % del total). */
export const FINAL_HEAL_BY_LOCK = [0.5, 0.5, 0.5, 0.12, 0.12];

/**
 * ¿Ya es el Kuntur? Tras el tercer umbral, con la vida en 2400 o menos, salvo mientras dura el
 * Reensamblaje (que todavía es del Amaru).
 */
export function kunturForm(state: Pick<BossState, 'hp' | 'maxHp' | 'phase' | 'triggeredThresholds'>): boolean {
  const locks = state.triggeredThresholds.filter(Boolean).length;
  if (locks < 3 || state.hp > Math.round(state.maxHp * KUNTUR_FROM)) return false;
  return !(locks === 3 && state.phase === 'SHIELDED_MINIGAME');
}

// ---------------------------------------------------------------- Umbral 4: Mareas de Magma (15 s)

export interface MagmaTidesMinigameState {
  kind: 'MAREAS_MAGMA';
  prompt: string;
  /** 3 olas de fuego; cada una con 4 carriles (los sellos son los glifos de las fichas) y uno seguro. */
  waves: LaneWave[];
  wave: number;
  /** `lee`: se ven los carriles; `barre`: la ola de fuego cruza la arena. */
  stage: 'lee' | 'barre';
  stageMs: number;
  /** Frente de la ola y hacia dónde va. */
  x: number;
  dir: 1 | -1;
  /** Vendaval de cada ola: empuja hacia el norte (-1) o el sur (1). */
  wind: 1 | -1;
  crossed: string[];
  passed: string[];
  timeRemainingMs: number;
}

export const MAGMA_TIDES_TIME_MS = 15_000;
export const MAGMA_WAVES = 3;
export const MAGMA_READ_MS = 2400;

export function magmaPrompt(w: LaneWave, idx: number): string {
  return `🔥 MAREA DE MAGMA ${idx + 1}/${MAGMA_WAVES}: quédate en el carril ${w.question}. Los nodos te anclan contra el viento. [Códice: Guía del Guardián]`;
}

export function buildMagmaTides(rng: SeededRng, primary: readonly CodexEntity[], fill: readonly CodexEntity[], cultureId: string | null): MagmaTidesMinigameState {
  const waves: LaneWave[] = [];
  for (let i = 0; i < MAGMA_WAVES; i++) waves.push(buildLaneWave(rng, primary, fill, cultureId, waves[i - 1]));
  return {
    kind: 'MAREAS_MAGMA',
    prompt: magmaPrompt(waves[0], 0),
    waves,
    wave: 0,
    stage: 'lee',
    stageMs: MAGMA_READ_MS,
    x: 0,
    dir: 1,
    wind: rng.next() < 0.5 ? 1 : -1,
    crossed: [],
    passed: [],
    timeRemainingMs: MAGMA_TIDES_TIME_MS
  };
}

// ---------------------------------------------------------------- Umbral 5: Renacimiento de Inti (16 s)

export interface IntiOrb {
  /** Ángulo fijo sobre la trayectoria del anillo dorado. */
  angle: number;
  x: number;
  y: number;
  glyph: BossGlyph;
  /** Ya apagado. */
  broken: boolean;
}

export interface IntiMinigameState {
  kind: 'RENACIMIENTO_INTI';
  prompt: string;
  pillars: IntiOrb[];
  /** Índices de los orbes en el orden pedido. */
  order: number[];
  next: number;
  desc: boolean;
  /** Ángulo del anillo seguro y su sentido de giro. */
  ringAngle: number;
  spin: 1 | -1;
  fireMs: number;
  timeRemainingMs: number;
}

export const INTI_TIME_MS = 16_000;

export function buildInti(rng: SeededRng, primary: readonly CodexEntity[], fill: readonly CodexEntity[], cultureId: string | null): IntiMinigameState {
  const distinctPeriods = (g: CodexEntity[]) => new Set(g.map((e) => e.order)).size === g.length;
  let group: CodexEntity[] | null = null;
  for (const pool of pools(primary, fill)) {
    group = pickGroup(rng, pool, 4, cultureId, distinctPeriods);
    if (group) break;
  }
  const g = group ?? CODEX_ENTITIES.filter((e, i, all) => all.findIndex((q) => q.order === e.order) === i).slice(0, 4);
  // 4 ángulos al azar sobre el círculo, separados al menos ~55°
  const base = rng.next() * Math.PI * 2;
  const pillars: IntiOrb[] = g.map((e, i) => ({
    angle: base + (i * Math.PI) / 2 + (rng.next() - 0.5) * 0.6,
    x: 0,
    y: 0,
    glyph: glyphOf(e),
    broken: false
  }));
  const desc = rng.next() < 0.5;
  const order = pillars.map((_, i) => i).sort((a, b) => (desc ? -1 : 1) * (pillars[a].glyph.order - pillars[b].glyph.order));
  return {
    kind: 'RENACIMIENTO_INTI',
    prompt:
      `☀️ RENACIMIENTO DE INTI: quédate en el anillo dorado y apaga los orbes del más ${desc ? 'RECIENTE al más antiguo' : 'ANTIGUO al más reciente'}. [Códice: Línea del Tiempo]`,
    pillars,
    order,
    next: 0,
    desc,
    ringAngle: base - 0.9,
    spin: rng.next() < 0.5 ? 1 : -1,
    fireMs: 1800,
    timeRemainingMs: INTI_TIME_MS
  };
}

/** Un orbe de Inti recibió el golpe: en orden se apaga; fuera de orden, todos se encienden de nuevo. */
export function hitIntiOrb(mg: IntiMinigameState, idx: number): 'ok' | 'done' | 'reset' | 'none' {
  return hitPillar(mg, idx);
}

export type KunturMinigameState = MagmaTidesMinigameState | IntiMinigameState;
export type KunturMinigameKind = KunturMinigameState['kind'];
