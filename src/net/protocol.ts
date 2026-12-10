/**
 * v0.12.2: PROTOCOLO de red entre el navegador y el servidor de partidas. Lo usan los dos
 * lados (el servidor lo carga compilado desde `dist-server/`), así que sigue las reglas de
 * `src/sim/`: sin Phaser, sin DOM y sin `node:*`.
 *
 * Cada mensaje viaja como JSON con su tipo en `t` (un número corto, ver `MSG`). Si cliente y
 * servidor no tienen la misma `PROTOCOL_VERSION`, el servidor responde con el error `VERSION`
 * y cierra: el navegador pide recargar la página.
 */

import { isClassId } from '../data/classCatalog';
import type { PlayerCommand } from '../sim/commands';
import type { SimEvent } from '../sim/events';
import type { ActionFail, RunAction } from '../sim/run/actions';
import { LOBBY_FAIL_TEXT, type LobbyFail, type LobbyPlayer, type LobbyRoom, type RoomState } from './lobby';
import type { DebugOp } from '../sim/run/debug';
import { readAction, readCommand, readDebug } from './matchRunner';
import type { MatchSnapshot } from './replica';

/** Súbela cuando cambie la forma de un mensaje (el cliente viejo deberá recargar). v2: lobby (0.12.3). v3: partida en el servidor (0.12.4). v4: réplica completa y depuración (0.12.6). v5: carga en el pong (0.12.8). v6: cooperativo, la foto trae `acks` por jugador y la bolsa del grupo (0.13.1). v7: caer y revivir, `downed` en cada jugador y los eventos `playerRevived` y `partyWiped` (0.13.2). v8: salidas, `away` en cada jugador y el evento `playerLeft` (0.13.5). v9: réplica declarada, las entidades viajan como lista de ids + solo lo que cambió, y los arbustos aparte del mapa (0.14.4). */
export const PROTOCOL_VERSION = 9;

/** Ruta del WebSocket en el mismo servidor y puerto que el juego y la API. */
export const WS_PATH = '/ws';

/** Ritmo del servidor (v0.15.0: 30 ticks/s, 2 pasos por tick): vive en `tickRate.ts`. */
export { SERVER_TICK_HZ, SIM_STEPS_PER_TICK } from './tickRate';

/** Comandos como máximo en un mensaje `input` (el navegador manda 1 o 2 por cuadro). */
export const MAX_INPUT_COMMANDS = 8;

/** Tamaño máximo de un mensaje del cliente (bytes). Uno más grande cierra la conexión. */
export const MAX_CLIENT_MESSAGE_BYTES = 4096;

declare const __DATA_HASH__: string | undefined;
/**
 * v0.14.7: huella de los datos del juego (`src/data/`, ver `vite.dataHash.mjs`), puesta por Vite
 * al compilar. Va en el `hello`: si no coincide con la del servidor, hay que recargar la página.
 * En desarrollo y en los tests vale 'dev' y no se compara.
 */
export const DATA_HASH: string = typeof __DATA_HASH__ === 'string' ? __DATA_HASH__ : 'dev';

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
  pong: 5,
  // v0.12.3: lobby
  /** Cliente → servidor: crea una partida (el servidor da el código). */
  createRoom: 10,
  /** Cliente → servidor: se une con un código. */
  joinRoom: 11,
  /** Cliente → servidor: sale de su partida. */
  leaveRoom: 12,
  /** Cliente → servidor: elige clase. */
  pickClass: 13,
  /** Cliente → servidor: listo / no listo. */
  setReady: 14,
  /** Cliente → servidor: el anfitrión empieza la run. */
  startMatch: 15,
  /** Cliente → servidor: el anfitrión vuelve de los resultados a la sala. */
  backToLobby: 16,
  /** Cliente → servidor (v0.12.4): comandos de entrada (movimiento, apuntado, botones) con su seq. */
  input: 30,
  /** Cliente → servidor: acción de menú o consumible, con un id para la respuesta. */
  action: 31,
  /** Cliente → servidor (v0.12.6): orden del panel de depuración (si el servidor las permite). */
  debug: 32,
  /** Servidor → cliente: foto del estado de la partida (20 por segundo). */
  snapshot: 40,
  /** Servidor → cliente: eventos de juego de un tick (golpes, cofres, salas, pisos…). */
  events: 41,
  /** Servidor → cliente: respuesta a una acción. */
  actionResult: 42,
  /** Servidor → cliente: cómo está su sala (null: no está en ninguna). */
  room: 20,
  /** Servidor → cliente: no se pudo hacer lo que pidió en el lobby. */
  lobbyError: 21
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
  | 'SHUTDOWN'
  /** v0.14.7: hay demasiados jugadores conectados; el navegador reintenta solo. */
  | 'FULL';

export type ClientMsg =
  /** v0.14.7: `h` = huella de los datos del juego (`DATA_HASH`). */
  | { t: typeof MSG.hello; v: number; h?: string; fresh?: boolean }
  /** v0.14.6: `rtt` = el último ida y vuelta que midió el navegador (el servidor lo junta para medir). */
  | { t: typeof MSG.ping; at: number; rtt?: number }
  | { t: typeof MSG.createRoom }
  | { t: typeof MSG.joinRoom; code: string }
  | { t: typeof MSG.leaveRoom }
  | { t: typeof MSG.pickClass; classId: string }
  | { t: typeof MSG.setReady; ready: boolean }
  | { t: typeof MSG.startMatch }
  | { t: typeof MSG.backToLobby }
  | { t: typeof MSG.input; cmds: PlayerCommand[] }
  | { t: typeof MSG.action; id: number; action: RunAction }
  | { t: typeof MSG.debug; op: DebugOp };

export interface WelcomeMsg {
  t: typeof MSG.welcome;
  /** Id del jugador en el servidor: `a:<id>` para un alumno, `g:<id>` para un invitado. */
  id: string;
  kind: PlayerKind;
  v: number;
  tickHz: number;
  serverTime: number;
  /** v0.12.6: el servidor acepta las órdenes de depuración (en desarrollo o con `GAME_DEBUG=1`). */
  debug: boolean;
}

export type ServerMsg =
  | WelcomeMsg
  | { t: typeof MSG.error; code: NetErrorCode; msg: string }
  /** v0.12.8: con la carga: ms del último tick de todas las partidas y de la suya (null: sin partida). */
  | { t: typeof MSG.pong; at: number; serverTime: number; tickMs: number; matchTickMs: number | null }
  | { t: typeof MSG.room; room: LobbyRoomView | null }
  | { t: typeof MSG.lobbyError; code: LobbyFail; msg: string }
  | { t: typeof MSG.snapshot; s: MatchSnapshot }
  | { t: typeof MSG.events; tick: number; events: SimEvent[] }
  | { t: typeof MSG.actionResult; id: number; ok: boolean; reason?: ActionFail };

/** La sala como la ve el jugador (la misma forma que `LobbyRoom`). */
export type LobbyRoomView = LobbyRoom;

export function encode(msg: ClientMsg | ServerMsg): string {
  return JSON.stringify(msg);
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isStr = (x: unknown, max: number): x is string => typeof x === 'string' && x.length <= max;
const ERROR_CODES: readonly NetErrorCode[] = ['VERSION', 'BAD_MESSAGE', 'HELLO_TIMEOUT', 'FLOOD', 'SHUTDOWN', 'FULL'];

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
      if (!isNum(m.v)) return null;
      // v0.26.3: `fresh` = primera presentación de esta carga de la página (el invitado empieza de cero)
      return {
        t: MSG.hello,
        v: m.v,
        ...(typeof m.h === 'string' && m.h.length <= 64 ? { h: m.h } : {}),
        ...(m.fresh === true ? { fresh: true } : {})
      };
    case MSG.ping:
      if (!isNum(m.at)) return null;
      return isNum(m.rtt) && m.rtt >= 0 && m.rtt < 60_000 ? { t: MSG.ping, at: m.at, rtt: m.rtt } : { t: MSG.ping, at: m.at };
    case MSG.createRoom:
    case MSG.leaveRoom:
    case MSG.startMatch:
    case MSG.backToLobby:
      return { t: m.t };
    case MSG.input: {
      if (!Array.isArray(m.cmds) || m.cmds.length === 0 || m.cmds.length > MAX_INPUT_COMMANDS) return null;
      const cmds: PlayerCommand[] = [];
      for (const c of m.cmds) {
        const cmd = readCommand(c);
        if (!cmd) return null;
        cmds.push(cmd);
      }
      return { t: MSG.input, cmds };
    }
    case MSG.action: {
      const action = readAction(m.action);
      return isNum(m.id) && action ? { t: MSG.action, id: m.id, action } : null;
    }
    case MSG.debug: {
      const op = readDebug(m.op);
      return op ? { t: MSG.debug, op } : null;
    }
    case MSG.joinRoom:
      return isStr(m.code, 16) ? { t: MSG.joinRoom, code: m.code } : null;
    case MSG.pickClass:
      return isStr(m.classId, 24) ? { t: MSG.pickClass, classId: m.classId } : null;
    case MSG.setReady:
      return typeof m.ready === 'boolean' ? { t: MSG.setReady, ready: m.ready } : null;
    default:
      return null;
  }
}

const ROOM_STATES: readonly RoomState[] = ['lobby', 'playing', 'results'];

function readRoom(x: unknown): LobbyRoomView | null {
  if (!isObj(x) || !isStr(x.code, 16) || !isStr(x.hostId, 64) || !ROOM_STATES.includes(x.state as RoomState)) return null;
  if (!isNum(x.runs) || !(x.seed === null || isStr(x.seed, 64)) || !Array.isArray(x.players)) return null;
  const players: LobbyPlayer[] = [];
  for (const p of x.players) {
    if (!isObj(p) || !isStr(p.id, 64) || !isStr(p.name, 64) || (p.kind !== 'alumno' && p.kind !== 'invitado')) return null;
    if (!(p.classId === null || isClassId(p.classId)) || typeof p.ready !== 'boolean') return null;
    players.push({ id: p.id, name: p.name, kind: p.kind, classId: p.classId, ready: p.ready });
  }
  return { code: x.code, state: x.state as RoomState, hostId: x.hostId, players, seed: x.seed, runs: x.runs };
}

/** Lee un mensaje del servidor (en el navegador). */
export function decodeServer(raw: string): ServerMsg | null {
  const m = parse(raw);
  if (!m) return null;
  switch (m.t) {
    case MSG.welcome:
      if (typeof m.id !== 'string' || (m.kind !== 'alumno' && m.kind !== 'invitado')) return null;
      if (!isNum(m.v) || !isNum(m.tickHz) || !isNum(m.serverTime)) return null;
      return { t: MSG.welcome, id: m.id, kind: m.kind, v: m.v, tickHz: m.tickHz, serverTime: m.serverTime, debug: m.debug === true };
    case MSG.error:
      if (typeof m.msg !== 'string' || !ERROR_CODES.includes(m.code as NetErrorCode)) return null;
      return { t: MSG.error, code: m.code as NetErrorCode, msg: m.msg };
    case MSG.pong:
      if (!isNum(m.at) || !isNum(m.serverTime)) return null;
      return { t: MSG.pong, at: m.at, serverTime: m.serverTime, tickMs: isNum(m.tickMs) ? m.tickMs : 0, matchTickMs: isNum(m.matchTickMs) ? m.matchTickMs : null };
    case MSG.room: {
      if (m.room === null) return { t: MSG.room, room: null };
      const room = readRoom(m.room);
      return room ? { t: MSG.room, room } : null;
    }
    case MSG.snapshot:
      // Del servidor (de confianza): solo se revisa la forma general
      return isObj(m.s) && isObj(m.s.ent) && isObj(m.s.kits) && isNum(m.s.floor) ? { t: MSG.snapshot, s: m.s as unknown as MatchSnapshot } : null;
    case MSG.events:
      return isNum(m.tick) && Array.isArray(m.events) ? { t: MSG.events, tick: m.tick, events: m.events as SimEvent[] } : null;
    case MSG.actionResult:
      if (!isNum(m.id) || typeof m.ok !== 'boolean') return null;
      return { t: MSG.actionResult, id: m.id, ok: m.ok, ...(typeof m.reason === 'string' ? { reason: m.reason as ActionFail } : {}) };
    case MSG.lobbyError:
      if (typeof m.msg !== 'string' || !(typeof m.code === 'string' && m.code in LOBBY_FAIL_TEXT)) return null;
      return { t: MSG.lobbyError, code: m.code as LobbyFail, msg: m.msg };
    default:
      return null;
  }
}
