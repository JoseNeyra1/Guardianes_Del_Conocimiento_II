import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';

/**
 * v0.12.2: SERVIDOR DE PARTIDAS por WebSocket, en el mismo `http.Server` y puerto que el
 * juego y la API (sin microservicios). Por ahora: conexión autenticada, saludo con la versión
 * del protocolo y ping. v0.12.3: lobby con código de sala (`src/net/lobby.ts`). El bucle de
 * las partidas (0.12.4) se monta aquí.
 *
 * `game` es el protocolo y la simulación compilados (`dist-server/game.mjs`, o `src/` en los
 * tests). `identify(req)` (puede ser async) dice quién se conecta: `{ id, kind, name, setCookie? }`.
 * v0.12.6: `cronicaOf(id)` (async, opcional) da los temas de la Crónica del alumno y cuántas
 * veces vio cada uno (`{ topics, seen }`); `debug` permite las órdenes del panel de depuración.
 */

/** Más mensajes por segundo que esto cierra la conexión (un cliente normal manda ~30). */
const MAX_MSGS_PER_SEC = 120;
/**
 * v0.12.8: si se desconecta en plena partida (recargó la página, se cortó el wifi) se le espera
 * este tiempo con la partida en pausa; si vuelve, sigue donde estaba.
 */
export const RECONNECT_GRACE_MS = 30_000;
/** Cada cuánto se comprueba que la conexión sigue viva (ping del propio WebSocket). */
const HEARTBEAT_MS = 15_000;
/**
 * v0.14.7: CAPACIDAD. Topes por defecto (se cambian con las variables MAX_MATCHES y
 * MAX_PLAYERS_ONLINE en server.mjs). Salen de la prueba de carga (`tools/loadTest.mjs`), con
 * margen: ver el CHANGELOG de la 0.14.7.
 */
export const DEFAULT_MAX_MATCHES = 20;
export const DEFAULT_MAX_PLAYERS = 80;
/** v0.14.7: un tick de una partida que tarda más que esto deja un aviso en el registro. */
export const TICK_BUDGET_MS = 10;
/** Como mucho un aviso de tick lento por partida cada tanto. */
const SLOW_WARN_EVERY_MS = 10_000;

/**
 * ¿El navegador que abre el WebSocket viene de esta misma página? Con cookies de sesión, otra
 * web podría abrirlo en nombre del alumno (CSWSH). En desarrollo se acepta localhost (Vite
 * en otro puerto).
 */
export function originAllowed(req, { dev = false } = {}) {
  const origin = req.headers.origin;
  if (!origin) return true; // clientes sin navegador (tests, herramientas)
  let o;
  try {
    o = new URL(origin);
  } catch {
    return false;
  }
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  if (o.host === host) return true;
  return dev && (o.hostname === 'localhost' || o.hostname === '127.0.0.1');
}

export function attachGameServer(httpServer, { game, identify, cronicaOf = null, contentOf = null, dev = false, debug = dev, maintenance = null, reconnectGraceMs = RECONNECT_GRACE_MS, maxMatches = DEFAULT_MAX_MATCHES, maxPlayers = DEFAULT_MAX_PLAYERS, tickBudgetMs = TICK_BUDGET_MS, log = console }) {
  // v0.26.1: `debug` puede ser función (cambia en vivo según horario escolar) y `maintenance` bloquea partidas nuevas
  const isDebug = () => (typeof debug === 'function' ? Boolean(debug()) : Boolean(debug));
  const maintMsg = () => {
    const m = typeof maintenance === 'function' ? maintenance() : maintenance;
    return typeof m === 'string' && m.length > 0 ? m : m ? game.LOBBY_FAIL_TEXT.MAINTENANCE : null;
  };
  const { MSG, PROTOCOL_VERSION, WS_PATH, SERVER_TICK_HZ, MAX_CLIENT_MESSAGE_BYTES, HELLO_TIMEOUT_MS, encode, decodeClient } = game;
  const { Lobby, LOBBY_FAIL_TEXT, isLobbyFail } = game;
  /** v0.14.7: huella de src/data/ con la que se compiló el servidor ('dev' en los tests). */
  const DATA_HASH = game.DATA_HASH ?? 'dev';
  /** Azar del servidor para los códigos de sala y las semillas. */
  const lobby = new Lobby(() => crypto.randomInt(0, 2 ** 32) / 2 ** 32);
  const { MatchRunner } = game;
  /** v0.12.4: partidas en curso, por código de sala. */
  const runners = new Map();
  /** Duración del último tick de todas las partidas (ms), para medir la carga. v0.14.7: por tick (si la vuelta se puso al día con varios, dividido). */
  let lastTickMs = 0;
  // v0.12.6: las fotos de la partida se comprimen (el JSON se repite mucho: ~5–10 veces menos)
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_CLIENT_MESSAGE_BYTES,
    perMessageDeflate: { threshold: 512, zlibDeflateOptions: { level: 3 } }
  });
  /** Conexiones presentadas (con `hello` válido). */
  const players = new Map();
  /** v0.12.8: jugadores desconectados en plena partida a los que se espera (id → temporizador). */
  const awaiting = new Map();
  let closing = false;

  // La cookie nueva del invitado viaja en la respuesta del upgrade
  wss.on('headers', (headers, req) => {
    if (req.gdcSetCookie) headers.push(`Set-Cookie: ${req.gdcSetCookie}`);
  });

  const onUpgrade = async (req, socket, head) => {
    const pathname = (req.url || '/').split('?')[0];
    if (pathname !== WS_PATH) return; // otro WebSocket (p. ej. el de Vite en desarrollo)
    const reject = (code, text) => {
      socket.write(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
      socket.destroy();
    };
    if (closing) return reject(503, 'Service Unavailable');
    if (!originAllowed(req, { dev })) return reject(403, 'Forbidden');
    let who;
    try {
      who = await identify(req);
    } catch (err) {
      log.error('[juego] identify', err);
      return reject(500, 'Internal Server Error');
    }
    if (!who) return reject(401, 'Unauthorized');
    if (closing || socket.destroyed) return socket.destroy();
    req.gdcSetCookie = who.setCookie;
    wss.handleUpgrade(req, socket, head, (ws) => onConnection(ws, who));
  };
  httpServer.on('upgrade', onUpgrade);

  function send(ws, msg) {
    if (ws.readyState === ws.OPEN) ws.send(encode(msg));
  }

  function fail(ws, code, msg, close = true) {
    send(ws, { t: MSG.error, code, msg });
    if (close) ws.close(1008, code);
  }

  function onConnection(ws, who) {
    const conn = { ws, id: who.id, kind: who.kind, name: who.name || 'Jugador', ready: false, alive: true, windowStart: Date.now(), count: 0 };
    const helloTimer = setTimeout(() => {
      if (!conn.ready) fail(ws, 'HELLO_TIMEOUT', 'No se presentó a tiempo.');
    }, HELLO_TIMEOUT_MS);
    helloTimer.unref?.();

    ws.on('pong', () => {
      conn.alive = true;
    });

    ws.on('message', (data, isBinary) => {
      // Límite de mensajes por segundo
      const now = Date.now();
      if (now - conn.windowStart >= 1000) {
        conn.windowStart = now;
        conn.count = 0;
      }
      if (++conn.count > MAX_MSGS_PER_SEC) return fail(ws, 'FLOOD', 'Demasiados mensajes.');
      if (isBinary) return fail(ws, 'BAD_MESSAGE', 'Mensaje no válido.');
      const msg = decodeClient(data.toString('utf8'));
      if (!msg) return fail(ws, 'BAD_MESSAGE', 'Mensaje no válido.');

      if (!conn.ready) {
        if (msg.t !== MSG.hello) return fail(ws, 'BAD_MESSAGE', 'Primero hay que presentarse.');
        if (msg.v !== PROTOCOL_VERSION) {
          return fail(ws, 'VERSION', 'Hay una versión nueva del juego: recarga la página.');
        }
        // v0.14.7: los datos del juego (salas, habilidades, objetos…) deben ser los mismos en los dos lados
        if (DATA_HASH !== 'dev' && msg.h !== DATA_HASH && !(dev && msg.h === 'dev')) {
          return fail(ws, 'VERSION', 'Hay una versión nueva del juego: recarga la página.');
        }
        // v0.14.7: servidor lleno (quien ya estaba, p. ej. al recargar, siempre puede volver)
        if (players.size >= maxPlayers && !players.has(conn.id) && !awaiting.has(conn.id)) {
          return fail(ws, 'FULL', 'El servidor está lleno: intenta en un rato.');
        }
        conn.ready = true;
        clearTimeout(helloTimer);
        // Una sola conexión por jugador: la nueva reemplaza a la vieja (otra pestaña)
        const prev = players.get(conn.id);
        if (prev && prev !== conn) prev.ws.close(4000, 'REEMPLAZADA');
        players.set(conn.id, conn);
        send(ws, { t: MSG.welcome, id: conn.id, kind: conn.kind, v: PROTOCOL_VERSION, tickHz: SERVER_TICK_HZ, serverTime: Date.now(), debug: isDebug() });
        // Si recargó la página sigue en su sala: se la manda de nuevo (y la partida, completa)
        const waiting = awaiting.get(conn.id);
        if (waiting) {
          clearTimeout(waiting);
          awaiting.delete(conn.id);
        }
        // v0.26.3: el invitado que recarga la página o vuelve a entrar no retoma nada: sale de su sala y
        // de su partida y empieza de cero. Si solo se le cortó la red (misma página), sí vuelve.
        if (conn.kind === 'invitado' && msg.fresh === true) {
          const before = lobby.roomOfPlayer(conn.id);
          if (before) {
            runners.get(before.code)?.removePlayer(conn.id);
            const left = lobby.leave(conn.id);
            if (left) broadcastRoom(left);
          }
        }
        const room = lobby.roomOfPlayer(conn.id);
        send(ws, { t: MSG.room, room });
        const runner = room ? runners.get(room.code) : null;
        if (runner) {
          runner.reconnected(conn.id);
          runner.requestFull();
        }
        return;
      }

      switch (msg.t) {
        case MSG.ping: {
          const room = lobby.roomOfPlayer(conn.id);
          const runner = room ? runners.get(room.code) : null;
          const r2 = (v) => Math.round(v * 100) / 100;
          if (msg.rtt !== undefined) conn.rttMs = msg.rtt;
          send(ws, { t: MSG.pong, at: msg.at, serverTime: Date.now(), tickMs: r2(lastTickMs), matchTickMs: runner ? r2(runner.tickMs) : null });
          break;
        }
        case MSG.createRoom: {
          // v0.26.1: en mantenimiento no se abren salas nuevas; las partidas en curso siguen normal
          const m = maintMsg();
          if (m) {
            send(conn.ws, { t: MSG.lobbyError, code: 'MAINTENANCE', msg: m });
            break;
          }
          answer(conn, lobby.create(me(conn)));
          break;
        }
        case MSG.joinRoom: {
          const m = maintMsg();
          if (m) {
            send(conn.ws, { t: MSG.lobbyError, code: 'MAINTENANCE', msg: m });
            break;
          }
          answer(conn, lobby.join(msg.code, me(conn)));
          break;
        }
        case MSG.debug: {
          if (!isDebug()) break;
          const room = lobby.roomOfPlayer(conn.id);
          if (room) runners.get(room.code)?.debug(conn.id, msg.op);
          break;
        }
        case MSG.leaveRoom: {
          // v0.13.5: en plena partida su héroe sale y el grupo sigue
          const before = lobby.roomOfPlayer(conn.id);
          if (before) runners.get(before.code)?.removePlayer(conn.id);
          const room = lobby.leave(conn.id);
          send(ws, { t: MSG.room, room: null });
          if (room) broadcastRoom(room);
          break;
        }
        case MSG.pickClass:
          answer(conn, lobby.pickClass(conn.id, msg.classId));
          break;
        case MSG.setReady:
          answer(conn, lobby.setReady(conn.id, msg.ready));
          break;
        case MSG.startMatch: {
          // v0.26.1: tampoco arranca una partida nueva desde una sala abierta antes del mantenimiento
          const m = maintMsg();
          if (m) {
            send(conn.ws, { t: MSG.lobbyError, code: 'MAINTENANCE', msg: m });
            break;
          }
          // v0.14.7: tope de partidas a la vez (las que están arrancando también cuentan)
          if (playingRooms() >= maxMatches) {
            answer(conn, { ok: false, reason: 'SERVER_FULL' });
            break;
          }
          const res = lobby.start(conn.id);
          if (!isLobbyFail(res)) void startRunner(lobby.roomOfPlayer(conn.id));
          answer(conn, res);
          break;
        }
        case MSG.backToLobby: {
          const room = lobby.roomOfPlayer(conn.id);
          if (!room) answer(conn, { ok: false, reason: 'NOT_IN_ROOM' });
          else if (room.hostId !== conn.id) answer(conn, { ok: false, reason: 'NOT_HOST' });
          else answer(conn, lobby.backToLobby(room.code));
          break;
        }
        case MSG.input: {
          const room = lobby.roomOfPlayer(conn.id);
          if (room) runners.get(room.code)?.pushCommands(conn.id, msg.cmds);
          break;
        }
        case MSG.action: {
          const room = lobby.roomOfPlayer(conn.id);
          const runner = room ? runners.get(room.code) : null;
          const res = runner ? runner.action(conn.id, msg.action) : { ok: false, reason: 'UNKNOWN' };
          send(ws, { t: MSG.actionResult, id: msg.id, ok: res.ok, ...(res.ok ? {} : { reason: res.reason }) });
          break;
        }
        default:
          fail(ws, 'BAD_MESSAGE', 'Mensaje fuera de lugar.', false);
      }
    });

    ws.on('close', () => {
      clearTimeout(helloTimer);
      // Reemplazada por otra pestaña: el jugador sigue en su sala con la conexión nueva
      if (players.get(conn.id) !== conn) return;
      players.delete(conn.id);
      // v0.12.8: en plena partida se le espera (solo: en pausa; v0.13.1: en grupo, su héroe quieto)
      const playing = lobby.roomOfPlayer(conn.id);
      if (playing?.state === 'playing' && !closing) {
        runners.get(playing.code)?.disconnected(conn.id);
        const timer = setTimeout(() => {
          awaiting.delete(conn.id);
          if (players.has(conn.id)) return;
          // v0.13.5: no volvió a tiempo: su héroe sale (y si era el anfitrión, el anfitrión pasa a otro)
          runners.get(playing.code)?.removePlayer(conn.id);
          const left = lobby.leave(conn.id);
          if (left) broadcastRoom(left);
        }, reconnectGraceMs);
        timer.unref?.();
        awaiting.set(conn.id, timer);
        return;
      }
      const room = lobby.leave(conn.id);
      if (room) broadcastRoom(room);
    });
    ws.on('error', (err) => log.warn('[juego] conexión', conn.id, err.message));
  }

  const me = (conn) => ({ id: conn.id, name: conn.name, kind: conn.kind });

  /** v0.14.7: salas con partida en curso (o arrancando). */
  function playingRooms() {
    let n = 0;
    for (const room of lobby.rooms.values()) if (room.state === 'playing') n++;
    return n;
  }

  /** Manda la sala a todos sus jugadores conectados. */
  function broadcastRoom(room) {
    for (const p of room.players) {
      const c = players.get(p.id);
      if (c) send(c.ws, { t: MSG.room, room });
    }
  }

  /** Respuesta a una orden del lobby: la sala nueva a todos, o el fallo solo a quien la pidió. */
  function answer(conn, result) {
    if (isLobbyFail(result)) {
      send(conn.ws, { t: MSG.lobbyError, code: result.reason, msg: LOBBY_FAIL_TEXT[result.reason] });
      return;
    }
    const room = lobby.roomOfPlayer(conn.id);
    if (room) broadcastRoom(room);
  }

  /** v0.14.6: el ping de los jugadores conectados (lo que mide cada navegador): mediana y p95. */
  function pingStats() {
    const rtts = [...players.values()].map((c) => c.rttMs).filter((v) => typeof v === 'number').sort((a, b) => a - b);
    if (rtts.length === 0) return null;
    const at = (q) => Math.round(rtts[Math.min(rtts.length - 1, Math.floor(rtts.length * q))]);
    return { n: rtts.length, p50: at(0.5), p95: at(0.95), max: Math.round(rtts[rtts.length - 1]) };
  }

  // Cada minuto, si hay jugadores, el ping queda en el registro (en Railway: la pestaña Logs)
  let beats = 0;
  // Latido: cierra las conexiones que no responden (wifi caído, pestaña congelada)
  const heartbeat = setInterval(() => {
    if (++beats % 4 === 0) {
      const ping = pingStats();
      if (ping) log.log?.(`[red] jugadores ${ping.n} · ping mediana ${ping.p50} ms · p95 ${ping.p95} ms · máx ${ping.max} ms · tick ${lastTickMs.toFixed(2)} ms`);
    }
    for (const ws of wss.clients) {
      const conn = [...players.values()].find((c) => c.ws === ws);
      if (conn && !conn.alive) {
        ws.terminate();
        continue;
      }
      if (conn) conn.alive = false;
      ws.ping();
    }
  }, HEARTBEAT_MS);
  heartbeat.unref?.();

  /** La sala empezó: el servidor corre su partida (v0.13.1: juegan todos, el anfitrión primero). */
  async function startRunner(room) {
    if (!room || !room.seed) return;
    const host = room.players.find((p) => p.id === room.hostId);
    if (!host?.classId) return;
    const players = [host, ...room.players.filter((p) => p !== host)].filter((p) => p.classId).map((p) => ({ id: p.id, classId: p.classId }));
    const { code, seed } = room;
    // v0.12.6: las hojas de la Crónica las reparte el servidor con los temas de la clase del alumno
    let cronica;
    let content = null;
    try {
      cronica = (await cronicaOf?.(host.id)) ?? undefined;
    } catch (err) {
      log.warn('[juego] crónica', host.id, err?.message ?? err);
    }
    // v0.25.3: las salas se arman con las fichas de la clase del anfitrión (en coop, para todo el grupo)
    try {
      content = (await contentOf?.(host.id)) ?? null;
    } catch (err) {
      log.warn('[juego] contenido', host.id, err?.message ?? err);
    }
    // Mientras se leía la base la sala pudo terminar o empezar otra run
    const now = lobby.rooms.get(code);
    if (!now || now.state !== 'playing' || now.seed !== seed || runners.has(code)) return;
    // v0.26.1: si el mantenimiento se activó mientras se leía la base, no se crea el runner
    const m = maintMsg();
    if (m) {
      now.state = 'lobby';
      now.seed = null;
      broadcastRoom(now);
      const hc = players.get(now.hostId);
      if (hc) send(hc.ws, { t: MSG.lobbyError, code: 'MAINTENANCE', msg: m });
      return;
    }
    runners.set(code, new MatchRunner({ seed, classId: host.classId, playerId: host.id, players, cronica, content }));
  }

  /** Termina la partida de una sala: resultados para todos. */
  function endRunner(code) {
    runners.delete(code);
    if (!isLobbyFail(lobby.finish(code))) {
      const room = lobby.rooms.get(code);
      if (room) broadcastRoom(room);
    }
  }

  function sendToRoom(room, raw) {
    for (const p of room.players) {
      const c = players.get(p.id);
      if (c && c.ws.readyState === c.ws.OPEN) c.ws.send(raw);
    }
  }

  // v0.12.4: el BUCLE de las partidas, SERVER_TICK_HZ ticks por segundo para todas (v0.15.0: 30).
  // El temporizador se atrasa: los ticks salen del tiempo real transcurrido, con un tope (~200 ms)
  // para no intentar ponerse al día de golpe tras una pausa larga.
  const TICK_MS = 1000 / SERVER_TICK_HZ;
  const MAX_CATCH_UP_TICKS = Math.round(200 / TICK_MS);
  // v0.14.6: se mira el reloj cada 4 ms (antes cada 25): el tick sale casi justo a su hora y los
  // comandos que llegan no esperan de más. Sin tick que hacer, la vuelta no hace nada.
  const LOOP_CHECK_MS = 4;
  let lastLoopAt = performance.now();
  let tickAcc = 0;
  const loop = setInterval(() => {
    const t0 = performance.now();
    tickAcc += t0 - lastLoopAt;
    lastLoopAt = t0;
    let ticks = Math.floor(tickAcc / TICK_MS);
    if (ticks > MAX_CATCH_UP_TICKS) {
      ticks = MAX_CATCH_UP_TICKS;
      tickAcc = 0;
    } else {
      tickAcc -= ticks * TICK_MS;
    }
    if (ticks === 0) return;
    for (const [code, runner] of runners) {
      const room = lobby.rooms.get(code);
      if (!room || room.state !== 'playing') {
        runners.delete(code);
        continue;
      }
      // Si se fueron todos los que jugaban, la partida termina
      if (!room.players.some((p) => runner.has(p.id))) {
        endRunner(code);
        continue;
      }
      try {
        const r0 = performance.now();
        const events = [];
        for (let i = 0; i < ticks && !runner.over; i++) events.push(...runner.tick());
        if (events.length) sendToRoom(room, encode({ t: MSG.events, tick: runner.match.world.tick, events }));
        const raw = encode({ t: MSG.snapshot, s: runner.snapshot() });
        sendToRoom(room, raw);
        // Carga de la partida: simular y armar la foto, por tick (promedio suave)
        const ms = (performance.now() - r0) / ticks;
        runner.tickMs = runner.tickMs * 0.9 + ms * 0.1;
        // v0.14.7: el peor tick reciente (baja a la mitad en ~7 s) y los bytes de la foto (sin comprimir)
        runner.peakMs = Math.max((runner.peakMs ?? 0) * 0.995, ms);
        runner.snapBytes = runner.snapBytes === undefined ? raw.length : runner.snapBytes * 0.9 + raw.length * 0.1;
        if (ms > tickBudgetMs && t0 - (runner.slowWarnAt ?? -Infinity) > SLOW_WARN_EVERY_MS) {
          runner.slowWarnAt = t0;
          log.warn?.(`[juego] partida ${code}: tick lento ${ms.toFixed(1)} ms (presupuesto ${tickBudgetMs} ms, ${room.players.length} jugadores)`);
        }
        if (runner.over) endRunner(code);
      } catch (err) {
        log.error('[juego] partida', code, err);
        endRunner(code);
      }
    }
    lastTickMs = (performance.now() - t0) / ticks;
  }, LOOP_CHECK_MS);
  loop.unref?.();

  /**
   * Cuántos jugadores, salas y partidas hay y cuánto cuestan. v0.14.7: el tick de las partidas
   * (promedio y peor), los bytes por foto y los topes. Solo números: ni ids ni códigos de sala.
   */
  function stats() {
    const list = [...runners.values()];
    const r2 = (v) => Math.round(v * 100) / 100;
    const avg = (f) => (list.length ? r2(list.reduce((a, r) => a + (f(r) ?? 0), 0) / list.length) : 0);
    return {
      players: players.size,
      sockets: wss.clients.size,
      rooms: lobby.rooms.size,
      matches: runners.size,
      lastTickMs: r2(lastTickMs),
      matchTickMs: { avg: avg((r) => r.tickMs), worst: r2(Math.max(0, ...list.map((r) => r.peakMs ?? 0))) },
      snapshotBytes: Math.round(avg((r) => r.snapBytes)),
      limits: { matches: maxMatches, players: maxPlayers, tickBudgetMs },
      ping: pingStats()
    };
  }

  return {
    /** Cuántos jugadores están conectados y presentados. */
    stats,
    runners,
    lobby,
    /** Apagado: avisa a todos y cierra. */
    close() {
      closing = true;
      clearInterval(heartbeat);
      clearInterval(loop);
      for (const timer of awaiting.values()) clearTimeout(timer);
      awaiting.clear();
      httpServer.off('upgrade', onUpgrade);
      for (const ws of wss.clients) {
        send(ws, { t: MSG.error, code: 'SHUTDOWN', msg: 'El servidor se está reiniciando.' });
        ws.close(1001, 'SHUTDOWN');
      }
      wss.close();
    }
  };
}
