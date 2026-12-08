// v0.14.6: MEDIDOR DE RETRASO DE ENTRADA. Levanta el servidor de partidas real en un puerto libre
// (sin base de datos) y conecta un jugador que manda un comando cada 1/60 s, como el navegador.
// Mide cuánto tarda un comando, desde que se genera, en volver aplicado en una foto (`acks`): es
// el retraso que siente el jugador en ataques y habilidades (el movimiento lo adelanta el navegador).
// v0.15.0: promedia todos los comandos (antes solo el último de cada tick, el que menos espera).
//   npm run build:server && node tools/lagBench.mjs [segundos]
// Casos: sin red y con red simulada (35 ms por tramo ± 15 ms de variación, como Perú → EE. UU.),
// mandando los comandos de a 1 (v0.14.6) y de a 3 (antes).
import http from 'node:http';
import { WebSocket } from 'ws';
import * as game from '../dist-server/game.mjs';
import { attachGameServer } from '../server/game/gameServer.mjs';

const SECS = Number(process.argv[2] ?? 12);
const { MSG, PROTOCOL_VERSION, WS_PATH, encode, decodeServer } = game;
const STEP_MS = 1000 / 60;

const server = http.createServer((_req, res) => res.end('ok'));
let n = 0;
const gs = attachGameServer(server, {
  game,
  log: { error() {}, warn() {}, log() {} },
  async identify() {
    n++;
    return { id: `g:lagbench${String(n).padStart(4, '0')}`, kind: 'invitado', name: `Bot ${n}` };
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `ws://127.0.0.1:${server.address().port}${WS_PATH}`;

/** Red simulada: retraso de un tramo (sin desordenar los mensajes, como TCP). */
function link(oneWayMs, jitterMs) {
  let last = 0;
  return (fn) => {
    if (oneWayMs === 0) return fn();
    const at = Math.max(last, performance.now() + oneWayMs + (Math.random() * 2 - 1) * jitterMs);
    last = at;
    setTimeout(fn, at - performance.now());
  };
}

function run({ batch, oneWayMs, jitterMs }) {
  return new Promise((resolve) => {
    const ws = new WebSocket(url);
    const up = link(oneWayMs, jitterMs);
    const down = link(oneWayMs, jitterMs);
    const send = (m) => up(() => ws.readyState === ws.OPEN && ws.send(encode(m)));
    const born = new Map();
    const delays = [];
    let me = '';
    let playing = false;
    let seq = 0;
    let lastAck = 0;
    let t0 = 0;
    let next = 0;
    const out = [];
    ws.on('open', () => send({ t: MSG.hello, v: PROTOCOL_VERSION, h: game.DATA_HASH }));
    ws.on('message', (d) =>
      down(() => {
        const m = decodeServer(d.toString());
        if (!m) return;
        if (m.t === MSG.welcome) {
          me = m.id;
          send({ t: MSG.createRoom });
        }
        if (m.t === MSG.room && m.room?.state === 'lobby' && !playing) send({ t: MSG.startMatch });
        if (m.t === MSG.room && m.room?.state === 'playing' && !playing) {
          playing = true;
          t0 = next = performance.now();
        }
        // v0.15.0: cuenta TODOS los comandos que esta foto reconoce, no solo el último (el último
        // de cada tick es el que menos esperó: medir solo ese favorecía los ticks de más pasos)
        if (m.t === MSG.snapshot && playing) {
          const ack = m.s.acks?.[me] ?? 0;
          const now = performance.now();
          for (let s = lastAck + 1; s <= ack; s++) {
            const at = born.get(s);
            if (at !== undefined && now - t0 > 2000) delays.push(now - at);
            born.delete(s);
          }
          lastAck = Math.max(lastAck, ack);
        }
      })
    );
    const iv = setInterval(() => {
      if (!playing) return;
      const now = performance.now();
      while (next <= now) {
        seq++;
        born.set(seq, next);
        out.push({ seq, moveX: seq % 120 < 60 ? 1 : -1, moveY: 0, aim: 0, held: 0, pressed: 0, released: 0 });
        next += STEP_MS;
      }
      if (out.length >= batch) send({ t: MSG.input, cmds: out.splice(0) });
      if (now - t0 > SECS * 1000) {
        clearInterval(iv);
        ws.close();
        const s = [...delays].sort((a, b) => a - b);
        const avg = s.reduce((a, b) => a + b, 0) / s.length;
        resolve({ avg, p50: s[Math.floor(s.length / 2)], p95: s[Math.floor(s.length * 0.95)] });
      }
    }, 2);
  });
}

const CASES = [
  { name: 'sin red', oneWayMs: 0, jitterMs: 0 },
  { name: 'red 35±15 ms por tramo', oneWayMs: 35, jitterMs: 15 }
];
console.log(`Retraso de entrada (comando generado → aplicado y de vuelta en una foto), ${game.SERVER_TICK_HZ} ticks/s, ${SECS} s por caso`);
console.log('caso                        envío   prom ms   p50 ms   p95 ms');
for (const c of CASES) {
  for (const batch of [1, 3]) {
    const r = await run({ batch, ...c });
    console.log(`${c.name.padEnd(27)} de a ${batch}   ${r.avg.toFixed(0).padStart(6)}   ${r.p50.toFixed(0).padStart(6)}   ${r.p95.toFixed(0).padStart(6)}`);
  }
}
console.log('(con red, el ida y vuelta solo ya suma ~70 ms: lo demás lo agrega el juego)');
gs.close();
server.close();
process.exit(0);
