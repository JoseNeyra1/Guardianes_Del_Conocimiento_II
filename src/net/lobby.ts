import { CLASS_CATALOG, isClassId, type ClassId } from '../data/classCatalog';
import type { PlayerKind } from './protocol';

/**
 * v0.12.3: LOBBY de las partidas con código de sala. Es lógica pura (sin red, sin azar propio):
 * el servidor le pasa el azar (código y semilla) y manda a cada jugador la vista de su sala.
 *
 * Estados de una sala: `lobby` (eligiendo clase y marcando listo) → `playing` (el anfitrión
 * empezó y el servidor eligió la semilla) → `results` (terminó la run) → `lobby` otra vez.
 *
 * Reglas: máximo 4 jugadores; una clase por sala (no dos iguales); solo el anfitrión empieza,
 * cuando todos tienen clase y los demás están listos. Si el anfitrión se va, pasa al siguiente.
 */

export const MAX_ROOM_PLAYERS = 4;
/** Letras del código sin las que se confunden (0/O, 1/I/L). */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 5;

export type RoomState = 'lobby' | 'playing' | 'results';

export interface LobbyPlayer {
  id: string;
  name: string;
  kind: PlayerKind;
  classId: ClassId | null;
  ready: boolean;
}

export interface LobbyRoom {
  code: string;
  state: RoomState;
  hostId: string;
  /** Jugadores en orden de llegada (el primero que queda es el anfitrión si el anfitrión se va). */
  players: LobbyPlayer[];
  /** Semilla de la run en curso (la elige el servidor al empezar). */
  seed: string | null;
  /** Cuántas runs se empezaron en esta sala. */
  runs: number;
}

export type LobbyFail =
  | 'NO_ROOM'
  | 'ROOM_FULL'
  | 'IN_PROGRESS'
  | 'ALREADY_IN_ROOM'
  | 'NOT_IN_ROOM'
  | 'CLASS_TAKEN'
  | 'BAD_CLASS'
  | 'NO_CLASS'
  | 'NOT_HOST'
  | 'NOT_READY'
  | 'WRONG_STATE'
  /** v0.14.7: el servidor ya corre el máximo de partidas a la vez. */
  | 'SERVER_FULL'
  /** v0.26.1: modo mantenimiento activo (bloquea partidas nuevas). */
  | 'MAINTENANCE';

/** Mensaje para el jugador de cada fallo. */
export const LOBBY_FAIL_TEXT: Record<LobbyFail, string> = {
  NO_ROOM: 'No existe una partida con ese código.',
  ROOM_FULL: 'La partida está llena (máximo 4).',
  IN_PROGRESS: 'Esa partida ya empezó.',
  ALREADY_IN_ROOM: 'Ya estás en una partida.',
  NOT_IN_ROOM: 'No estás en ninguna partida.',
  CLASS_TAKEN: 'Otro jugador ya eligió esa clase.',
  BAD_CLASS: 'Esa clase no existe.',
  NO_CLASS: 'Primero elige una clase.',
  NOT_HOST: 'Solo el anfitrión puede empezar.',
  NOT_READY: 'Todos deben elegir clase y estar listos.',
  WRONG_STATE: 'Ahora no se puede hacer eso.',
  SERVER_FULL: 'El servidor está lleno: hay muchas partidas en curso. Intenta en un rato.',
  MAINTENANCE: 'El servidor está en mantenimiento. Las partidas nuevas vuelven en unos minutos.'
};

export type LobbyResult = { ok: true } | { ok: false; reason: LobbyFail };
const OK: LobbyResult = { ok: true };
const fail = (reason: LobbyFail): LobbyResult => ({ ok: false, reason });

/** Normaliza lo que escribe el jugador ("ab c12" → "ABC12"). null si no puede ser un código. */
export function normalizeRoomCode(raw: string): string | null {
  const code = raw.toUpperCase().replace(/[\s-]/g, '');
  if (code.length !== ROOM_CODE_LENGTH) return null;
  for (const ch of code) if (!ROOM_CODE_ALPHABET.includes(ch)) return null;
  return code;
}

/** Un código a partir de números al azar en [0, 1) (los pone el servidor). */
export function roomCodeFrom(random: () => number): string {
  let s = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) s += ROOM_CODE_ALPHABET[Math.floor(random() * ROOM_CODE_ALPHABET.length)];
  return s;
}

/** Todas las salas del servidor y en cuál está cada jugador. */
export class Lobby {
  readonly rooms = new Map<string, LobbyRoom>();
  private readonly roomOf = new Map<string, string>();

  /** @param random azar del servidor (código de sala y semilla); en los tests, uno fijo. */
  constructor(private readonly random: () => number) {}

  roomOfPlayer(playerId: string): LobbyRoom | null {
    const code = this.roomOf.get(playerId);
    return code ? (this.rooms.get(code) ?? null) : null;
  }

  create(p: Omit<LobbyPlayer, 'classId' | 'ready'>): LobbyRoom | LobbyResult {
    if (this.roomOf.has(p.id)) return fail('ALREADY_IN_ROOM');
    let code = roomCodeFrom(this.random);
    while (this.rooms.has(code)) code = roomCodeFrom(this.random);
    const room: LobbyRoom = { code, state: 'lobby', hostId: p.id, players: [], seed: null, runs: 0 };
    this.rooms.set(code, room);
    this.addPlayer(room, p);
    return room;
  }

  join(rawCode: string, p: Omit<LobbyPlayer, 'classId' | 'ready'>): LobbyRoom | LobbyResult {
    if (this.roomOf.has(p.id)) return fail('ALREADY_IN_ROOM');
    const code = normalizeRoomCode(rawCode);
    const room = code ? this.rooms.get(code) : undefined;
    if (!room) return fail('NO_ROOM');
    if (room.state !== 'lobby') return fail('IN_PROGRESS');
    if (room.players.length >= MAX_ROOM_PLAYERS) return fail('ROOM_FULL');
    this.addPlayer(room, p);
    return room;
  }

  /** Sale de su sala (o se desconecta). Devuelve la sala si sigue existiendo, para avisar al resto. */
  leave(playerId: string): LobbyRoom | null {
    const room = this.roomOfPlayer(playerId);
    if (!room) return null;
    this.roomOf.delete(playerId);
    room.players = room.players.filter((x) => x.id !== playerId);
    if (room.players.length === 0) {
      this.rooms.delete(room.code);
      return null;
    }
    if (room.hostId === playerId) {
      room.hostId = room.players[0].id;
      room.players[0].ready = false;
    }
    return room;
  }

  pickClass(playerId: string, classId: unknown): LobbyResult {
    const [room, me] = this.find(playerId);
    if (!room || !me) return fail('NOT_IN_ROOM');
    if (room.state !== 'lobby') return fail('WRONG_STATE');
    if (!isClassId(classId)) return fail('BAD_CLASS');
    if (room.players.some((x) => x.id !== playerId && x.classId === classId)) return fail('CLASS_TAKEN');
    me.classId = classId;
    return OK;
  }

  setReady(playerId: string, ready: boolean): LobbyResult {
    const [room, me] = this.find(playerId);
    if (!room || !me) return fail('NOT_IN_ROOM');
    if (room.state !== 'lobby') return fail('WRONG_STATE');
    if (ready && !me.classId) return fail('NO_CLASS');
    me.ready = ready;
    return OK;
  }

  /** El anfitrión empieza: el servidor elige la semilla. */
  start(playerId: string): LobbyResult {
    const [room] = this.find(playerId);
    if (!room) return fail('NOT_IN_ROOM');
    if (room.hostId !== playerId) return fail('NOT_HOST');
    if (room.state !== 'lobby') return fail('WRONG_STATE');
    const allSet = room.players.every((x) => x.classId && (x.ready || x.id === room.hostId));
    if (!allSet) return fail('NOT_READY');
    room.state = 'playing';
    room.runs += 1;
    room.seed = `R-${roomCodeFrom(this.random)}${roomCodeFrom(this.random)}`;
    return OK;
  }

  /** Terminó la run (la decide el servidor desde la 0.12.4). */
  finish(code: string): LobbyResult {
    const room = this.rooms.get(code);
    if (!room) return fail('NO_ROOM');
    if (room.state !== 'playing') return fail('WRONG_STATE');
    room.state = 'results';
    return OK;
  }

  /** De los resultados de vuelta a la sala, con los listos borrados. */
  backToLobby(code: string): LobbyResult {
    const room = this.rooms.get(code);
    if (!room) return fail('NO_ROOM');
    if (room.state !== 'results') return fail('WRONG_STATE');
    room.state = 'lobby';
    room.seed = null;
    for (const x of room.players) x.ready = false;
    return OK;
  }

  private addPlayer(room: LobbyRoom, p: Omit<LobbyPlayer, 'classId' | 'ready'>): void {
    // Toma la primera clase libre para que pueda empezar sin más pasos
    const taken = new Set(room.players.map((x) => x.classId));
    const free = CLASS_CATALOG.map((c) => c.id).find((c) => !taken.has(c)) ?? null;
    room.players.push({ id: p.id, name: p.name, kind: p.kind, classId: free, ready: false });
    this.roomOf.set(p.id, room.code);
  }

  private find(playerId: string): [LobbyRoom | null, LobbyPlayer | null] {
    const room = this.roomOfPlayer(playerId);
    return [room, room?.players.find((x) => x.id === playerId) ?? null];
  }
}

export function isLobbyFail(x: LobbyRoom | LobbyResult): x is { ok: false; reason: LobbyFail } {
  return 'ok' in x && !x.ok;
}
