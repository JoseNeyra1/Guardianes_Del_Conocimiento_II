// v0.14.7: PRUEBA DE CARGA. Levanta el servidor de partidas real en su propio proceso (sin base
// de datos, como en Railway: los bots no le quitan CPU) y va sumando partidas de 2 bots
// (caballero + pistolero: una clase no se repite en la sala). Cada partida entra al primer piso
// y los bots caminan en círculos atacando, con vida infinita, como un grupo en combate.
// En cada escalón mide cuánto tarda un tick con TODAS las partidas: tiene ~33 ms (30 ticks/s desde la 0.15.0).
//   npm run build:server && node tools/loadTest.mjs [partidas máx.] [segundos por escalón]
import http from 'node:http';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import * as game from '../dist-server/game.mjs';
import { attachGameServer } from '../server/game/gameServer.mjs';

const { MSG, PROTOCOL_VERSION, WS_PATH, SERVER_TICK_HZ, encode, decodeServer } = game;
const TICK_MS = 1000 / SERVER_TICK_HZ;

// ── El servidor (proceso hijo): manda sus cifras (`stats()`) a los bots cada 100 ms ──
if (process.argv[2] === '--servidor') {
  const server = http.createServer((_req, res) => res.end('ok'));
  let n = 0;
  let slow = 0;
  const gs = attachGameServer(server, {
    game,
    debug: true,
    maxMatches: 1000,
    maxPlayers: 5000,
    log: { error: (...a) => console.error(...a), warn: (...a) => (String(a[0]).includes('tick lento') ? slow++ : 0), log() {} },
    async identify() {
      n++;
      return { id: `g:carga${String(n).padStart(7, '0')}`, kind: 'invitado', name: `Bot ${n}` };
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  process.send({ port: server.address().port });
  setInterval(() => process.send({ stats: gs.stats(), slow, rss: process.memoryUsage().rss }), 100);
  // Salida normal: así se escribe el perfil de CPU (si se pidió)
  process.on('message', (m) => m === 'fin' && process.exit(0));
  await new Promise(() => {});
}

// ── Los bots (este proceso) ──
const MAX_MATCHES = Number(process.argv[2] ?? 60);
const STAGE_SECS = Number(process.argv[3] ?? 8);
/** Un tick con todas las partidas debe caber con holgura en su turno: la mitad (v0.15.0: ~17 de 33 ms). */
const LOOP_LIMIT_MS = Math.round(TICK_MS / 2);

// LOAD_PROF=carpeta: guarda un perfil de CPU del servidor (se abre en Chrome DevTools)
const child = fork(fileURLToPath(import.meta.url), ['--servidor'], process.env.LOAD_PROF ? { execArgv: ['--cpu-prof', '--cpu-prof-dir', process.env.LOAD_PROF] } : {});
let latest = null;
const loops = [];
const port = await new Promise((resolve) =>
  child.on('message', (m) => {
    if (m.port) resolve(m.port);
    if (m.stats) {
      latest = m;
      loops.push(m.stats.lastTickMs);
    }
  })
);
const url = `ws://127.0.0.1:${port}${WS_PATH}`;
const sockets = [];

/** Un bot: se presenta, crea o se une a la sala, elige su clase y, en partida, camina y ataca. */
function bot(classId, code, onCode) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    sockets.push(ws);
    const send = (m) => ws.readyState === ws.OPEN && ws.send(encode(m));
    let me = '';
    let playing = false;
    let seq = 0;
    let iv = null;
    ws.on('error', reject);
    ws.on('open', () => send({ t: MSG.hello, v: PROTOCOL_VERSION, h: game.DATA_HASH }));
    ws.on('message', (d) => {
      const raw = d.toString();
      // Las fotos y los eventos no hace falta leerlos (ahorra CPU)
      if (raw.startsWith(`{"t":${MSG.snapshot},`) || raw.startsWith(`{"t":${MSG.events},`)) return;
      const m = decodeServer(raw);
      if (!m) return;
      if (m.t === MSG.error || m.t === MSG.lobbyError) return reject(new Error(`${m.code}: ${m.msg}`));
      if (m.t === MSG.welcome) {
        me = m.id;
        send(code ? { t: MSG.joinRoom, code } : { t: MSG.createRoom });
      }
      if (m.t !== MSG.room || !m.room) return;
      const mine = m.room.players.find((p) => p.id === me);
      if (!code) onCode((code = m.room.code));
      if (m.room.state === 'lobby' && mine && mine.classId !== classId) send({ t: MSG.pickClass, classId });
      else if (m.room.state === 'lobby' && mine && onCode && m.room.players.length > 1 && m.room.players.every((p) => p.id === me || p.ready)) send({ t: MSG.startMatch });
      else if (m.room.state === 'lobby' && mine && !onCode && !mine.ready) send({ t: MSG.setReady, ready: true });
      if (m.room.state === 'playing' && !playing) {
        playing = true;
        send({ t: MSG.debug, op: { op: 'cheats', infiniteHp: true, infiniteMana: true } });
        if (onCode) setTimeout(() => send({ t: MSG.debug, op: { op: 'nextFloor' } }), 300);
        const t0 = performance.now();
        // 3 comandos cada 50 ms (60 por segundo, como el navegador): círculos y ataque
        iv = setInterval(() => {
          const a = ((performance.now() - t0) / 1000) * 1.5;
          const cmds = [0, 1, 2].map(() => {
            seq++;
            const dir = (v) => (v > 0.3 ? 1 : v < -0.3 ? -1 : 0);
            return { seq, moveX: dir(Math.cos(a)), moveY: dir(Math.sin(a)), aim: a, held: seq % 20 < 10 ? 1 : 0, pressed: seq % 20 === 0 ? 1 : 0, released: seq % 20 === 10 ? 1 : 0 };
          });
          send({ t: MSG.input, cmds });
        }, 50);
        resolve();
      }
    });
    ws.on('close', () => clearInterval(iv));
  });
}

/** Una partida: el anfitrión (caballero) crea la sala y el pistolero se une. */
async function addMatch() {
  let joined;
  await bot('caballero', null, (code) => {
    joined = bot('pistolero', code, null);
  });
  await joined;
}

const q = (arr, p) => {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0;
};

console.log(`Prueba de carga: partidas de 2 jugadores en combate, ${STAGE_SECS} s por escalón; tope de un tick con todas: ${LOOP_LIMIT_MS} ms (de ${Math.round(TICK_MS)})`);
console.log('partidas  jugadores   tick total p50     p95   tick/partida   peor tick   foto (bytes)   memoria');
const STAGES = [1, 5, 10, 15, 20, 25, 30, 40, 50, 60, 80, 100, 120, 150, 200].filter((s) => s <= MAX_MATCHES);
let ok = 0;
let added = 0;
for (const target of STAGES) {
  for (; added < target; added++) await addMatch();
  // Se deja asentar (entrar al piso) y se mide
  await new Promise((r) => setTimeout(r, 1500));
  loops.length = 0;
  await new Promise((r) => setTimeout(r, STAGE_SECS * 1000));
  const s = latest.stats;
  const p50 = q(loops, 0.5);
  const p95 = q(loops, 0.95);
  const f = (v, w, d = 1) => v.toFixed(d).padStart(w);
  console.log(
    `${String(s.matches).padStart(8)}  ${String(s.players).padStart(9)}   ${f(p50, 9)} ms ${f(p95, 6)} ms   ${f(s.matchTickMs.avg, 9, 2)} ms  ${f(s.matchTickMs.worst, 6)} ms   ${String(s.snapshotBytes).padStart(10)}   ${Math.round(latest.rss / 1e6)} MB`
  );
  if (p95 > LOOP_LIMIT_MS) {
    console.log(`→ con ${s.matches} partidas el tick pasa de ${LOOP_LIMIT_MS} ms: el tope seguro es el escalón anterior (${ok}).`);
    break;
  }
  ok = s.matches;
}
console.log(`Capacidad medida: ${ok} partidas (${ok * 2} jugadores) con el tick p95 ≤ ${LOOP_LIMIT_MS} ms. Avisos de tick lento: ${latest.slow}.`);
for (const ws of sockets) ws.terminate();
child.send('fin');
await new Promise((r) => (child.exitCode !== null ? r() : child.on('exit', r)));
process.exit(0);
