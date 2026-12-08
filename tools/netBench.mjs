// v0.14.3: MEDIDOR DE RED. Juega partidas en Node (sin navegador ni sockets) con el mismo
// `MatchRunner` del servidor y mide, por tick (30 Hz desde la 0.15.0), cuánto pesa lo que se manda.
//   npm run bench:net            (o: npm run build:server && node tools/netBench.mjs [ticks] [--json])
// Salas: combate normal, combate XL y jefe; con 1, 2 y 4 jugadores (caballeros y pistoleros
// que caminan en círculos y atacan, con vida infinita para que nadie caiga).
// Mide:
//   - bytes de la foto (`snapshot`) y de los eventos, tal como salen por el socket (JSON);
//   - bytes comprimidos con deflate nivel 3 SIN memoria entre mensajes: el peor caso de
//     `permessage-deflate` (el servidor real recuerda los mensajes anteriores y comprime más);
//   - ms para simular el tick y ms para armar y codificar la foto;
//   - cuánto pesa cada sección de la foto (jugadores, enemigos, balas, jefe, kits, run, mapa…).
// Las fotos completas (cada 40 o al cambiar de sala) se cuentan aparte de las parciales.
import { deflateRawSync } from 'node:zlib';
import * as game from '../dist-server/game.mjs';

const { MatchRunner, MSG, BTN, encode, startFloor, goToRoom, SERVER_TICK_HZ, SIM_STEPS_PER_TICK } = game;
// 3 s de combate activo (los arbustos siguen contando): el peor caso real. Con más ticks
// la sala se calma y el promedio baja.
const TICKS = Number(process.argv[2] ?? 3 * SERVER_TICK_HZ);
const SIZES = [1, 2, 4];
const CLASSES = ['caballero', 'pistolero'];

/** Una sala del tipo pedido en algún piso con esta semilla (o null). */
function findRoom(runner, pick) {
  for (let i = 0; i < 40; i++) {
    const m = runner.match;
    startFloor(m, 1, 'LARGE');
    const room = Object.values(m.dungeon.rooms).find(pick);
    if (room) return room;
    m.seed = `${m.seed}+`;
  }
  return null;
}

const SCENARIOS = {
  combate: (r) => r.kind === 'COMBAT' && !r.xl && (r.combatTemplate?.initialEnemies.length ?? 0) >= 3,
  'combate XL': (r) => r.kind === 'COMBAT' && Boolean(r.xl) && (r.combatTemplate?.initialEnemies.length ?? 0) >= 3,
  jefe: (r) => r.kind === 'BOSS'
};

/** Comando de un bot: camina en círculo (desfasado por jugador) y ataca de vez en cuando. */
function botCommand(i, seq, t) {
  const a = t * 1.3 + i * 1.7;
  const dir = (v) => (v > 0.3 ? 1 : v < -0.3 ? -1 : 0);
  const attack = seq % 9 === i % 9 ? BTN.attack : 0;
  return { seq, moveX: dir(Math.cos(a)), moveY: dir(Math.sin(a)), aim: a, held: attack, pressed: attack, released: 0 };
}

const bytes = (v) => (v === undefined ? 0 : Buffer.byteLength(JSON.stringify(v)));
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const p95 = (xs) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length * 0.95)] : 0);

/** Lo que pesa cada sección de una foto. */
function sections(s) {
  const out = {
    jugadores: bytes(s.ent.players),
    enemigos: bytes(s.ent.enemies),
    balas: bytes(s.ent.enemyBullets),
    jefe: bytes(s.ent.boss),
    recolectables: bytes(s.ent.pickups) + bytes(s.ent.bombs),
    kits: bytes(s.kits),
    run: bytes(s.run),
    salas: bytes(s.dun),
    geometria: bytes(s.geo),
    acertijo: bytes(s.pz),
    arbustos: bytes(s.ent.bushes),
    otros: 0
  };
  const total = bytes(s);
  out.otros = total - Object.values(out).reduce((a, b) => a + b, 0);
  return out;
}

function bench(scenario, nPlayers) {
  const players = Array.from({ length: nPlayers }, (_, i) => ({ id: `b:${i}`, classId: CLASSES[i % 2] }));
  const runner = new MatchRunner({ seed: 'NETBENCH', classId: players[0].classId, playerId: players[0].id, players });
  const room = findRoom(runner, SCENARIOS[scenario]);
  if (!room) return null;
  runner.match.cheats.infiniteHp = true;
  goToRoom(runner.match, runner.flow, room.id, null);
  runner.requestFull();
  runner.tick();
  runner.snapshot();

  const delta = { raw: [], deflate: [], sec: [] };
  const full = { raw: [], deflate: [] };
  const eventBytes = [];
  const eventDeflate = [];
  const simMs = [];
  const snapMs = [];
  let seq = 0;
  let maxEnemies = 0;
  for (let t = 0; t < TICKS; t++) {
    for (let i = 0; i < nPlayers; i++) {
      const cmds = Array.from({ length: SIM_STEPS_PER_TICK }, () => botCommand(i, ++seq, (t * SIM_STEPS_PER_TICK) / 60));
      runner.pushCommands(players[i].id, cmds);
    }
    const t0 = performance.now();
    const events = runner.tick();
    const t1 = performance.now();
    const s = runner.snapshot();
    const raw = encode({ t: MSG.snapshot, s });
    const t2 = performance.now();
    simMs.push(t1 - t0);
    snapMs.push(t2 - t1);
    const evRaw = events.length ? encode({ t: MSG.events, tick: runner.match.world.tick, events }) : '';
    eventBytes.push(Buffer.byteLength(evRaw));
    eventDeflate.push(evRaw ? deflateRawSync(evRaw, { level: 3 }).length : 0);
    // v0.14.4: las listas viajan como { ids, u } (ids en orden + solo lo que cambió)
    maxEnemies = Math.max(maxEnemies, s.ent.enemies.ids?.length ?? s.ent.enemies.length);
    const bucket = s.full ? full : delta;
    bucket.raw.push(Buffer.byteLength(raw));
    bucket.deflate.push(deflateRawSync(raw, { level: 3 }).length);
    if (!s.full) delta.sec.push(sections(s));
    if (runner.over) break;
  }
  const secAvg = {};
  for (const k of Object.keys(delta.sec[0] ?? {})) secAvg[k] = avg(delta.sec.map((x) => x[k]));
  return {
    scenario,
    nPlayers,
    room: room.id,
    ticks: delta.raw.length + full.raw.length,
    maxEnemies,
    deltaAvg: avg(delta.raw),
    deltaP95: p95(delta.raw),
    deflateAvg: avg(delta.deflate),
    fullAvg: avg(full.raw),
    fullCount: full.raw.length,
    eventsAvg: avg(eventBytes),
    // Lo que sale por segundo por jugador: (fotos + eventos) × SERVER_TICK_HZ
    kbPerSec: ((avg([...delta.raw, ...full.raw]) + avg(eventBytes)) * SERVER_TICK_HZ) / 1024,
    kbPerSecDeflate: ((avg([...delta.deflate, ...full.deflate]) + avg(eventDeflate)) * SERVER_TICK_HZ) / 1024,
    simMs: avg(simMs),
    snapMs: avg(snapMs),
    secAvg
  };
}

const fmt = (n, d = 0) => n.toFixed(d).padStart(7);
const rows = [];
for (const scenario of Object.keys(SCENARIOS)) for (const n of SIZES) {
  const r = bench(scenario, n);
  if (r) rows.push(r);
  else console.log(`(sin sala para "${scenario}")`);
}

console.log(`\nRed por tick (${SERVER_TICK_HZ} Hz), ${TICKS} ticks por caso. Bytes de JSON; "defl" = deflate nivel 3 sin memoria (peor caso).`);
console.log('caso                 jug  enem   foto B  p95 B  defl B  compl B  even B   KB/s  KB/s defl  sim ms  foto ms');
for (const r of rows) {
  console.log(
    `${r.scenario.padEnd(20)} ${String(r.nPlayers).padStart(3)} ${String(r.maxEnemies).padStart(5)} ${fmt(r.deltaAvg)} ${fmt(r.deltaP95)} ${fmt(r.deflateAvg)} ${fmt(r.fullAvg)} ${fmt(r.eventsAvg)} ${fmt(r.kbPerSec, 1)} ${fmt(r.kbPerSecDeflate, 1).padStart(10)} ${fmt(r.simMs, 2)} ${fmt(r.snapMs, 2)}`
  );
}
console.log('\nPeso medio por sección en las fotos parciales (bytes):');
const keys = Object.keys(rows[0]?.secAvg ?? {});
console.log(`${'caso'.padEnd(20)} jug ${keys.map((k) => ' ' + k.padStart(13)).join('')}`);
for (const r of rows) console.log(`${r.scenario.padEnd(20)} ${String(r.nPlayers).padStart(3)} ${keys.map((k) => ' ' + fmt(r.secAvg[k]).padStart(13)).join('')}`);
if (process.argv.includes('--json')) console.log(JSON.stringify(rows));
