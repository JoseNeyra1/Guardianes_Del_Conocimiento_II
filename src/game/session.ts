import { GUEST_POOL, type QuestionPool } from '../rules/questionGen';

/**
 * SESIÓN DEL JUGADOR (v0.5.0): alumno de una clase (resultados guardados en Postgres)
 * o invitado (todos los temas, nada se guarda). Las llamadas a la API nunca bloquean
 * el juego: si fallan, se reintenta la próxima vez o se ignora.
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

export function startRunOnServer(): void {
  session.runId = null;
  if (!session.student) return;
  quiet(
    api<{ runId: number }>('/api/run/start', {}).then((r) => {
      session.runId = r.runId;
    })
  );
}

export function reportFloor(floor: number, victory = false): void {
  if (!session.student) return;
  quiet(api('/api/run/progress', { runId: session.runId, floor, victory }));
}

export function reportAnswers(answers: { questionId: string; topic: number; correct: boolean }[]): void {
  if (!session.student || answers.length === 0) return;
  quiet(api('/api/answers', { runId: session.runId, answers }));
}

export function reportCronica(topics: number[]): void {
  for (const t of topics) session.seen[t] = (session.seen[t] ?? 0) + 1;
  if (!session.student || topics.length === 0) return;
  quiet(api('/api/cronica', { topics }));
}
