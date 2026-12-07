import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import * as game from '../../src/net/protocol.ts';
import { attachGameServer, originAllowed } from '../game/gameServer.mjs';

/** v0.12.2: servidor de partidas real (http + ws en un puerto libre) con un cliente ws. */

const { MSG, PROTOCOL_VERSION, WS_PATH, encode, decodeServer } = game;
let server;
let gs;
let base;

beforeAll(async () => {
  server = http.createServer((_req, res) => res.end('ok'));
  gs = attachGameServer(server, {
    game,
    log: { error() {}, warn() {} },
    identify(req) {
      if (req.headers['x-test-anon']) return null;
      return { id: 'g:prueba000001', kind: 'invitado', setCookie: 'gdc_g=x; Path=/' };
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `ws://127.0.0.1:${server.address().port}${WS_PATH}`;
});

afterAll(async () => {
  gs.close();
  await new Promise((r) => server.close(r));
});

/** Abre un cliente y guarda lo que llega (mensajes, cierre, cabeceras del upgrade). */
function connect(opts = {}) {
  const ws = new WebSocket(base, opts);
  const msgs = [];
  const waiters = [];
  const c = { ws, msgs, headers: null, closed: null };
  ws.on('upgrade', (res) => (c.headers = res.headers));
  ws.on('message', (d) => {
    msgs.push(decodeServer(d.toString()));
    waiters.splice(0).forEach((w) => w());
  });
  c.opened = new Promise((res, rej) => {
    ws.on('open', res);
    ws.on('error', rej);
  });
  c.closedP = new Promise((res) => ws.on('close', (code) => res((c.closed = code))));
  c.next = async (n = 1) => {
    while (msgs.length < n) await new Promise((r) => waiters.push(r));
    return msgs[n - 1];
  };
  c.send = (m) => ws.send(typeof m === 'string' ? m : encode(m));
  return c;
}

describe('servidor de partidas (v0.12.2)', () => {
  it('hello → welcome con el id del jugador; ping → pong; la cookie del invitado llega en el upgrade', async () => {
    const c = connect();
    await c.opened;
    expect(c.headers['set-cookie']?.[0]).toContain('gdc_g=');
    c.send({ t: MSG.hello, v: PROTOCOL_VERSION });
    const w = await c.next(1);
    expect(w).toMatchObject({ t: MSG.welcome, id: 'g:prueba000001', kind: 'invitado', v: PROTOCOL_VERSION });
    expect(gs.stats().players).toBe(1);
    c.send({ t: MSG.ping, at: 123 });
    expect(await c.next(2)).toMatchObject({ t: MSG.pong, at: 123 });
    c.ws.close();
    await c.closedP;
  });

  it('otra versión del protocolo → error VERSION y cierre', async () => {
    const c = connect();
    await c.opened;
    c.send({ t: MSG.hello, v: PROTOCOL_VERSION + 1 });
    expect(await c.next(1)).toMatchObject({ t: MSG.error, code: 'VERSION' });
    expect(await c.closedP).toBe(1008);
  });

  it('mensajes mal formados o antes del hello → BAD_MESSAGE y cierre', async () => {
    const c = connect();
    await c.opened;
    c.send('{no es json');
    expect(await c.next(1)).toMatchObject({ t: MSG.error, code: 'BAD_MESSAGE' });
    await c.closedP;

    const d = connect();
    await d.opened;
    d.send({ t: MSG.ping, at: 1 });
    expect(await d.next(1)).toMatchObject({ t: MSG.error, code: 'BAD_MESSAGE' });
    await d.closedP;
  });

  it('demasiados mensajes por segundo → FLOOD', async () => {
    const c = connect();
    await c.opened;
    c.send({ t: MSG.hello, v: PROTOCOL_VERSION });
    await c.next(1);
    for (let i = 0; i < 200; i++) c.send({ t: MSG.ping, at: i });
    await c.closedP;
    expect(c.msgs.some((m) => m?.t === MSG.error && m.code === 'FLOOD')).toBe(true);
  });

  it('sin identidad → 401; otro origen → 403', async () => {
    const anon = connect({ headers: { 'x-test-anon': '1' } });
    await expect(anon.opened).rejects.toThrow(/401/);
    const evil = connect({ headers: { origin: 'https://malo.example' } });
    await expect(evil.opened).rejects.toThrow(/403/);
  });

  it('originAllowed: mismo host sí; localhost solo en desarrollo', () => {
    const req = (origin, host = 'juego.app') => ({ headers: { origin, host } });
    expect(originAllowed(req('https://juego.app'))).toBe(true);
    expect(originAllowed(req('https://otro.app'))).toBe(false);
    expect(originAllowed(req('http://localhost:5176', 'localhost:3001'))).toBe(false);
    expect(originAllowed(req('http://localhost:5176', 'localhost:3001'), { dev: true })).toBe(true);
    expect(originAllowed(req('nada'))).toBe(false);
  });

  it('una nueva conexión del mismo jugador reemplaza a la anterior', async () => {
    const a = connect();
    await a.opened;
    a.send({ t: MSG.hello, v: PROTOCOL_VERSION });
    await a.next(1);
    const b = connect();
    await b.opened;
    b.send({ t: MSG.hello, v: PROTOCOL_VERSION });
    await b.next(1);
    expect(await a.closedP).toBe(4000);
    expect(gs.stats().players).toBe(1);
    b.ws.close();
    await b.closedP;
  });
});
