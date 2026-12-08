import { describe, expect, it } from 'vitest';
import { Lobby, MAX_ROOM_PLAYERS, isLobbyFail, normalizeRoomCode, type LobbyRoom } from '../net/lobby';
import { MSG, decodeClient, decodeServer, encode } from '../net/protocol';

/** v0.12.3: lobby con código de sala (lógica pura, sin red). */

/** Azar fijo que avanza: códigos distintos y repetibles. */
function seq(): () => number {
  let i = 0;
  return () => ((i++ * 0.6180339887) % 1);
}

const who = (n: number) => ({ id: `g:${n}`, name: `J${n}`, kind: 'invitado' as const });

function room(x: LobbyRoom | { ok: boolean }): LobbyRoom {
  if (isLobbyFail(x as never)) throw new Error(JSON.stringify(x));
  return x as LobbyRoom;
}

describe('lobby (v0.12.3)', () => {
  it('crear da un código válido, el creador es anfitrión y recibe la primera clase libre', () => {
    const lobby = new Lobby(seq());
    const r = room(lobby.create(who(1)));
    expect(normalizeRoomCode(r.code)).toBe(r.code);
    expect(r.hostId).toBe('g:1');
    expect(r.state).toBe('lobby');
    expect(r.players[0].classId).toBe('caballero');
    expect(lobby.create(who(1))).toEqual({ ok: false, reason: 'ALREADY_IN_ROOM' });
  });

  it('unirse con el código (sin importar mayúsculas ni espacios); clase libre distinta', () => {
    const lobby = new Lobby(seq());
    const r = room(lobby.create(who(1)));
    const messy = ` ${r.code.slice(0, 2).toLowerCase()} ${r.code.slice(2)} `;
    room(lobby.join(messy, who(2)));
    expect(r.players.map((p) => p.classId)).toEqual(['caballero', 'pistolero']);
    expect(lobby.join('ZZZZZ', who(3))).toEqual({ ok: false, reason: 'NO_ROOM' });
    expect(lobby.join('no', who(3))).toEqual({ ok: false, reason: 'NO_ROOM' });
  });

  it('máximo 4 jugadores; una clase por sala', () => {
    const lobby = new Lobby(seq());
    const r = room(lobby.create(who(1)));
    for (let i = 2; i <= MAX_ROOM_PLAYERS; i++) room(lobby.join(r.code, who(i)));
    expect(lobby.join(r.code, who(9))).toEqual({ ok: false, reason: 'ROOM_FULL' });
    // Con 3 clases (v0.18.0: el guerrero), el jugador 4 entra sin clase y no puede tomar una ocupada
    expect(r.players.map((p) => p.classId)).toEqual(['caballero', 'pistolero', 'guerrero', null]);
    expect(lobby.pickClass('g:4', 'caballero')).toEqual({ ok: false, reason: 'CLASS_TAKEN' });
    expect(lobby.pickClass('g:4', 'mago')).toEqual({ ok: false, reason: 'BAD_CLASS' });
    expect(lobby.setReady('g:4', true)).toEqual({ ok: false, reason: 'NO_CLASS' });
    // Cambiar de clase libera la anterior
    expect(lobby.pickClass('g:1', 'caballero').ok).toBe(true);
    lobby.leave('g:2');
    expect(lobby.pickClass('g:4', 'pistolero').ok).toBe(true);
  });

  it('solo el anfitrión empieza, con todos listos; el servidor elige la semilla', () => {
    const lobby = new Lobby(seq());
    const r = room(lobby.create(who(1)));
    room(lobby.join(r.code, who(2)));
    expect(lobby.start('g:2')).toEqual({ ok: false, reason: 'NOT_HOST' });
    expect(lobby.start('g:1')).toEqual({ ok: false, reason: 'NOT_READY' });
    expect(lobby.setReady('g:2', true).ok).toBe(true);
    expect(lobby.start('g:1').ok).toBe(true);
    expect(r.state).toBe('playing');
    expect(r.seed).toMatch(/^R-[A-Z0-9]{10}$/);
    // Ya empezada: nadie más entra ni cambia de clase
    expect(lobby.join(r.code, who(3))).toEqual({ ok: false, reason: 'IN_PROGRESS' });
    expect(lobby.pickClass('g:2', 'caballero')).toEqual({ ok: false, reason: 'WRONG_STATE' });
  });

  it('un jugador solo también pasa por el lobby y empieza sin esperar a nadie', () => {
    const lobby = new Lobby(seq());
    const r = room(lobby.create(who(1)));
    expect(lobby.start('g:1').ok).toBe(true);
    expect(r.runs).toBe(1);
  });

  it('jugando → resultados → sala otra vez (con los listos borrados)', () => {
    const lobby = new Lobby(seq());
    const r = room(lobby.create(who(1)));
    room(lobby.join(r.code, who(2)));
    lobby.setReady('g:2', true);
    expect(lobby.finish(r.code)).toEqual({ ok: false, reason: 'WRONG_STATE' });
    lobby.start('g:1');
    expect(lobby.backToLobby(r.code)).toEqual({ ok: false, reason: 'WRONG_STATE' });
    expect(lobby.finish(r.code).ok).toBe(true);
    expect(r.state).toBe('results');
    expect(lobby.backToLobby(r.code).ok).toBe(true);
    expect(r.state).toBe('lobby');
    expect(r.seed).toBeNull();
    expect(r.players[1].ready).toBe(false);
  });

  it('si el anfitrión se va pasa al siguiente; la sala vacía desaparece', () => {
    const lobby = new Lobby(seq());
    const r = room(lobby.create(who(1)));
    room(lobby.join(r.code, who(2)));
    expect(lobby.leave('g:1')?.hostId).toBe('g:2');
    expect(lobby.roomOfPlayer('g:1')).toBeNull();
    expect(lobby.leave('g:2')).toBeNull();
    expect(lobby.rooms.size).toBe(0);
  });

  it('protocolo: las órdenes del lobby se leen validadas y la sala viaja entera', () => {
    expect(decodeClient(encode({ t: MSG.joinRoom, code: 'ABC23' }))).toEqual({ t: MSG.joinRoom, code: 'ABC23' });
    expect(decodeClient(JSON.stringify({ t: MSG.joinRoom, code: 'x'.repeat(100) }))).toBeNull();
    expect(decodeClient(JSON.stringify({ t: MSG.setReady, ready: 'si' }))).toBeNull();
    expect(decodeClient(JSON.stringify({ t: MSG.createRoom, extra: 1 }))).toEqual({ t: MSG.createRoom });
    const lobby = new Lobby(seq());
    const r = room(lobby.create(who(1)));
    expect(decodeServer(encode({ t: MSG.room, room: r }))).toEqual({ t: MSG.room, room: r });
    expect(decodeServer(encode({ t: MSG.room, room: null }))).toEqual({ t: MSG.room, room: null });
    expect(decodeServer(JSON.stringify({ t: MSG.room, room: { ...r, state: 'raro' } }))).toBeNull();
  });
});
