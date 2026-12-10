import { CLASS_BY_ID, type ClassId } from '../data/classCatalog';
import { CODEX_ENTITIES } from '../data/codexEntities';
import { CODEX_PAGES } from '../data/codexPages';
import { PUZZLE_FORMATS, type PuzzleKind } from '../rules/puzzleRules';

/**
 * v0.25.1: KPIs DEL AULA. Resume la telemetría de la 0.25.0 (tabla `game_events`) en lo que muestra
 * el panel: resumen, semáforo, alertas, matriz de dominio y ficha del alumno. Mide desarrollo y uso,
 * nunca notas. Funciones puras: el panel y las pruebas les pasan los eventos tal como llegan de la API.
 */

// ───────────────────────────── Entrada ─────────────────────────────
export interface KpiStudent {
  id: number;
  name: string;
  last_seen: string | null;
  runs: number;
  max_floor: number;
  victories: number;
}

/** Un evento tal como lo manda `/api/teacher/classes/:id/kpis`. */
export interface KpiEvent {
  s: number;
  r: number | null;
  t: 'acertijo' | 'codice' | 'hoja' | 'sello' | 'muerte' | 'partida';
  d: Record<string, unknown>;
  at: string;
}

// ───────────────────────────── Umbrales ─────────────────────────────
export const KPI_RULES = {
  /** Días sin jugar para la alerta de inactivo (el panel deja cambiarlo). */
  inactiveDays: 7,
  /** Activo = jugó en los últimos N días. */
  activeDays: 7,
  /** Una doble página cuenta como leída desde estos ms. */
  readMs: 2000,
  /** Impulsivo: al menos estos errores en acertijos y ninguna lectura del Códice. */
  impulsiveMistakes: 6,
  impulsiveMinPuzzles: 3,
  /** Bloqueado en combate: resuelve sin errores al menos esta fracción... */
  blockedCleanRate: 0.6,
  blockedMinPuzzles: 3,
  /** ...pero cae estas veces contra el mismo jefe. */
  blockedDeaths: 2,
  /** Semáforo: verde desde 70 % sin errores, rojo por debajo de 40 %. */
  greenFrom: 0.7,
  redBelow: 0.4,
  /** Mínimo de salas para pintar el semáforo de un formato o una ficha. */
  minSample: 3
} as const;

// ───────────────────────────── Fichas y hojas ─────────────────────────────
/**
 * v0.25.3: las fichas que mide la matriz. Por defecto, las 10 culturas de prueba; con contenido de la
 * clase, las fichas de sus bloques activos (ids `t<n>`, como en el juego).
 */
export interface KpiEntity {
  id: string;
  name: string;
  shortName: string;
}
export const TEST_CATALOG: readonly KpiEntity[] = CODEX_ENTITIES.map((e) => ({ id: e.id, name: e.name, shortName: e.shortName }));
/** Hojas de la Guía que tratan todas las fichas (cronología, regiones, reliquias). */
const ALL_ENTITY_PAGES = new Set(['hoja_cronologia', 'hoja_regiones', 'hoja_reliquias']);
const PAGE_SECTION = new Map(CODEX_PAGES.map((p) => [p.id, p.section as string]));

/** Las fichas que trata una hoja del Códice (vacío si no trata ninguna). */
export function entitiesOfPage(pageId: string, ids: ReadonlySet<string> = new Set(TEST_CATALOG.map((e) => e.id))): string[] {
  const ENTITY_IDS = ids;
  if (ALL_ENTITY_PAGES.has(pageId)) return [...ENTITY_IDS];
  // v0.25.3: la hoja de una ficha del profesor (sección «Fichas de la clase»)
  if (pageId.startsWith('ficha_')) return ENTITY_IDS.has(pageId.slice(6)) ? [pageId.slice(6)] : [];
  const section = PAGE_SECTION.get(pageId) ?? pageId.split('_')[0];
  return ENTITY_IDS.has(section) ? [section] : [];
}

export function puzzleTitle(kind: string): string {
  return PUZZLE_FORMATS[kind as PuzzleKind]?.title ?? kind;
}

export function className(id: string): string {
  return CLASS_BY_ID[id as ClassId]?.name ?? (id || '—');
}

// ───────────────────────────── Por alumno ─────────────────────────────
export type MasteryState = 'gris' | 'ambar' | 'azul' | 'verde';
export type Profile = 'investigador' | 'impulsivo' | 'equilibrado' | 'sin datos';

export interface PartidaRow {
  at: string;
  classId: string;
  ms: number;
  floor: number;
  result: string;
  partners: string[];
}

export interface StudentKpis {
  id: number;
  name: string;
  lastActive: number | null;
  playMs: number;
  puzzles: number;
  cleanPuzzles: number;
  mistakes: number;
  seals: number;
  sealsOk: number;
  codexReads: number;
  codexMs: number;
  pagesFound: number;
  deaths: number;
  /** Caídas por jefe (nombre → veces). */
  bossDeaths: Record<string, number>;
  favoriteClass: string | null;
  profile: Profile;
  partidas: PartidaRow[];
  mastery: Record<string, MasteryState>;
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

function profileOf(k: Pick<StudentKpis, 'puzzles' | 'cleanPuzzles' | 'codexReads' | 'mistakes'>): Profile {
  if (k.puzzles === 0 && k.codexReads === 0) return 'sin datos';
  const readsPerPuzzle = k.codexReads / Math.max(1, k.puzzles);
  const clean = k.puzzles ? k.cleanPuzzles / k.puzzles : 0;
  if (k.codexReads === 0 && k.mistakes >= KPI_RULES.impulsiveMistakes / 2) return 'impulsivo';
  if (readsPerPuzzle >= 0.5 && clean >= 0.5) return 'investigador';
  if (readsPerPuzzle < 0.2 && clean < 0.5) return 'impulsivo';
  return 'equilibrado';
}

export function studentKpis(st: KpiStudent, events: readonly KpiEvent[], catalog: readonly KpiEntity[] = TEST_CATALOG): StudentKpis {
  const ENTITY_IDS = new Set(catalog.map((e) => e.id));
  const k: StudentKpis = {
    id: st.id,
    name: st.name,
    lastActive: st.last_seen ? Date.parse(st.last_seen) : null,
    playMs: 0,
    puzzles: 0,
    cleanPuzzles: 0,
    mistakes: 0,
    seals: 0,
    sealsOk: 0,
    codexReads: 0,
    codexMs: 0,
    pagesFound: 0,
    deaths: 0,
    bossDeaths: {},
    favoriteClass: null,
    profile: 'sin datos',
    partidas: [],
    mastery: {}
  };
  const found = new Set<string>();
  const read = new Set<string>();
  const failed = new Set<string>();
  const clean = new Set<string>();
  const classMs: Record<string, number> = {};
  /** El último jefe visto en cada run (los sellos lo dicen): a quién se le atribuye una caída. */
  const bossOfRun = new Map<string, string>();
  // Primero los sellos: la caída se atribuye al jefe de esa run y ese piso, aunque llegue antes que el sello
  for (const e of events) {
    if (e.s === st.id && e.t === 'sello' && typeof e.d?.boss === 'string') bossOfRun.set(`${e.r}:${num(e.d.floor)}`, e.d.boss);
  }
  for (const e of events) {
    if (e.s !== st.id) continue;
    const at = Date.parse(e.at);
    if (Number.isFinite(at)) k.lastActive = Math.max(k.lastActive ?? 0, at);
    const d = e.d ?? {};
    switch (e.t) {
      case 'acertijo': {
        const mistakes = num(d.mistakes);
        k.puzzles++;
        k.mistakes += mistakes;
        if (mistakes === 0) k.cleanPuzzles++;
        for (const id of strs(d.pieces)) {
          if (!ENTITY_IDS.has(id)) continue;
          found.add(id);
          (mistakes === 0 ? clean : failed).add(id);
        }
        break;
      }
      case 'codice': {
        k.codexMs += num(d.ms);
        let didRead = false;
        for (const sp of Array.isArray(d.pages) ? d.pages : []) {
          const spread = sp as { ms?: unknown; pages?: unknown };
          if (num(spread.ms) < KPI_RULES.readMs) continue;
          didRead = true;
          for (const page of strs(spread.pages)) for (const id of entitiesOfPage(page, ENTITY_IDS)) read.add(id);
        }
        if (didRead) k.codexReads++;
        break;
      }
      case 'hoja': {
        k.pagesFound++;
        for (const id of entitiesOfPage(String(d.page ?? ''), ENTITY_IDS)) found.add(id);
        break;
      }
      case 'sello': {
        k.seals++;
        if (d.ok === true) k.sealsOk++;
        break;
      }
      case 'muerte': {
        k.deaths++;
        if (d.cause === 'jefe' || d.cause === 'sello') {
          const floor = num(d.floor);
          const boss = bossOfRun.get(`${e.r}:${floor}`) ?? `Jefe del piso ${floor || '?'}`;
          k.bossDeaths[boss] = (k.bossDeaths[boss] ?? 0) + 1;
        }
        break;
      }
      case 'partida': {
        const ms = num(d.ms);
        const classId = typeof d.classId === 'string' ? d.classId : '';
        k.playMs += ms;
        if (classId) classMs[classId] = (classMs[classId] ?? 0) + ms;
        k.partidas.push({ at: e.at, classId, ms, floor: num(d.floor), result: String(d.result ?? ''), partners: strs(d.partners) });
        break;
      }
    }
  }
  k.favoriteClass = Object.entries(classMs).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  k.profile = profileOf(k);
  k.partidas.reverse(); // la más reciente primero
  for (const id of ENTITY_IDS) {
    // verde: resuelta sin errores · azul: leída, pendiente o fallada · ámbar: encontrada sin leer · gris: no encontrada
    k.mastery[id] = clean.has(id) ? 'verde' : read.has(id) ? 'azul' : found.has(id) || failed.has(id) ? 'ambar' : 'gris';
  }
  return k;
}

// ───────────────────────────── La clase ─────────────────────────────
export type Light = 'verde' | 'ambar' | 'rojo' | 'gris';

export interface LightRow {
  id: string;
  label: string;
  puzzles: number;
  clean: number;
  mistakes: number;
  light: Light;
}

export interface Alert {
  kind: 'inactivo' | 'impulsivo' | 'bloqueado';
  studentId: number;
  name: string;
  detail: string;
}

export interface ClassKpis {
  students: StudentKpis[];
  summary: {
    total: number;
    active: number;
    /** Tiempo jugado promedio por alumno que jugó (ms). */
    avgPlayMs: number;
    puzzles: number;
    cleanPct: number | null;
    seals: number;
    sealsOkPct: number | null;
    /** De los que jugaron, cuántos leyeron el Códice al menos una vez. */
    codexReadersPct: number | null;
    played: number;
  };
  formats: LightRow[];
  entities: LightRow[];
  alerts: Alert[];
}

export function lightOf(clean: number, total: number): Light {
  if (total < KPI_RULES.minSample) return 'gris';
  const r = clean / total;
  return r >= KPI_RULES.greenFrom ? 'verde' : r < KPI_RULES.redBelow ? 'rojo' : 'ambar';
}

const pctOf = (a: number, b: number): number | null => (b > 0 ? Math.round((a / b) * 100) : null);
const DAY = 24 * 60 * 60 * 1000;

export function classKpis(
  students: readonly KpiStudent[],
  events: readonly KpiEvent[],
  now = Date.now(),
  inactiveDays: number = KPI_RULES.inactiveDays,
  catalog: readonly KpiEntity[] = TEST_CATALOG
): ClassKpis {
  const byStudent = new Map<number, KpiEvent[]>();
  for (const e of events) {
    const list = byStudent.get(e.s);
    if (list) list.push(e);
    else byStudent.set(e.s, [e]);
  }
  const ks = students.map((st) => studentKpis(st, byStudent.get(st.id) ?? [], catalog));
  const played = ks.filter((k) => k.playMs > 0 || k.puzzles > 0 || k.partidas.length > 0);
  const sum = (f: (k: StudentKpis) => number) => ks.reduce((a, k) => a + f(k), 0);

  // Semáforo por formato y por ficha (de peor a mejor)
  const fmt = new Map<string, LightRow>();
  const ent = new Map<string, LightRow>();
  const bump = (m: Map<string, LightRow>, id: string, label: string, mistakes: number) => {
    const row = m.get(id) ?? { id, label, puzzles: 0, clean: 0, mistakes: 0, light: 'gris' as Light };
    row.puzzles++;
    row.mistakes += mistakes;
    if (mistakes === 0) row.clean++;
    m.set(id, row);
  };
  const entityName = new Map(catalog.map((e) => [e.id, e.name]));
  for (const e of events) {
    if (e.t !== 'acertijo') continue;
    const mistakes = num(e.d.mistakes);
    const kind = String(e.d.kind ?? '?');
    bump(fmt, kind, puzzleTitle(kind), mistakes);
    for (const id of new Set(strs(e.d.pieces))) if (entityName.has(id)) bump(ent, id, entityName.get(id)!, mistakes);
  }
  const sortLights = (m: Map<string, LightRow>) =>
    [...m.values()]
      .map((r) => ({ ...r, light: lightOf(r.clean, r.puzzles) }))
      .sort((a, b) => a.clean / a.puzzles - b.clean / b.puzzles || b.puzzles - a.puzzles);

  // Alertas
  const alerts: Alert[] = [];
  for (const k of ks) {
    const idle = k.lastActive === null ? null : Math.floor((now - k.lastActive) / DAY);
    if (idle === null) alerts.push({ kind: 'inactivo', studentId: k.id, name: k.name, detail: 'Nunca jugó.' });
    else if (idle >= inactiveDays) alerts.push({ kind: 'inactivo', studentId: k.id, name: k.name, detail: `${idle} días sin jugar.` });
    if (k.puzzles >= KPI_RULES.impulsiveMinPuzzles && k.mistakes >= KPI_RULES.impulsiveMistakes && k.codexReads === 0) {
      alerts.push({
        kind: 'impulsivo',
        studentId: k.id,
        name: k.name,
        detail: `${k.mistakes} errores en ${k.puzzles} salas y nunca leyó el Códice.`
      });
    }
    const worst = Object.entries(k.bossDeaths).sort((a, b) => b[1] - a[1])[0];
    if (
      worst &&
      worst[1] >= KPI_RULES.blockedDeaths &&
      k.puzzles >= KPI_RULES.blockedMinPuzzles &&
      k.cleanPuzzles / k.puzzles >= KPI_RULES.blockedCleanRate
    ) {
      alerts.push({
        kind: 'bloqueado',
        studentId: k.id,
        name: k.name,
        detail: `Resuelve ${pctOf(k.cleanPuzzles, k.puzzles)}% de las salas sin errores, pero cayó ${worst[1]} veces contra ${worst[0]}.`
      });
    }
  }

  const puzzles = sum((k) => k.puzzles);
  const seals = sum((k) => k.seals);
  return {
    students: ks,
    summary: {
      total: ks.length,
      active: ks.filter((k) => k.lastActive !== null && now - k.lastActive < KPI_RULES.activeDays * DAY).length,
      avgPlayMs: played.length ? Math.round(sum((k) => k.playMs) / played.length) : 0,
      puzzles,
      cleanPct: pctOf(sum((k) => k.cleanPuzzles), puzzles),
      seals,
      sealsOkPct: pctOf(sum((k) => k.sealsOk), seals),
      codexReadersPct: pctOf(played.filter((k) => k.codexReads > 0).length, played.length),
      played: played.length
    },
    formats: sortLights(fmt),
    entities: sortLights(ent),
    alerts
  };
}

/** «1 h 05 min», «12 min», «40 s». */
export function durationText(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
}

/** El reporte de KPIs para Excel (sin notas): una fila por alumno. Separador «;» y BOM para las tildes. */
export function kpiCsv(k: ClassKpis): string {
  const cell = (v: string | number) => {
    const s = String(v);
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = [
    'Alumno',
    'Tiempo jugado (min)',
    'Partidas',
    'Clase favorita',
    'Salas resueltas',
    'Salas sin errores (%)',
    'Sellos superados',
    'Lecturas del Códice',
    'Hojas recogidas',
    'Caídas',
    'Perfil',
    'Fichas resueltas sin errores',
    'Última actividad'
  ];
  const rows = k.students.map((s) => [
    s.name,
    Math.round(s.playMs / 60000),
    s.partidas.length,
    s.favoriteClass ? className(s.favoriteClass) : '',
    s.puzzles,
    s.puzzles ? `${pctOf(s.cleanPuzzles, s.puzzles)}%` : '',
    s.seals ? `${s.sealsOk}/${s.seals}` : '',
    s.codexReads,
    s.pagesFound,
    s.deaths,
    s.profile,
    Object.values(s.mastery).filter((m) => m === 'verde').length,
    s.lastActive ? new Date(s.lastActive).toLocaleDateString('es-PE') : ''
  ]);
  return '﻿' + [header, ...rows].map((r) => r.map(cell).join(';')).join('\r\n');
}
