import { CODEX_CRITERIA, CODEX_ENTITIES, entityMatches, type CodexCriterion, type CodexEntity } from '../data/codexEntities';
import { glyphOf, hitPillar, pickGroup, pools, type BossGlyph, type BossPillar } from './miniBossRules';
import type { SeededRng } from './prng';

/**
 * v0.27.4: JEFE FINAL, FORMA 1: EL AMARU DE PIEDRA (reglas, sin física). Serpiente de cabeza y cola
 * indestructibles y 3 segmentos de 1200 de vida cada uno, sobre una vida total de 6000 (la Forma 2,
 * el Kuntur Solar, está en kunturRules). Umbrales en 4800, 3600 y 2400. Si fallas, cura un 50 % de la
 * vida completa sin pasar el techo del umbral anterior: solo cae (o vuelve) un segmento por umbral.
 *
 * Las posiciones (`x`, `y`) las pone la simulación al armar cada minijuego (aquí quedan en 0).
 */

/** Umbrales de la Forma 1, sobre la vida completa (6000 → 4800, 3600, 2400). */
export const AMARU_THRESHOLDS = [0.8, 0.6, 0.4];
export const AMARU_SEGMENTS = 3;

/** Segmentos en pie (3..0) según la vida: cada uno es un 20 % de la vida completa. */
export function segmentsAlive(hp: number, maxHp: number): number {
  const f = hp / Math.max(1, maxHp);
  return Math.max(0, Math.min(AMARU_SEGMENTS, Math.ceil((f - 0.4) / 0.2 - 1e-9)));
}

// ---------------------------------------------------------------- Umbral 1: Derrumbe (16 s)

export type RockState = 'cae' | 'suelo' | 'cargada' | 'vuela';

export interface AmaruRock {
  id: number;
  x: number;
  y: number;
  glyph: BossGlyph;
  /** Cumple la condición: hay que lanzársela al Amaru. */
  valid: boolean;
  state: RockState;
  /** Lo que le falta para caer (su sombra crece en el suelo). */
  fallMs: number;
  /** Quién la lleva ('' si nadie). */
  carrier: string;
  vx: number;
  vy: number;
  traveled: number;
  /** Ya la lanzaron al Amaru (acertada): no vuelve. */
  spent: boolean;
}

export type RockOp = 'Y' | 'O' | 'NO';

export interface DerrumbeMinigameState {
  kind: 'DERRUMBE';
  prompt: string;
  rocks: AmaruRock[];
  /** Rocas válidas que hay que acertarle. */
  need: number;
  done: number;
  timeRemainingMs: number;
}

export const DERRUMBE_TIME_MS = 16_000;
export const ROCK_FALL_MS = 900;

/** ¿La ficha cumple «c1 OP c2»? */
export function rockMatches(e: CodexEntity, c1: CodexCriterion, op: RockOp, c2: CodexCriterion): boolean | null {
  const a = entityMatches(e, c1);
  const b = entityMatches(e, c2);
  if (a === null || b === null) return null;
  return op === 'Y' ? a && b : op === 'O' ? a || b : a && !b;
}

function rockPhrase(c1: CodexCriterion, op: RockOp, c2: CodexCriterion): string {
  if (op === 'Y') return `${c1.phrase} Y ${c2.phrase}`;
  if (op === 'O') return `${c1.phrase} O ${c2.phrase}`;
  return `${c1.phrase} que NO sean ${c2.phrase}`;
}

/**
 * Derrumbe y Lanzamiento Booleano: 5 rocas (4 si no alcanzan) con glifos. Hay que lanzarle al Amaru
 * SOLO las que cumplen la condición (de 1 a 3); lanzarle otra falla el minijuego.
 */
export function buildDerrumbe(rng: SeededRng, primary: readonly CodexEntity[], fill: readonly CodexEntity[], cultureId: string | null): DerrumbeMinigameState {
  for (const pool of pools(primary, fill)) {
    for (const n of [5, 4]) {
      for (const c1 of rng.shuffle(CODEX_CRITERIA)) {
        for (const c2 of rng.shuffle(CODEX_CRITERIA.filter((c) => c.dimension !== c1.dimension))) {
          for (const op of rng.shuffle<RockOp>(['Y', 'O', 'NO'])) {
            const group = pickGroup(rng, pool, n, cultureId, (g) => {
              const m = g.map((e) => rockMatches(e, c1, op, c2));
              if (m.some((x) => x === null)) return false;
              const valid = m.filter(Boolean).length;
              return valid >= 1 && valid <= 3;
            });
            if (group) return derrumbeState(group, c1, op, c2);
          }
        }
      }
    }
  }
  return derrumbeState(CODEX_ENTITIES.slice(0, 4), CODEX_CRITERIA[0], 'O', CODEX_CRITERIA[4]);
}

function derrumbeState(group: CodexEntity[], c1: CodexCriterion, op: RockOp, c2: CodexCriterion): DerrumbeMinigameState {
  const rocks: AmaruRock[] = group.map((e, i) => ({
    id: i,
    x: 0,
    y: 0,
    glyph: glyphOf(e),
    valid: rockMatches(e, c1, op, c2) === true,
    state: 'cae',
    fallMs: ROCK_FALL_MS + i * 260,
    carrier: '',
    vx: 0,
    vy: 0,
    traveled: 0,
    spent: false
  }));
  return {
    kind: 'DERRUMBE',
    prompt:
      `⛰️ DERRUMBE: agarra [E] y lanza [Clic] al Amaru SOLO las rocas de culturas ${rockPhrase(c1, op, c2)}.` +
      ' ¡Cuidado con las sombras! [Códice: Mapa de Regiones y Eras]',
    rocks,
    need: rocks.filter((r) => r.valid).length,
    done: 0,
    timeRemainingMs: DERRUMBE_TIME_MS
  };
}

/** Una roca llegó al Amaru. `wrong`: no cumplía la condición; `done`: era la última que faltaba. */
export function rockHitsAmaru(mg: DerrumbeMinigameState, rock: AmaruRock): { wrong: boolean; done: boolean } {
  rock.state = 'suelo';
  rock.spent = true;
  rock.carrier = '';
  if (!rock.valid) return { wrong: true, done: false };
  mg.done++;
  return { wrong: false, done: mg.done >= mg.need };
}

// ---------------------------------------------------------------- Umbral 2: Emboscada en las Paqarinas (18 s)

/** 6 Paqarinas: 4 laterales (2 por lado) y 2 al norte. */
export const PAQARINA_COUNT = 6;

export interface AmaruHole extends BossPillar {
  /** Paqarina (0..5) por la que asoma. */
  hole: number;
}

export interface EmboscadaMinigameState {
  kind: 'EMBOSCADA';
  prompt: string;
  pillars: AmaruHole[];
  order: number[];
  next: number;
  /** Del más reciente al más antiguo. */
  desc: boolean;
  /** Hasta la próxima ráfaga lenta y el próximo charco. */
  fireMs: number;
  mudMs: number;
  timeRemainingMs: number;
}

export const EMBOSCADA_TIME_MS = 18_000;

/** 4 cabezas (3 si no alcanzan) de periodos distintos asoman en 4 de las 6 Paqarinas, al azar. */
export function buildEmboscada(rng: SeededRng, primary: readonly CodexEntity[], fill: readonly CodexEntity[], cultureId: string | null): EmboscadaMinigameState {
  const distinct = (g: CodexEntity[]) => new Set(g.map((e) => e.order)).size === g.length;
  let group: CodexEntity[] | null = null;
  for (const pool of pools(primary, fill)) {
    for (const n of [4, 3]) group ??= pickGroup(rng, pool, n, cultureId, distinct);
    if (group) break;
  }
  const g = group ?? CODEX_ENTITIES.slice(0, 4);
  const holes = rng.shuffle([0, 1, 2, 3, 4, 5]);
  const pillars: AmaruHole[] = g.map((e, i) => ({ x: 0, y: 0, glyph: glyphOf(e), broken: false, hole: holes[i] }));
  const desc = rng.next() < 0.5;
  const order = pillars.map((_, i) => i).sort((a, b) => (desc ? -1 : 1) * (pillars[a].glyph.order - pillars[b].glyph.order));
  return {
    kind: 'EMBOSCADA',
    prompt:
      `🐍 EMBOSCADA EN LAS PAQARINAS: golpea las cabezas ${desc ? 'del más RECIENTE al más antiguo' : 'del más ANTIGUO al más reciente'}.` +
      ' Una fuera de orden dispara y las reinicia. [Códice: Línea del Tiempo]',
    pillars,
    order,
    next: 0,
    desc,
    fireMs: 1400,
    mudMs: 2200,
    timeRemainingMs: EMBOSCADA_TIME_MS
  };
}

// ---------------------------------------------------------------- Umbral 3: Reensamblaje Hidráulico (22 s)

export interface AmaruStone {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** La ficha dueña de la reliquia (va a su altar). */
  glyph: BossGlyph;
  relic: string;
  anchored: boolean;
}

export interface AmaruAltar {
  x: number;
  y: number;
  glyph: BossGlyph;
}

export interface ReensamblajeMinigameState {
  kind: 'REENSAMBLAJE';
  prompt: string;
  stones: AmaruStone[];
  /** Un altar por piedra y uno de más (señuelo). */
  altars: AmaruAltar[];
  fireMs: number;
  timeRemainingMs: number;
}

export const REENSAMBLAJE_TIME_MS = 22_000;

/** 3 piedras con la reliquia de una ficha y 4 altares con fichas (3 dueñas y un señuelo). */
export function buildReensamblaje(rng: SeededRng, primary: readonly CodexEntity[], fill: readonly CodexEntity[], cultureId: string | null): ReensamblajeMinigameState {
  const distinctRelics = (g: CodexEntity[]) => new Set(g.map((e) => e.relicName)).size === g.length && g.every((e) => e.relicName);
  let group: CodexEntity[] | null = null;
  for (const pool of pools(primary, fill)) {
    group ??= pickGroup(rng, pool, 4, cultureId, distinctRelics);
    if (group) break;
  }
  const g = group ?? CODEX_ENTITIES.slice(0, 4);
  const stones: AmaruStone[] = g.slice(0, 3).map((e) => ({ x: 0, y: 0, vx: 0, vy: 0, glyph: glyphOf(e), relic: `${e.relicIcon} ${e.relicName}`.trim(), anchored: false }));
  const altars: AmaruAltar[] = rng.shuffle(g).map((e) => ({ x: 0, y: 0, glyph: glyphOf(e) }));
  return {
    kind: 'REENSAMBLAJE',
    prompt:
      '💧 REENSAMBLAJE: el agua arrastra 3 piedras al centro. Empújalas a golpes (o con disparos) hasta el altar de la cultura de su reliquia.' +
      ' [Códice: Reliquias y sus Culturas]',
    stones,
    altars,
    fireMs: 1200,
    timeRemainingMs: REENSAMBLAJE_TIME_MS
  };
}

export type AmaruMinigameState = DerrumbeMinigameState | EmboscadaMinigameState | ReensamblajeMinigameState;
export type AmaruMinigameKind = AmaruMinigameState['kind'];
export const AMARU_PLAN: AmaruMinigameKind[] = ['DERRUMBE', 'EMBOSCADA', 'REENSAMBLAJE'];

/** v0.27.5: el plan completo del jefe final (las dos formas). */
export const FINAL_PLAN: Array<AmaruMinigameKind | 'MAREAS_MAGMA' | 'RENACIMIENTO_INTI'> = [...AMARU_PLAN, 'MAREAS_MAGMA', 'RENACIMIENTO_INTI'];

/** Una cabeza de la Emboscada recibió el golpe (como los pilares: en orden o se reinician). */
export function hitPillarAmaru(mg: EmboscadaMinigameState, idx: number): 'ok' | 'done' | 'reset' | 'none' {
  return hitPillar(mg, idx);
}
