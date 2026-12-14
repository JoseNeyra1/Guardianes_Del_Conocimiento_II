import { CODEX_CRITERIA, CODEX_ENTITIES, entityMatches, type CodexCriterion, type CodexEntity } from '../data/codexEntities';
import type { SeededRng } from './prng';

/**
 * v0.27.0: MINIJUEGOS DE LOS MINIJEFES (reglas, sin física). Se resuelven en pleno combate: el
 * jefe sigue atacando mientras el jugador los resuelve. Los íconos salen de las fichas activas (las
 * de la clase o las de prueba), y la cultura del jefe aparece entre ellos el 75 % de las veces.
 *
 * Las posiciones (`x`, `y`) las pone la simulación al armar el minijuego (aquí quedan en 0).
 */

/** Lo que un minijuego necesita de una ficha (copia: viaja en la foto de la partida). */
export interface BossGlyph {
  id: string;
  symbol: string;
  shortName: string;
  color: string;
  colorHex: number;
  /** Periodo (1 = más antiguo). */
  order: number;
  yearLabel: string;
  region?: string;
  zona?: string;
  era: string;
}

export function glyphOf(e: CodexEntity): BossGlyph {
  return {
    id: e.id,
    symbol: e.symbol,
    shortName: e.shortName,
    color: e.color,
    colorHex: e.colorHex,
    order: e.order,
    yearLabel: e.yearLabel,
    region: e.region,
    zona: e.zona,
    era: e.era
  };
}

/** Probabilidad de que la cultura del jefe esté entre los íconos (decisión del 2026-12-10). */
export const CULTURE_LINK = 0.75;

// ---------------------------------------------------------------- Torretas Alternas

export interface BossTurret {
  x: number;
  y: number;
  side: 'L' | 'R';
  glyph: BossGlyph;
  /** Cumple el criterio: hay que destruirla. */
  valid: boolean;
  /** Golpes que le faltan. */
  hp: number;
  destroyed: boolean;
}

export interface TurretsMinigameState {
  kind: 'TORRETAS';
  prompt: string;
  criterionId: string;
  turrets: BossTurret[];
  timeRemainingMs: number;
  /** Hasta la siguiente ráfaga (en cada pared dispara 1 de sus 2 torretas, al azar). */
  fireTimerMs: number;
  /** Índices de las torretas que dispararán en la próxima ráfaga (se ven encendidas antes). */
  armed: number[];
}

export const TURRET_HITS = 3;
export const TURRETS_TIME_MS = 26_000;
export const TURRET_FIRE_EVERY_MS = 2500;

// ---------------------------------------------------------------- Pilares de Emboscada

export interface BossPillar {
  x: number;
  y: number;
  glyph: BossGlyph;
  broken: boolean;
}

export type PillarStage = 'aim' | 'dash' | 'stun' | 'jump' | 'land';

export interface PillarsMinigameState {
  kind: 'PILARES';
  prompt: string;
  pillars: BossPillar[];
  /** Índices de los pilares en el orden en que hay que derribarlos (del más antiguo al más reciente). */
  order: number[];
  /** Cuántos van derribados en orden. */
  next: number;
  timeRemainingMs: number;
  /** En el 25 %: saltos de emboscada entre embestidas. */
  jumps: boolean;
  stage: PillarStage;
  stageMs: number;
  /** Embestidas hechas (los saltos van una sí y una no). */
  cycle: number;
}

export const PILLARS_TIME_MS = 34_000;

// ---------------------------------------------------------------- Lluvia de Esferas con Empuje (v0.27.1)

export interface BossSphere {
  x: number;
  y: number;
  /** Oleada (0 o 1) y su turno dentro de ella (caen escalonadas). */
  wave: number;
  slot: number;
  glyph: BossGlyph;
  valid: boolean;
  state: 'espera' | 'cae' | 'rota' | 'suelo';
}

export interface SpheresMinigameState {
  kind: 'ESFERAS';
  prompt: string;
  criterionId: string;
  spheres: BossSphere[];
  timeRemainingMs: number;
}

/** 6 esferas en 2 oleadas de 3, en 11 s. */
export const SPHERES_TIME_MS = 11_000;
export const SPHERE_FALL_MS = 4700;
export const SPHERE_WAVE_EVERY_MS = 5300;
export const SPHERE_STAGGER_MS = 350;

/** Avance de la caída de una esfera (0 arriba, 1 en el suelo); negativo si todavía no sale. */
export function sphereProgress(s: BossSphere, elapsedMs: number): number {
  return (elapsedMs - s.wave * SPHERE_WAVE_EVERY_MS - s.slot * SPHERE_STAGGER_MS) / SPHERE_FALL_MS;
}

// ---------------------------------------------------------------- Mareas de Carriles (v0.27.1)

export const LANES = 4;

export interface LaneWave {
  question: string;
  lanes: BossGlyph[];
  /** Índice del carril seguro (uno solo). */
  safe: number;
}

export interface LanesMinigameState {
  kind: 'MAREAS';
  prompt: string;
  waves: LaneWave[];
  wave: number;
  /** `lee`: se ven los íconos; `barre`: la cortina cruza la arena. */
  stage: 'lee' | 'barre';
  stageMs: number;
  /** Posición de la cortina y hacia dónde va. */
  x: number;
  dir: 1 | -1;
  /** Jugadores a los que ya les pasó la cortina en esta ola, y los que cruzaron bien. */
  crossed: string[];
  passed: string[];
  /** En el 25 %: más rápida y con agujas dirigidas. */
  fast: boolean;
  needleMs: number;
  /** Solo por seguridad: las olas terminan antes. */
  timeRemainingMs: number;
}

export const LANES_WAVES = 3;
export const laneReadMs = (fast: boolean) => (fast ? 2600 : 3600);

// ---------------------------------------------------------------- Órbita Escudo (v0.27.2)

export interface OrbitMinigameState {
  kind: 'ORBITA';
  prompt: string;
  /** Los 4 orbes que giran alrededor del jefe. */
  orbs: BossGlyph[];
  /** Índice del orbe que hay que golpear (uno solo). */
  valid: number;
  /** Ángulo del primer orbe y sentido del giro. */
  angle: number;
  spin: 1 | -1;
  /** En el 25 %: golpear el cuerpo del jefe invierte el giro. */
  reverses: boolean;
  /** Espera entre una inversión y la siguiente. */
  reverseCdMs: number;
  timeRemainingMs: number;
}

export const ORBIT_TIME_MS = 22_000;

export type MiniBossMinigameState = TurretsMinigameState | PillarsMinigameState | SpheresMinigameState | LanesMinigameState | OrbitMinigameState;
export type MiniBossMinigameKind = MiniBossMinigameState['kind'];

// ---------------------------------------------------------------- armado

function uniqueById(list: readonly CodexEntity[]): CodexEntity[] {
  const seen = new Set<string>();
  return list.filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true)));
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

/** ¿La ficha es la cultura del jefe? (por id, o por nombre en las fichas del profesor). */
export function isCulture(e: { id: string; shortName: string }, cultureId: string): boolean {
  return e.id === cultureId || norm(e.shortName) === norm(cultureId);
}

/**
 * Elige `n` fichas de `pool` que cumplan `ok` como grupo. El 75 % de las veces exige que la cultura
 * del jefe esté entre ellas (si está en el pool). Prueba varias veces; `null` si no hay forma.
 */
function pickGroup(
  rng: SeededRng,
  pool: readonly CodexEntity[],
  n: number,
  cultureId: string | null,
  ok: (group: CodexEntity[]) => boolean
): CodexEntity[] | null {
  if (pool.length < n) return null;
  const culture = cultureId ? pool.find((e) => isCulture(e, cultureId)) : undefined;
  const wantCulture = Boolean(culture) && rng.next() < CULTURE_LINK;
  for (let attempt = 0; attempt < 60; attempt++) {
    let group = rng.shuffle(pool).slice(0, n);
    if (wantCulture && culture && !group.some((e) => e.id === culture.id)) group = [culture, ...group.slice(0, n - 1)];
    if (ok(group)) return rng.shuffle(group);
  }
  return null;
}

/** Las fichas a probar, de la más deseable a la de respaldo: las de la clase, más las de repaso, más las de prueba. */
function pools(primary: readonly CodexEntity[], fill: readonly CodexEntity[]): CodexEntity[][] {
  const a = uniqueById(primary);
  const b = uniqueById([...primary, ...fill]);
  return [a, b, uniqueById([...b, ...CODEX_ENTITIES])];
}

/**
 * Torretas Alternas: 4 torretas (2 por pared) con un glifo cada una. Hay que destruir SOLO las que
 * cumplen el criterio (entre 1 y 3); destruir otra falla el minijuego.
 */
export function buildTurrets(rng: SeededRng, primary: readonly CodexEntity[], fill: readonly CodexEntity[], cultureId: string | null): TurretsMinigameState {
  for (const pool of pools(primary, fill)) {
    for (const crit of rng.shuffle(CODEX_CRITERIA)) {
      const group = pickGroup(rng, pool, 4, cultureId, (g) => {
        const m = g.map((e) => entityMatches(e, crit));
        if (m.some((x) => x === null)) return false;
        const valid = m.filter(Boolean).length;
        return valid >= 1 && valid <= 3;
      });
      if (group) return turretsState(group, crit);
    }
  }
  // Nunca debería llegar: las fichas de prueba siempre alcanzan
  return turretsState(CODEX_ENTITIES.slice(0, 4), CODEX_CRITERIA[0]);
}

function turretsState(group: CodexEntity[], crit: CodexCriterion): TurretsMinigameState {
  const turrets: BossTurret[] = group.map((e, i) => ({
    x: 0,
    y: 0,
    side: i < 2 ? 'L' : 'R',
    glyph: glyphOf(e),
    valid: entityMatches(e, crit) === true,
    hp: TURRET_HITS,
    destroyed: false
  }));
  return {
    kind: 'TORRETAS',
    prompt: `🐆 TORRETAS CLAVA: destruye SOLO las cabezas de culturas ${crit.phrase}. No toques las otras. [Códice: Mapa de Regiones y Eras]`,
    criterionId: crit.id,
    turrets,
    timeRemainingMs: TURRETS_TIME_MS,
    fireTimerMs: 1800,
    armed: []
  };
}

/**
 * Pilares de Emboscada: 4 pilares (3 si no alcanzan las fichas) de periodos distintos. Hay que hacer
 * que el jefe los embista del más antiguo al más reciente; uno fuera de orden levanta todos de nuevo.
 */
export function buildPillars(
  rng: SeededRng,
  primary: readonly CodexEntity[],
  fill: readonly CodexEntity[],
  cultureId: string | null,
  jumps: boolean
): PillarsMinigameState {
  const distinctPeriods = (g: CodexEntity[]) => new Set(g.map((e) => e.order)).size === g.length;
  for (const pool of pools(primary, fill)) {
    for (const n of [4, 3]) {
      const group = pickGroup(rng, pool, n, cultureId, distinctPeriods);
      if (group) return pillarsState(group, jumps);
    }
  }
  return pillarsState(CODEX_ENTITIES.slice(0, 4), jumps);
}

function pillarsState(group: CodexEntity[], jumps: boolean): PillarsMinigameState {
  const pillars: BossPillar[] = group.map((e) => ({ x: 0, y: 0, glyph: glyphOf(e), broken: false }));
  const order = pillars.map((_, i) => i).sort((a, b) => pillars[a].glyph.order - pillars[b].glyph.order);
  return {
    kind: 'PILARES',
    prompt:
      `🐆 PILARES DE EMBOSCADA: haz que el Degollador embista los pilares del más ANTIGUO al más reciente.` +
      ` Párate delante del pilar y esquívalo con dash. [Códice: Línea del Tiempo]`,
    pillars,
    order,
    next: 0,
    timeRemainingMs: PILLARS_TIME_MS + (jumps ? 4000 : 0),
    jumps,
    stage: 'aim',
    stageMs: 1100,
    cycle: 0
  };
}

/**
 * Un pilar recibió la embestida. Devuelve `ok` (era el siguiente), `done` (era el último) o
 * `reset` (fuera de orden: todos se levantan de nuevo).
 */
export function hitPillar(mg: PillarsMinigameState, idx: number): 'ok' | 'done' | 'reset' | 'none' {
  const p = mg.pillars[idx];
  if (!p || p.broken) return 'none';
  if (mg.order[mg.next] === idx) {
    p.broken = true;
    mg.next++;
    return mg.next >= mg.order.length ? 'done' : 'ok';
  }
  for (const q of mg.pillars) q.broken = false;
  mg.next = 0;
  return 'reset';
}

/** Un golpe a una torreta. `destroyed`: cayó con este golpe; `wrong`: era una que no había que tocar. */
export function hitTurret(mg: TurretsMinigameState, idx: number): { destroyed: boolean; wrong: boolean; done: boolean } {
  const t = mg.turrets[idx];
  if (!t || t.destroyed) return { destroyed: false, wrong: false, done: false };
  t.hp--;
  if (t.hp > 0) return { destroyed: false, wrong: false, done: false };
  t.destroyed = true;
  if (!t.valid) return { destroyed: true, wrong: true, done: false };
  return { destroyed: true, wrong: false, done: mg.turrets.every((x) => !x.valid || x.destroyed) };
}

/**
 * Lluvia de Esferas: 6 esferas (2 oleadas de 3). Hay que romper en el aire SOLO las que cumplen el
 * criterio: entre 2 y 4, y al menos una por oleada.
 */
export function buildSpheres(rng: SeededRng, primary: readonly CodexEntity[], fill: readonly CodexEntity[], cultureId: string | null): SpheresMinigameState {
  for (const pool of pools(primary, fill)) {
    for (const crit of rng.shuffle(CODEX_CRITERIA)) {
      const group = pickGroup(rng, pool, 6, cultureId, (g) => {
        const m = g.map((e) => entityMatches(e, crit));
        const valid = m.filter(Boolean).length;
        return !m.includes(null) && valid >= 2 && valid <= 4;
      });
      if (group) return spheresState(rng, group, crit);
    }
  }
  return spheresState(rng, CODEX_ENTITIES.slice(0, 6), CODEX_CRITERIA[0]);
}

function spheresState(rng: SeededRng, group: CodexEntity[], crit: CodexCriterion): SpheresMinigameState {
  const ok = (e: CodexEntity) => entityMatches(e, crit) === true;
  const [a, b, ...more] = group.filter(ok);
  const rest = rng.shuffle([...more, ...group.filter((e) => !ok(e))]);
  // Una válida asegurada en cada oleada
  const waves = [rng.shuffle([a, ...rest.slice(0, 2)]), rng.shuffle([b, ...rest.slice(2)])];
  return {
    kind: 'ESFERAS',
    prompt: `🔮 LLUVIA DE ESFERAS: rompe en el aire SOLO las de culturas ${crit.phrase}, antes de que toquen el suelo. La corriente te empuja. [Códice: Mapa de Regiones y Eras]`,
    criterionId: crit.id,
    spheres: waves.flatMap((list, wave) => list.map((e, slot) => ({ x: 0, y: 0, wave, slot, glyph: glyphOf(e), valid: ok(e), state: 'espera' as const }))),
    timeRemainingMs: SPHERES_TIME_MS
  };
}

/** Un golpe a una esfera. `wrong`: no había que romperla; `done`: era la última válida. */
export function breakSphere(mg: SpheresMinigameState, idx: number): { broken: boolean; wrong: boolean; done: boolean } {
  const s = mg.spheres[idx];
  if (!s || s.state !== 'cae') return { broken: false, wrong: false, done: false };
  s.state = 'rota';
  return { broken: true, wrong: !s.valid, done: s.valid && mg.spheres.every((q) => !q.valid || q.state === 'rota') };
}

/** Mareas de Carriles: 3 olas; en cada una, 4 carriles con un glifo y uno solo seguro. */
export function buildLanes(rng: SeededRng, primary: readonly CodexEntity[], fill: readonly CodexEntity[], cultureId: string | null, fast: boolean): LanesMinigameState {
  const waves: LaneWave[] = [];
  for (let i = 0; i < LANES_WAVES; i++) waves.push(buildLaneWave(rng, primary, fill, cultureId, waves[i - 1]));
  return {
    kind: 'MAREAS',
    prompt: lanePrompt(waves[0], 0),
    waves,
    wave: 0,
    stage: 'lee',
    stageMs: laneReadMs(fast),
    x: 0,
    dir: 1,
    crossed: [],
    passed: [],
    fast,
    needleMs: 1600,
    timeRemainingMs: 60_000
  };
}

export function lanePrompt(w: LaneWave, idx: number): string {
  return `🧵 MAREA ${idx + 1}/${LANES_WAVES}: ponte en el carril ${w.question} y cruza la cortina con DASH. [Códice: Guía del Guardián]`;
}

/** Los índices del grupo que responden a la pregunta (tiene que quedar uno solo). */
interface LaneQuestion {
  text: string;
  answers(g: CodexEntity[]): number[];
}

const LANE_QUESTIONS: LaneQuestion[] = [
  ...CODEX_CRITERIA.map((c) => ({
    text: `de una cultura ${c.phrase}`,
    // Con una ficha sin ese dato no se puede preguntar: sin respuesta
    answers: (g: CodexEntity[]) => (g.some((e) => entityMatches(e, c) === null) ? [] : indices(g, (e) => entityMatches(e, c) === true))
  })),
  { text: 'de la cultura más ANTIGUA', answers: (g) => indices(g, (e) => e.order === Math.min(...g.map((q) => q.order))) },
  { text: 'de la cultura más RECIENTE', answers: (g) => indices(g, (e) => e.order === Math.max(...g.map((q) => q.order))) }
];

function indices(g: CodexEntity[], ok: (e: CodexEntity) => boolean): number[] {
  return g.flatMap((e, i) => (ok(e) ? [i] : []));
}

function buildLaneWave(rng: SeededRng, primary: readonly CodexEntity[], fill: readonly CodexEntity[], cultureId: string | null, prev?: LaneWave): LaneWave {
  for (const pool of pools(primary, fill)) {
    for (const q of rng.shuffle(LANE_QUESTIONS)) {
      if (q.text === prev?.question) continue;
      const group = pickGroup(rng, pool, LANES, cultureId, (g) => q.answers(g).length === 1);
      if (group) return { question: q.text, lanes: group.map(glyphOf), safe: q.answers(group)[0] };
    }
  }
  const last = CODEX_ENTITIES.slice(0, LANES);
  return { question: 'de la cultura más ANTIGUA', lanes: last.map(glyphOf), safe: 0 };
}

/** Órbita Escudo: 4 orbes con un glifo y uno solo correcto (las mismas preguntas que las Mareas). */
export function buildOrbit(rng: SeededRng, primary: readonly CodexEntity[], fill: readonly CodexEntity[], cultureId: string | null, reverses: boolean): OrbitMinigameState {
  const q = buildLaneWave(rng, primary, fill, cultureId);
  return {
    kind: 'ORBITA',
    prompt:
      `🦀 ÓRBITA ESCUDO: golpea SOLO el orbe ${q.question}.` +
      (reverses ? ' Si golpeas al jefe, el giro se invierte.' : ' Espera a que la rotación lo acerque.') +
      ' [Códice: Guía del Guardián]',
    orbs: q.lanes,
    valid: q.safe,
    angle: rng.next() * Math.PI * 2,
    spin: rng.next() < 0.5 ? 1 : -1,
    reverses,
    reverseCdMs: 0,
    timeRemainingMs: ORBIT_TIME_MS
  };
}
