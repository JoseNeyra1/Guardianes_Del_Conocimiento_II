import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import * as protocol from '../../src/net/protocol.ts';
import * as lobbyMod from '../../src/net/lobby.ts';
import * as runnerMod from '../../src/net/matchRunner.ts';
import { CAMP } from '../../src/sim/run/matchFlow.ts';
import { BTN } from '../../src/sim/commands.ts';
import { applyList } from '../../src/net/delta.ts';
import { fromWire, mergeWire } from '../../src/net/replica.ts';
import { attachGameServer, originAllowed } from '../game/gameServer.mjs';

/** v0.12.2: servidor de partidas real (http + ws en un puerto libre) con un cliente ws. */

const game = { ...protocol, ...lobbyMod, ...runnerMod };
const { MSG, PROTOCOL_VERSION, WS_PATH, encode, decodeServer } = game;
let server;
let gs;
let base;

beforeAll(async () => {
  server = http.createServer((_req, res) => res.end('ok'));
  gs = attachGameServer(server, {
    game,
    debug: true,
    reconnectGraceMs: 300,
    async cronicaOf(id) {
      return id === 'g:cronica0001' ? { topics: [3, 5, 7], seen: { 3: 4 } } : null;
    },
    log: { error() {}, warn() {} },
    async identify(req) {
      if (req.headers['x-test-anon']) return null;
      const id = req.headers['x-test-id'] || 'prueba000001';
      return { id: `g:${id}`, kind: 'invitado', name: `J-${id}`, setCookie: 'gdc_g=x; Path=/' };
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
  // v0.14.4: las fotos traen solo lo que cambió; el cliente arma sus jugadores con cada foto que
  // llega (como el navegador) y cada foto guarda cómo quedaron (`m.players`)
  const players = [];
  const c = { ws, msgs, headers: null, closed: null };
  ws.on('upgrade', (res) => (c.headers = res.headers));
  ws.on('message', (d) => {
    const m = decodeServer(d.toString());
    if (m?.t === MSG.snapshot) {
      applyList(players, m.s.ent.players, mergeWire, fromWire);
      m.players = structuredClone(players);
    }
    msgs.push(m);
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
    expect(await c.next(2)).toMatchObject({ t: MSG.room, room: null });
    expect(await c.next(3)).toMatchObject({ t: MSG.pong, at: 123 });
    // v0.14.6: el ping que mide el navegador viaja en el siguiente ping y el servidor lo junta
    expect(gs.stats().ping).toBeNull();
    c.send({ t: MSG.ping, at: 124, rtt: 87 });
    expect(await c.next(4)).toMatchObject({ t: MSG.pong, at: 124 });
    expect(gs.stats().ping).toEqual({ n: 1, p50: 87, p95: 87, max: 87 });
    // Un ping imposible no cuenta (pero el mensaje sigue siendo válido)
    c.send({ t: MSG.ping, at: 125, rtt: -5 });
    expect(await c.next(5)).toMatchObject({ t: MSG.pong, at: 125 });
    expect(gs.stats().ping?.p50).toBe(87);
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

  /** Conecta y se presenta; devuelve el cliente con su bienvenida y su sala (null) ya leídas. */
  async function player(id) {
    const c = connect({ headers: { 'x-test-id': id } });
    await c.opened;
    c.send({ t: MSG.hello, v: PROTOCOL_VERSION });
    await c.next(2);
    /** Espera hasta que llegue un mensaje que cumpla la condición. */
    c.until = async (pred) => {
      for (let i = c.seen ?? 2; ; i++) {
        const m = await c.next(i + 1);
        if (pred(m)) {
          c.seen = i + 1;
          return m;
        }
      }
    };
    return c;
  }

  it('lobby por la red: crear, unirse con el código, listo y empezar; los dos reciben la semilla', async () => {
    const a = await player('anfitrion01');
    const b = await player('invitado002');
    a.send({ t: MSG.createRoom });
    const { room } = await a.until((m) => m.t === MSG.room && m.room);
    expect(room.hostId).toBe('g:anfitrion01');
    b.send({ t: MSG.joinRoom, code: room.code.toLowerCase() });
    const joined = await b.until((m) => m.t === MSG.room && m.room);
    expect(joined.room.players.map((p) => p.name)).toEqual(['J-anfitrion01', 'J-invitado002']);
    await a.until((m) => m.t === MSG.room && m.room?.players.length === 2);

    // Clase ocupada y empezar sin listos: error solo a quien lo pidió
    b.send({ t: MSG.pickClass, classId: 'caballero' });
    expect(await b.until((m) => m.t === MSG.lobbyError)).toMatchObject({ code: 'CLASS_TAKEN' });
    a.send({ t: MSG.startMatch });
    expect(await a.until((m) => m.t === MSG.lobbyError)).toMatchObject({ code: 'NOT_READY' });

    b.send({ t: MSG.setReady, ready: true });
    await a.until((m) => m.t === MSG.room && m.room?.players[1].ready);
    a.send({ t: MSG.startMatch });
    const sa = await a.until((m) => m.t === MSG.room && m.room?.state === 'playing');
    const sb = await b.until((m) => m.t === MSG.room && m.room?.state === 'playing');
    expect(sa.room.seed).toBeTruthy();
    expect(sb.room.seed).toBe(sa.room.seed);

    // Si uno se desconecta en plena partida, se le espera un rato (v0.12.8); luego sale y el otro se entera
    b.ws.close();
    await b.closedP;
    expect((await a.until((m) => m.t === MSG.room && m.room?.players.length === 1)).room.hostId).toBe('g:anfitrion01');
    a.ws.close();
    await a.closedP;
    await new Promise((r) => setTimeout(r, 400));
    expect(gs.stats().rooms).toBe(0);
  });

  it('partida en el servidor: juegan los dos (v0.13.1); acción, portal, fin → resultados → sala', async () => {
    const a = await player('jugador0001');
    const b = await player('mirador0002');
    a.send({ t: MSG.createRoom });
    const { room } = await a.until((m) => m.t === MSG.room && m.room);
    b.send({ t: MSG.joinRoom, code: room.code });
    await b.until((m) => m.t === MSG.room && m.room);
    b.send({ t: MSG.setReady, ready: true });
    await a.until((m) => m.t === MSG.room && m.room?.players[1]?.ready);
    a.send({ t: MSG.startMatch });
    await a.until((m) => m.t === MSG.room && m.room?.state === 'playing');
    expect(gs.stats().matches).toBeGreaterThan(0);

    // Los dos reciben las fotos de la partida (en el campamento): v0.13.1, con los dos héroes
    const first = await a.until((m) => m.t === MSG.snapshot);
    const seen = await b.until((m) => m.t === MSG.snapshot);
    expect(first.s.roomId).toBeNull();
    expect(seen.players.map((p) => p.id)).toEqual(['g:jugador0001', 'g:mirador0002']);
    // Cada uno con su clase y su run; la bolsa es una
    const classes = Object.values(first.s.run.runs).map((r) => r.classId);
    expect(new Set(classes).size).toBe(2);
    expect(first.s.run.party.gold).toBeGreaterThan(0);

    // El segundo también juega: camina hacia abajo y su ack avanza
    const bx0 = seen.players[1].body.y;
    let bseq = 0;
    let bmsg = seen;
    for (let i = 0; i < 20; i++) {
      b.send({ t: MSG.input, cmds: [1, 2, 3].map(() => ({ seq: ++bseq, moveX: 0, moveY: -1, aim: 0, held: 0, pressed: 0, released: 0 })) });
      bmsg = await b.until((m) => m.t === MSG.snapshot);
    }
    const bsnap = bmsg.s;
    expect(bmsg.players[1].body.y).toBeLessThan(bx0);
    expect(bsnap.acks['g:mirador0002']).toBeGreaterThan(0);
    // La primera foto es completa (trae el mapa del piso)
    expect(first.s.full).toBe(true);
    expect(first.s.dun).toBeTruthy();

    // Acción de menú: comprar en el campamento (responde con el mismo id)
    a.send({ t: MSG.action, id: 7, action: { type: 'buy', kind: 'bomb' } });
    expect(await a.until((m) => m.t === MSG.actionResult)).toMatchObject({ id: 7 });

    // Camina al portal con comandos y entra al piso con [E]
    let seq = 0;
    let snapMsg = first;
    let snap = first.s;
    for (let i = 0; i < 200 && snap.roomId === null; i++) {
      const p = snapMsg.players[0];
      const dy = CAMP.portal.y + 40 - p.body.y;
      const near = Math.abs(dy) < 30;
      const cmds = [1, 2, 3].map(() => ({ seq: ++seq, moveX: 0, moveY: near ? 0 : Math.sign(dy), aim: 0, held: 0, pressed: near ? BTN.interact : 0, released: 0 }));
      a.send({ t: MSG.input, cmds });
      snapMsg = await a.until((m) => m.t === MSG.snapshot);
      snap = snapMsg.s;
    }
    expect(snap.roomId).toBeTruthy();
    expect(snap.acks['g:jugador0001']).toBeGreaterThan(0);
    // El portal lleva a los dos
    const watched = await b.until((m) => m.t === MSG.snapshot && m.s.roomId);
    expect(watched.s.roomId).toBe(snap.roomId);

    // La run termina (jefe final): resultados para los dos; solo el anfitrión vuelve a la sala
    gs.runners.get(room.code).match.party.finalBossDefeated = true;
    expect(await a.until((m) => m.t === MSG.events && m.events.some((ev) => ev.type === 'runOver'))).toBeTruthy();
    await a.until((m) => m.t === MSG.room && m.room?.state === 'results');
    await b.until((m) => m.t === MSG.room && m.room?.state === 'results');
    expect(gs.runners.has(room.code)).toBe(false);
    b.send({ t: MSG.backToLobby });
    expect(await b.until((m) => m.t === MSG.lobbyError)).toMatchObject({ code: 'NOT_HOST' });
    a.send({ t: MSG.backToLobby });
    await b.until((m) => m.t === MSG.room && m.room?.state === 'lobby');

    a.ws.close();
    b.ws.close();
    await Promise.all([a.closedP, b.closedP]);
  });

  it('v0.12.6: la Crónica la reparte el servidor y la depuración actúa en la partida', async () => {
    const a = await player('cronica0001');
    a.send({ t: MSG.createRoom });
    await a.until((m) => m.t === MSG.room && m.room);
    a.send({ t: MSG.startMatch });
    const pages = await a.until((m) => m.t === MSG.events && m.events.some((ev) => ev.type === 'cronicaPages'));
    expect(pages.events.find((ev) => ev.type === 'cronicaPages').topics).toEqual([5, 7]);
    a.send({ t: MSG.debug, op: { op: 'nextFloor' } });
    const inFloor = await a.until((m) => m.t === MSG.snapshot && m.s.roomId);
    expect(inFloor.s.full).toBe(true);
    a.ws.close();
    await a.closedP;
  });

  it('v0.12.8: si recarga en plena partida, la partida espera en pausa y sigue al volver', async () => {
    const a = await player('vuelve00001');
    a.send({ t: MSG.createRoom });
    const { room } = await a.until((m) => m.t === MSG.room && m.room);
    a.send({ t: MSG.startMatch });
    await a.until((m) => m.t === MSG.snapshot);
    const runner = gs.runners.get(room.code);
    a.ws.close();
    await a.closedP;
    await new Promise((r) => setTimeout(r, 60));
    expect(runner.paused).toBe(true);
    const tick = runner.match.world.tick;
    await new Promise((r) => setTimeout(r, 120));
    expect(runner.match.world.tick).toBe(tick);
    // Vuelve (otra conexión del mismo jugador): sigue en su sala jugando, con una foto completa
    const again = await player('vuelve00001');
    // Tras el welcome llega su sala
    expect(again.msgs[1]).toMatchObject({ t: MSG.room, room: { code: room.code, state: 'playing' } });
    expect((await again.until((m) => m.t === MSG.snapshot && m.s.full)).s.ent.tick).toBeGreaterThanOrEqual(tick);
    expect(runner.paused).toBe(false);
    expect(gs.runners.get(room.code)).toBe(runner);
    // Con pong llega la carga de su partida
    again.send({ t: MSG.ping, at: 1 });
    const pong = await again.until((m) => m.t === MSG.pong);
    expect(pong.matchTickMs).not.toBeNull();
    again.ws.close();
    await again.closedP;
  });

  it('v0.13.1/v0.13.5: si uno se va, su héroe sale y la partida sigue con el otro (que pasa a ser el anfitrión)', async () => {
    const a = await player('sevaa000001');
    const b = await player('sequeda0002');
    a.send({ t: MSG.createRoom });
    const { room } = await a.until((m) => m.t === MSG.room && m.room);
    b.send({ t: MSG.joinRoom, code: room.code });
    await b.until((m) => m.t === MSG.room && m.room);
    b.send({ t: MSG.setReady, ready: true });
    await a.until((m) => m.t === MSG.room && m.room?.players[1]?.ready);
    a.send({ t: MSG.startMatch });
    await b.until((m) => m.t === MSG.snapshot);
    const runner = gs.runners.get(room.code);
    a.ws.close();
    // Mientras se le espera, su héroe queda fuera del juego (desconectado)
    await a.closedP;
    await new Promise((r) => setTimeout(r, 30));
    expect(runner.match.players.find((p) => p.id === 'g:sevaa000001')?.away).toBe(true);
    // Tras la espera (300 ms en los tests) se va de la sala; la partida no se pausa ni termina
    const res = await b.until((m) => m.t === MSG.room && m.room?.players.length === 1);
    expect(res.room.state).toBe('playing');
    expect(res.room.hostId).toBe('g:sequeda0002');
    expect(runner.paused).toBe(false);
    // v0.13.5: su héroe salió de la partida y el otro recibe el aviso
    const left = await b.until((m) => m.t === MSG.events && m.events.some((e) => e.type === 'playerLeft'));
    expect(left.events.find((e) => e.type === 'playerLeft').playerId).toBe('g:sevaa000001');
    expect(runner.has('g:sevaa000001')).toBe(false);
    expect(runner.match.players.map((p) => p.id)).toEqual(['g:sequeda0002']);
    expect(runner.match.runs['g:sevaa000001']).toBeUndefined();
    const tick = runner.match.world.tick;
    await b.until((m) => m.t === MSG.snapshot && m.s.ent.tick > tick);
    expect(gs.runners.get(room.code)).toBe(runner);
    b.ws.close();
    await b.closedP;
  });

  it('al recargar (conexión nueva del mismo jugador) sigue en su sala', async () => {
    const a = await player('recarga0001');
    a.send({ t: MSG.createRoom });
    const { room } = await a.until((m) => m.t === MSG.room && m.room);
    const again = connect({ headers: { 'x-test-id': 'recarga0001' } });
    await again.opened;
    again.send({ t: MSG.hello, v: PROTOCOL_VERSION });
    expect((await again.next(2)).room?.code).toBe(room.code);
    await a.closedP;
    again.ws.close();
    await again.closedP;
  });

  it('v0.26.3: el invitado que recarga la página (hello fresh) empieza de cero: sale de su sala y de su partida', async () => {
    const a = await player('fresco00001');
    const b = await player('fresco00002');
    a.send({ t: MSG.createRoom });
    const { room } = await a.until((m) => m.t === MSG.room && m.room);
    b.send({ t: MSG.joinRoom, code: room.code });
    await b.until((m) => m.t === MSG.room && m.room);
    b.send({ t: MSG.setReady, ready: true });
    await a.until((m) => m.t === MSG.room && m.room?.players[1]?.ready);
    a.send({ t: MSG.startMatch });
    await b.until((m) => m.t === MSG.snapshot);
    const runner = gs.runners.get(room.code);
    // Recarga la página: conexión nueva con fresh
    const again = connect({ headers: { 'x-test-id': 'fresco00002' } });
    await again.opened;
    again.send({ t: MSG.hello, v: PROTOCOL_VERSION, fresh: true });
    expect((await again.next(2)).room).toBeNull();
    // El otro sigue jugando solo y como anfitrión; el héroe del que recargó salió
    const res = await a.until((m) => m.t === MSG.room && m.room?.players.length === 1);
    expect(res.room.state).toBe('playing');
    expect(runner.has('g:fresco00002')).toBe(false);
    again.ws.close();
    await again.closedP;
    a.ws.close();
    await a.closedP;
  });

  it('v0.26.3: sin fresh (se cortó la red en la misma página), el invitado vuelve a su partida', async () => {
    const a = await player('cortado0001');
    a.send({ t: MSG.createRoom });
    const { room } = await a.until((m) => m.t === MSG.room && m.room);
    a.send({ t: MSG.startMatch });
    await a.until((m) => m.t === MSG.snapshot);
    a.ws.close();
    await a.closedP;
    const again = await player('cortado0001');
    expect(again.msgs[1]).toMatchObject({ t: MSG.room, room: { code: room.code, state: 'playing' } });
    again.ws.close();
    await again.closedP;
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
    expect(b.msgs.filter(Boolean).length).toBeGreaterThan(0);
    expect(gs.stats().players).toBe(1);
    b.ws.close();
    await b.closedP;
  });
});

describe('capacidad del servidor (v0.14.7)', () => {
  let srv2;
  let gs2;
  let url2;
  const warns = [];
  beforeAll(async () => {
    srv2 = http.createServer((_req, res) => res.end('ok'));
    gs2 = attachGameServer(srv2, {
      // Servidor compilado: con huella de datos
      game: { ...game, DATA_HASH: 'huella000001' },
      maxPlayers: 2,
      maxMatches: 1,
      tickBudgetMs: -1, // todo tick "se pasa": para ver el aviso
      log: { error() {}, warn: (...a) => warns.push(a.join(' ')), log() {} },
      async identify(req) {
        const id = req.headers['x-test-id'] || 'cap000000001';
        return { id: `g:${id}`, kind: 'invitado', name: `J-${id}` };
      }
    });
    await new Promise((r) => srv2.listen(0, '127.0.0.1', r));
    url2 = `ws://127.0.0.1:${srv2.address().port}${WS_PATH}`;
  });
  afterAll(async () => {
    gs2.close();
    await new Promise((r) => srv2.close(r));
  });

  /** Cliente contra el segundo servidor (mismo armado que `connect`). */
  function connect2(id, h = 'huella000001') {
    const ws = new WebSocket(url2, { headers: { 'x-test-id': id } });
    const msgs = [];
    const waiters = [];
    const c = { ws, msgs };
    ws.on('message', (d) => {
      msgs.push(decodeServer(d.toString()));
      waiters.splice(0).forEach((w) => w());
    });
    c.closedP = new Promise((res) => ws.on('close', (code) => res(code)));
    c.until = async (pred) => {
      for (;;) {
        const m = msgs.find((x) => x && pred(x));
        if (m) return m;
        await new Promise((r) => waiters.push(r));
      }
    };
    ws.on('open', () => ws.send(encode({ t: MSG.hello, v: PROTOCOL_VERSION, ...(h === null ? {} : { h }) })));
    return c;
  }

  it('otra huella de datos (o ninguna) → VERSION, como un protocolo viejo', async () => {
    const a = connect2('cap000000010', 'otra00000000');
    expect(await a.until((m) => m.t === MSG.error)).toMatchObject({ code: 'VERSION' });
    expect(await a.closedP).toBe(1008);
    const b = connect2('cap000000011', null);
    expect(await b.until((m) => m.t === MSG.error)).toMatchObject({ code: 'VERSION' });
    await b.closedP;
  });

  it('tope de jugadores: el tercero recibe FULL; quien ya estaba puede volver', async () => {
    const a = connect2('cap000000001');
    const b = connect2('cap000000002');
    await a.until((m) => m.t === MSG.welcome);
    await b.until((m) => m.t === MSG.welcome);
    const c = connect2('cap000000003');
    expect(await c.until((m) => m.t === MSG.error)).toMatchObject({ code: 'FULL' });
    expect(await c.closedP).toBe(1008);
    // Otra pestaña del mismo jugador: reemplaza a la vieja aunque esté lleno
    const a2 = connect2('cap000000001');
    await a2.until((m) => m.t === MSG.welcome);
    expect(await a.closedP).toBe(4000);
    expect(gs2.stats().players).toBe(2);
    a2.ws.close();
    b.ws.close();
    await a2.closedP;
    await b.closedP;
  });

  it('tope de partidas: la segunda sala no puede empezar (SERVER_FULL); stats y aviso de tick lento', async () => {
    const a = connect2('cap000000004');
    await a.until((m) => m.t === MSG.welcome);
    a.ws.send(encode({ t: MSG.createRoom }));
    await a.until((m) => m.t === MSG.room && m.room);
    a.ws.send(encode({ t: MSG.startMatch }));
    await a.until((m) => m.t === MSG.snapshot);

    const b = connect2('cap000000005');
    await b.until((m) => m.t === MSG.welcome);
    b.ws.send(encode({ t: MSG.createRoom }));
    await b.until((m) => m.t === MSG.room && m.room);
    b.ws.send(encode({ t: MSG.startMatch }));
    const err = await b.until((m) => m.t === MSG.lobbyError);
    expect(err).toMatchObject({ code: 'SERVER_FULL' });
    expect(err.msg).toContain('lleno');

    const s = gs2.stats();
    expect(s).toMatchObject({ players: 2, matches: 1, limits: { matches: 1, players: 2, tickBudgetMs: -1 } });
    expect(s.matchTickMs.avg).toBeGreaterThan(0);
    expect(s.matchTickMs.worst).toBeGreaterThanOrEqual(s.matchTickMs.avg);
    expect(s.snapshotBytes).toBeGreaterThan(100);
    // Un solo aviso por partida cada 10 s, con el código de la sala
    expect(warns.filter((w) => w.includes('tick lento'))).toHaveLength(1);
    a.ws.close();
    b.ws.close();
    await a.closedP;
    await b.closedP;
  });
});
