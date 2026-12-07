/**
 * v0.12.2: PROTOCOLO de red entre el navegador y el servidor de partidas. Lo usan los dos
 * lados (el servidor lo carga compilado desde `dist-server/`), así que sigue las reglas de
 * `src/sim/`: sin Phaser, sin DOM y sin `node:*`.
 *
 * Cada mensaje viaja como JSON con su tipo en `t` (un número corto, ver `MSG`). Si cliente y
 * servidor no tienen la misma `PROTOCOL_VERSION`, el servidor responde con el error `VERSION`
 * y cierra: el navegador pide recargar la página.
 */

/** Súbela cuando cambie la forma de un mensaje (el cliente viejo deberá recargar). */
export const PROTOCOL_VERSION = 1;

/** Ruta del WebSocket en el mismo servidor y puerto que el juego y la API. */
export const WS_PATH = '/ws';

/** Ritmo del bucle del servidor (pasos por segundo) que se anuncia al conectar. */
export const SERVER_TICK_HZ = 20;

/** Tamaño máximo de un mensaje del cliente (bytes). Uno más grande cierra la conexión. */
export const MAX_CLIENT_MESSAGE_BYTES = 4096;

/** Tiempo que tiene el cliente para presentarse (`hello`) al conectar. */
export const HELLO_TIMEOUT_MS = 5000;

/** Tipos de mensaje. Los números no se reutilizan: un tipo retirado deja su número libre para siempre. */
export const MSG = {
  /** Cliente → servidor: se presenta con su versión del protocolo. */
  hello: 1,
  /** Servidor → cliente: quién es el jugador para el servidor y cómo corre el servidor. */
  welcome: 2,
  /** Servidor → cliente: algo salió mal (a veces cierra la conexión después). */
  error: 3,
  /** Cliente → servidor: mide la latencia. */
  ping: 4,
  /** Servidor → cliente: respuesta al ping con la hora del servidor. */
  pong: 5
} as const;

export type PlayerKind = 'alumno' | 'invitado';

export type NetErrorCode =
  /** El cliente tiene otra versión del protocolo: recargar la página. */
  | 'VERSION'
  /** Mensaje mal formado o de un tipo que no corresponde ahora. */
  | 'BAD_MESSAGE'
  /** No se presentó a tiempo. */
  | 'HELLO_TIMEOUT'
  /** Demasiados mensajes por segundo. */
  | 'FLOOD'
  /** El servidor se está apagando (redespliegue). */
  | 'SHUTDOWN';

export type ClientMsg = { t: typeof MSG.hello; v: number } | { t: typeof MSG.ping; at: number };

export interface WelcomeMsg {
  t: typeof MSG.welcome;
  /** Id del jugador en el servidor: `a:<id>` para un alumno, `g:<id>` para un invitado. */
  id: string;
  kind: PlayerKind;
  v: number;
  tickHz: number;
  serverTime: number;
}

export type ServerMsg =
  | WelcomeMsg
  | { t: typeof MSG.error; code: NetErrorCode; msg: string }
  | { t: typeof MSG.pong; at: number; serverTime: number };

export function encode(msg: ClientMsg | ServerMsg): string {
  return JSON.stringify(msg);
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const ERROR_CODES: readonly NetErrorCode[] = ['VERSION', 'BAD_MESSAGE', 'HELLO_TIMEOUT', 'FLOOD', 'SHUTDOWN'];

function parse(raw: string): Record<string, unknown> | null {
  try {
    const x: unknown = JSON.parse(raw);
    return isObj(x) && isNum(x.t) ? x : null;
  } catch {
    return null;
  }
}

/** Lee un mensaje del cliente (en el servidor). null si no es válido: nunca confiar en el cliente. */
export function decodeClient(raw: string): ClientMsg | null {
  if (raw.length > MAX_CLIENT_MESSAGE_BYTES) return null;
  const m = parse(raw);
  if (!m) return null;
  switch (m.t) {
    case MSG.hello:
      return isNum(m.v) ? { t: MSG.hello, v: m.v } : null;
    case MSG.ping:
      return isNum(m.at) ? { t: MSG.ping, at: m.at } : null;
    default:
      return null;
  }
}

/** Lee un mensaje del servidor (en el navegador). */
export function decodeServer(raw: string): ServerMsg | null {
  const m = parse(raw);
  if (!m) return null;
  switch (m.t) {
    case MSG.welcome:
      if (typeof m.id !== 'string' || (m.kind !== 'alumno' && m.kind !== 'invitado')) return null;
      if (!isNum(m.v) || !isNum(m.tickHz) || !isNum(m.serverTime)) return null;
      return { t: MSG.welcome, id: m.id, kind: m.kind, v: m.v, tickHz: m.tickHz, serverTime: m.serverTime };
    case MSG.error:
      if (typeof m.msg !== 'string' || !ERROR_CODES.includes(m.code as NetErrorCode)) return null;
      return { t: MSG.error, code: m.code as NetErrorCode, msg: m.msg };
    case MSG.pong:
      return isNum(m.at) && isNum(m.serverTime) ? { t: MSG.pong, at: m.at, serverTime: m.serverTime } : null;
    default:
      return null;
  }
}
