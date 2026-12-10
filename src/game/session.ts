import { GUEST_POOL, type QuestionPool } from '../rules/questionGen';

/**
 * SESIÓN DEL JUGADOR (v0.5.0): alumno de una clase (resultados guardados en Postgres)
 * o invitado (todos los temas, nada se guarda). Las llamadas a la API nunca bloquean
 * el juego: si fallan por red o por el servidor se reintentan (v0.7.1) y, si no, se ignoran.
 */

export interface StudentInfo {
  name: string;
  className: string;
  code: string;
}

export const session: {
  student: StudentInfo | null;
  pool: QuestionPool;
  /** Veces que el alumno vio cada tema en hojas de la Crónica (partidas anteriores). */
  seen: Record<number, number>;
  runId: number | null;
} = {
  student: null,
  pool: GUEST_POOL,
  seen: {},
  runId: null
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

export async function api<T = unknown>(path: string, body?: unknown, method?: string): Promise<T> {
  const res = await fetch(path, {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'same-origin'
  });
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    /* respuesta vacía o no JSON */
  }
  if (!res.ok) {
    const msg = (data as { error?: string } | null)?.error ?? `Error ${res.status}`;
    throw new ApiError(res.status, msg);
  }
  return data as T;
}

interface MeResponse {
  student: { id: number; name: string };
  class: { name: string; code: string };
  pool: QuestionPool;
  seen: Record<string, number>;
}

/** Si la clase no marcó temas, se usan todos. */
function normalizePool(pool: QuestionPool): QuestionPool {
  return { ...pool, topics: pool.topics.length > 0 ? pool.topics : GUEST_POOL.topics };
}

/** Carga la sesión del alumno desde la cookie. Devuelve false si no hay sesión. */
export async function loadStudentSession(): Promise<boolean> {
  try {
    const me = await api<MeResponse>('/api/student/me');
    session.student = { name: me.student.name, className: me.class.name, code: me.class.code };
    session.pool = normalizePool(me.pool);
    session.seen = Object.fromEntries(Object.entries(me.seen).map(([k, v]) => [Number(k), v]));
    return true;
  } catch {
    return false;
  }
}

export function playAsGuest(): void {
  session.student = null;
  session.pool = GUEST_POOL;
  session.seen = {};
  session.runId = null;
}

export async function logout(): Promise<void> {
  try {
    await api('/api/student/logout', {});
  } finally {
    playAsGuest();
  }
}

/** ¿Hay servidor con base de datos? (si no, solo se puede jugar como invitado). */
export async function serverHasDb(): Promise<boolean> {
  try {
    const s = await api<{ db: boolean }>('/api/status');
    return s.db;
  } catch {
    return false;
  }
}

const quiet = (p: Promise<unknown>) => p.catch((err) => console.warn('[sesión]', err));

/**
 * v0.7.1: reintenta errores de red o del servidor (5xx) con espera creciente.
 * Los errores 4xx (sesión caducada, datos inválidos) no se reintentan.
 */
async function withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (err) {
      const retriable = !(err instanceof ApiError) || err.status >= 500;
      if (!retriable || i >= attempts) throw err;
      await new Promise((r) => setTimeout(r, 800 * 2 ** (i - 1)));
    }
  }
}

/**
 * v0.7.1: id de la partida en el servidor como promesa. Antes, lo que se enviaba
 * antes de que llegara la respuesta de /api/run/start salía con runId null y se perdía.
 */
let runIdReady: Promise<number | null> = Promise.resolve(null);

/** v0.12.8: la run de esta pestaña (para retomarla al recargar en plena partida). */
const RUN_KEY = 'gdc-run';

export function startRunOnServer(seed = ''): void {
  // v0.25.0: la partida anterior que siguiera abierta terminó cayendo (la run empieza de nuevo)
  closePartida('derrota');
  session.runId = null;
  try {
    sessionStorage.removeItem(RUN_KEY);
  } catch {
    /* sin almacenamiento */
  }
  flushAnswers(); // lo pendiente pertenece a la partida anterior
  flushEvents();
  if (!session.student) {
    runIdReady = Promise.resolve(null);
    return;
  }
  openPartida();
  runIdReady = withRetry(() => api<{ runId: number }>('/api/run/start', {}))
    .then((r) => {
      session.runId = r.runId;
      try {
        sessionStorage.setItem(RUN_KEY, JSON.stringify({ seed, runId: r.runId }));
      } catch {
        /* sin almacenamiento */
      }
      return r.runId;
    })
    .catch((err) => {
      console.warn('[sesión]', err);
      return null;
    });
}

/** v0.12.8: se volvió a una partida en curso: sigue con su run (si esta pestaña la conocía). */
export function resumeRunOnServer(seed: string): void {
  let runId: number | null = null;
  try {
    const saved = JSON.parse(sessionStorage.getItem(RUN_KEY) ?? 'null') as { seed: string; runId: number } | null;
    if (saved && saved.seed === seed && typeof saved.runId === 'number') runId = saved.runId;
  } catch {
    /* sin almacenamiento */
  }
  session.runId = runId;
  runIdReady = Promise.resolve(runId);
  openPartida();
}

export function reportFloor(floor: number, victory = false): void {
  if (!session.student) return;
  const ready = runIdReady;
  quiet(ready.then((runId) => withRetry(() => api('/api/run/progress', { runId, floor, victory }))));
}

export type AnswerReport = { questionId: string; topic: number; correct: boolean };

/** v0.7.1: las respuestas se juntan y se envían en lote (antes, un POST por pregunta). */
const pendingAnswers: AnswerReport[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
const ANSWER_FLUSH_MS = 2000;
const MAX_ANSWERS_PER_POST = 20; // el servidor acepta hasta 20 por petición

export function reportAnswers(answers: AnswerReport[]): void {
  if (!session.student || answers.length === 0) return;
  pendingAnswers.push(...answers);
  if (pendingAnswers.length >= MAX_ANSWERS_PER_POST) {
    flushAnswers();
  } else if (!flushTimer) {
    flushTimer = setTimeout(flushAnswers, ANSWER_FLUSH_MS);
  }
}

function flushAnswers(): void {
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = null;
  if (pendingAnswers.length === 0) return;
  const ready = runIdReady;
  while (pendingAnswers.length > 0) {
    const batch = pendingAnswers.splice(0, MAX_ANSWERS_PER_POST);
    quiet(ready.then((runId) => withRetry(() => api('/api/answers', { runId, answers: batch }))));
  }
}

// ── v0.25.0: telemetría del aula (/api/events → tabla game_events) ──

/** Tipos que acepta el servidor (server/telemetry.mjs). */
export type ClassroomEventType = 'acertijo' | 'codice' | 'hoja' | 'sello' | 'muerte' | 'partida';
export interface ClassroomEvent {
  type: ClassroomEventType;
  data: Record<string, unknown>;
}

const pendingEvents: ClassroomEvent[] = [];
let eventTimer: ReturnType<typeof setTimeout> | null = null;
const EVENT_FLUSH_MS = 3000;
const MAX_EVENTS_PER_POST = 30;

/** Un evento del aula (solo alumnos: los invitados no guardan nada). Salen en lote. */
export function reportEvent(type: ClassroomEventType, data: Record<string, unknown>): void {
  if (!session.student) return;
  pendingEvents.push({ type, data });
  if (pendingEvents.length >= MAX_EVENTS_PER_POST) flushEvents();
  else if (!eventTimer) eventTimer = setTimeout(flushEvents, EVENT_FLUSH_MS);
}

export function flushEvents(): void {
  if (eventTimer) clearTimeout(eventTimer);
  eventTimer = null;
  if (pendingEvents.length === 0) return;
  const ready = runIdReady;
  while (pendingEvents.length > 0) {
    const batch = pendingEvents.splice(0, MAX_EVENTS_PER_POST);
    quiet(ready.then((runId) => withRetry(() => api('/api/events', { runId, events: batch }))));
  }
}

/** Lo pendiente al cerrar la pestaña (sendBeacon sobrevive al cierre). */
function beaconEvents(): void {
  if (eventTimer) clearTimeout(eventTimer);
  eventTimer = null;
  if (!session.student || pendingEvents.length === 0) return;
  const batch = pendingEvents.splice(0, MAX_EVENTS_PER_POST);
  const payload = JSON.stringify({ runId: session.runId, events: batch });
  const sent = navigator.sendBeacon?.('/api/events', new Blob([payload], { type: 'application/json' }));
  if (!sent) pendingEvents.unshift(...batch);
}

/**
 * La partida en curso, para el evento «partida» al terminar: cuándo empezó y el piso máximo. La
 * clase y los compañeros los pone quien la cierra (`partidaInfo`, desde el oyente del servidor).
 */
let partida: { startedAt: number; floor: number } | null = null;
let partidaInfo: () => { classId: string; partners: string[] } = () => ({ classId: '', partners: [] });

let beforeLeave: () => void = () => {};

/** v0.25.0: lo que hay que anotar antes de irse de la página (el Códice abierto). */
export function setBeforeLeave(fn: () => void): void {
  beforeLeave = fn;
}

export function setPartidaInfo(fn: () => { classId: string; partners: string[] }): void {
  partidaInfo = fn;
}

function openPartida(): void {
  partida = { startedAt: Date.now(), floor: 1 };
}

export function notePartidaFloor(floor: number): void {
  if (partida) partida.floor = Math.max(partida.floor, floor);
}

/** Cierra la partida en curso con su resultado (y el tiempo jugado). Sin partida abierta, nada. */
export function closePartida(result: 'victoria' | 'derrota' | 'salida'): void {
  if (!partida) return;
  const p = partida;
  partida = null;
  reportEvent('partida', { ...partidaInfo(), ms: Date.now() - p.startedAt, floor: p.floor, result });
}

// Al cerrar o cambiar de pestaña, lo pendiente sale con sendBeacon (sobrevive al cierre).
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    // v0.25.0: irse a media partida la cierra como «salida» (antes, lo que quedó del Códice abierto)
    beforeLeave();
    closePartida('salida');
    beaconEvents();
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = null;
    if (!session.student || pendingAnswers.length === 0) return;
    const batch = pendingAnswers.splice(0, MAX_ANSWERS_PER_POST);
    const payload = JSON.stringify({ runId: session.runId, answers: batch });
    const sent = navigator.sendBeacon?.('/api/answers', new Blob([payload], { type: 'application/json' }));
    if (!sent) pendingAnswers.unshift(...batch);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushAnswers();
      flushEvents();
    }
  });
}

export function reportCronica(topics: number[]): void {
  for (const t of topics) session.seen[t] = (session.seen[t] ?? 0) + 1;
  if (!session.student || topics.length === 0) return;
  quiet(api('/api/cronica', { topics }));
}
