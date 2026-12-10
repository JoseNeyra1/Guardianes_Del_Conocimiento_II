// v0.22.0: PRUEBA DE LAS SALAS DE ACERTIJO CONTRA EL SERVIDOR REAL. Un anfitrión y un invitado
// (cooperativo, así el cofre da el doble). El anfitrión va con la depuración a una sala de cada
// formato (Interruptores, Antorchas, Pedestales), la resuelve caminando y con [E] como un jugador,
// abre el cofre y cuenta los recursos de forja que ganó el grupo.
//   npm run build:server && GAME_PORT=3005 node tools/puzzleBot.mjs
// (el servidor tiene que aceptar las órdenes de depuración: en desarrollo o con GAME_DEBUG=1)
import WebSocket from 'ws';
import * as game from '../dist-server/game.mjs';

const { MSG, PROTOCOL_VERSION, BTN, encode, decodeServer, createMatch, addMatchPlayer, applySnapshot, runOf, roomNodePositions, roomNazcaLayout, nazcaCellCenter, roomBeamLayout, intiLeverPositions, PUZZLE_CHEST, PROBLEM_PILLAR } = game;
const URL = `ws://localhost:${process.env.GAME_PORT ?? 3001}/ws`;
// v0.22.3: los 9 formatos
const KINDS = ['INTERRUPTORES', 'ANTORCHAS', 'PEDESTALES', 'ALTAR', 'NAZCA', 'BALANZAS', 'MURO', 'HACES', 'INTIHUATANA'];
const LIMIT_MS = 300000;

const results = {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function connect(classId, hostCode, onCode) {
  const ws = new WebSocket(URL);
  const st = { ws, me: '', code: hostCode, match: null, playing: false, seq: 0, toasts: [] };
  const send = (m) => ws.send(encode(m));
  st.send = send;
  ws.on('open', () => send({ t: MSG.hello, v: PROTOCOL_VERSION, h: game.DATA_HASH }));
  ws.on('message', (d) => {
    const m = decodeServer(d.toString());
    if (!m) return;
    if (m.t === MSG.welcome) {
      st.me = m.id;
      if (!m.debug) console.log(`[${classId}] el servidor no acepta depuración (GAME_DEBUG=1)`);
      send(hostCode ? { t: MSG.joinRoom, code: hostCode } : { t: MSG.createRoom });
    }
    if (m.t === MSG.error || m.t === MSG.lobbyError) console.log(`[${classId}] error`, m.code ?? '', m.msg ?? '');
    if (m.t === MSG.room && m.room) {
      const mine = m.room.players.find((p) => p.id === st.me);
      if (!st.code) {
        st.code = m.room.code;
        onCode?.(st.code);
      }
      if (m.room.state === 'lobby' && mine && mine.classId !== classId) send({ t: MSG.pickClass, classId });
      else if (m.room.state === 'lobby' && mine && !hostCode && m.room.players.length > 1 && m.room.players.every((p) => p.id === st.me || p.ready)) send({ t: MSG.startMatch });
      else if (m.room.state === 'lobby' && mine && hostCode && !mine.ready) send({ t: MSG.setReady, ready: true });
      if (m.room.state === 'playing') st.playing = true;
    }
    if (m.t === MSG.events) {
      for (const ev of m.events) if (ev.type === 'roomFx' && ev.fx.k === 'toast') st.toasts.push(ev.fx.msg);
    }
    if (m.t === MSG.snapshot) {
      if (m.s.full && !st.match) {
        st.match = createMatch({ seed: m.s.seed, classId });
        for (const [id] of m.s.ent.players.u) addMatchPlayer(st.match, id, undefined, undefined, id === st.me ? classId : 'pistolero');
      }
      if (st.match) applySnapshot(st.match, m.s);
    }
  });
  return st;
}

/** Un comando: moverse hacia (tx, ty) y, si `press`, pulsar [E] mirando `aim`. */
function cmd(st, mx, my, press = 0, aim = Math.PI / 2) {
  st.send({ t: MSG.input, cmds: [{ seq: ++st.seq, moveX: mx, moveY: my, aim, held: 0, pressed: press, released: 0 }] });
}

const meOf = (st) => st.match?.players.find((p) => p.id === st.me);
const roomOf = (st) => (st.match?.roomId ? st.match.dungeon.rooms[st.match.roomId] : null);

/** Camina hasta (tx, ty) (a `radius`). Si se atasca, rodea un poco. */
async function walkTo(st, tx, ty, radius = 14) {
  let last = null;
  let stuck = 0;
  for (let i = 0; i < 400; i++) {
    const p = meOf(st);
    if (!p) return false;
    const dx = tx - p.body.x;
    const dy = ty - p.body.y;
    const d = Math.hypot(dx, dy);
    if (d <= radius) {
      cmd(st, 0, 0);
      await sleep(60);
      return true;
    }
    if (last && Math.hypot(p.body.x - last.x, p.body.y - last.y) < 1) stuck++;
    else stuck = 0;
    last = { x: p.body.x, y: p.body.y };
    let mx = dx / d;
    let my = dy / d;
    if (stuck > 4) {
      // rodear el obstáculo por un lado
      [mx, my] = [-my, mx];
      if (stuck > 14) stuck = 0;
    }
    cmd(st, mx, my);
    await sleep(33);
  }
  return false;
}

/** Punto junto al cofre (a 70 px) libre de pedestales y más cerca del jugador. */
function chestSpot(st) {
  const p = meOf(st);
  const peds = st.match.puzzle.pedestals;
  let best = null;
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    const c = { x: PUZZLE_CHEST.x + Math.cos(a) * 70, y: PUZZLE_CHEST.y + Math.sin(a) * 70, aim: a + Math.PI };
    if (c.y < PUZZLE_CHEST.y - 40) continue; // arriba está el pilar
    if (peds.some((q) => Math.hypot(q.x - c.x, q.y - c.y) < 50)) continue;
    const d = Math.hypot(c.x - p.body.x, c.y - p.body.y);
    if (!best || d < best.d) best = { ...c, d };
  }
  return best ?? { x: PUZZLE_CHEST.x, y: PUZZLE_CHEST.y + 70, aim: -Math.PI / 2 };
}

async function openChest(st) {
  const c = chestSpot(st);
  await walkTo(st, c.x, c.y, 12);
  await pressE(st, c.aim);
}

async function pressE(st, aim = Math.PI / 2) {
  cmd(st, 0, 0, BTN.interact, aim);
  await sleep(150);
  cmd(st, 0, 0);
  await sleep(120);
}

async function attack(st, aim) {
  st.send({ t: MSG.input, cmds: [{ seq: ++st.seq, moveX: 0, moveY: 0, aim, held: 0, pressed: BTN.attack, released: 0 }] });
  await sleep(120);
  cmd(st, 0, 0, 0, aim);
  await sleep(450);
}

/** Agarra la pieza `id`: se acerca por el lado más alejado de las otras piezas. */
async function grab(st, id) {
  const sides = [[0, 36, -Math.PI / 2], [0, -36, Math.PI / 2], [36, 0, Math.PI], [-36, 0, 0]];
  for (let attempt = 0; attempt < 4; attempt++) {
    const ped = st.match.puzzle.pedestals.find((q) => q.id === id);
    if (!ped) return false;
    const others = st.match.puzzle.pedestals.filter((q) => q.id !== id && !q.carriedBy);
    const score = ([ox, oy]) => Math.min(999, ...others.map((o) => Math.hypot(ped.x + ox - o.x, ped.y + oy - o.y)));
    const [ox, oy, aim] = [...sides].sort((p, q) => score(q) - score(p))[attempt];
    await walkTo(st, ped.x + ox, ped.y + oy, 8);
    await pressE(st, aim);
    const mine = st.match.puzzle.pedestals.find((q) => q.carriedBy === st.me);
    if (mine?.id === id) return true;
    // Tomó otra: la devuelve donde estaba (al mismo sitio, con [E] otra vez)
    if (mine) await pressE(st, aim);
  }
  return false;
}

/** Lleva la pieza que carga al nodo `idx` y la deja ahí (prueba por los cuatro lados). */
async function placeAt(st, id, node, idx) {
  for (const [ox, oy, aim] of [[0, 40, -Math.PI / 2], [0, -40, Math.PI / 2], [40, 0, Math.PI], [-40, 0, 0]]) {
    await walkTo(st, node.x + ox, node.y + oy, 10);
    await pressE(st, aim);
    const st2 = roomOf(st)?.puzzle?.pedestals.find((q) => q.id === id);
    if (st2?.placedOnNode === idx) return true;
    // Si la soltó en el suelo, la vuelve a agarrar
    if (!st.match.puzzle.pedestals.find((q) => q.id === id)?.carriedBy && !(await grab(st, id))) return false;
  }
  return false;
}

async function waitFor(fn, ms = 6000) {
  const t = Date.now();
  while (Date.now() - t < ms) {
    if (fn()) return true;
    await sleep(50);
  }
  return false;
}

async function solve(st, kind) {
  st.send({ t: MSG.debug, op: { op: 'puzzleRoom', kind } });
  const ok = await waitFor(() => roomOf(st)?.puzzle?.kind === kind && meOf(st));
  if (!ok) return { kind, ok: false, why: 'no llegó a la sala' };
  await sleep(500);
  const room = roomOf(st);
  const pz = room.puzzle;
  const nodes = roomNodePositions(room);
  const res = { kind, nodes: pz.nodes.length, distractors: pz.distractors, fallback: pz.fallback };
  const resourcesBefore = runOf(st.match, meOf(st)).resources.length;

  if (kind === 'INTERRUPTORES') {
    for (const idx of pz.expectedSequence) {
      // Por el centro de la sala, para no pisar los otros interruptores en el camino
      const c = chestSpot(st);
      await walkTo(st, c.x, c.y, 20);
      await walkTo(st, nodes[idx].x, nodes[idx].y, 10);
      await sleep(250);
    }
  } else if (kind === 'ANTORCHAS') {
    for (let i = 0; i < nodes.length; i++) {
      if (!pz.expectedLit[i]) continue;
      await walkTo(st, nodes[i].x, nodes[i].y + 50, 12);
      await pressE(st, -Math.PI / 2);
    }
    await openChest(st);
  } else if (kind === 'ALTAR') {
    for (let i = 0; i < nodes.length; i++) {
      if (pz.expectedLit[i]) continue;
      await walkTo(st, nodes[i].x, nodes[i].y + 56, 10);
      await attack(st, -Math.PI / 2);
    }
  } else if (kind === 'BALANZAS') {
    // v0.22.2: cada reliquia a su altar; las distractoras se quedan en el suelo
    for (const piece of pz.pedestals) {
      const bin = pz.binOf[piece.id];
      if (bin === null) continue;
      if (!(await grab(st, piece.id))) {
        const sp = st.match.puzzle.pedestals.find((q) => q.id === piece.id);
        const me = meOf(st).body;
        res.why = `no agarró ${piece.relicName} en (${Math.round(sp?.x)},${Math.round(sp?.y)}); jugador en (${Math.round(me.x)},${Math.round(me.y)}); lleva ${st.match.puzzle.pedestals.find((q) => q.carriedBy === st.me)?.id ?? 'nada'}`;
        break;
      }
      await placeAt(st, piece.id, nodes[bin], bin);
    }
    await openChest(st); // validar
  } else if (kind === 'MURO') {
    // v0.22.2: las tablillas al pilar, en el orden de los huecos
    for (const id of pz.wall.answers) {
      if (!(await grab(st, id))) {
        res.why = `no agarró ${id}`;
        break;
      }
      await walkTo(st, PROBLEM_PILLAR.x, PROBLEM_PILLAR.y + 62, 12);
      await pressE(st, -Math.PI / 2);
    }
  } else if (kind === 'HACES') {
    // v0.22.3: se para sobre cada espejo mal girado y lo gira con [E]; luego valida en el cofre
    const l = roomBeamLayout(room);
    for (let tries = 0; tries < 4; tries++) {
      const b = roomOf(st).puzzle.beam;
      const wrong = b.cells.map((_, i) => i).filter((i) => b.solution[i] !== null && b.cells[i].mirror !== b.solution[i]);
      if (!wrong.length) break;
      for (const i of wrong) {
        const c = nazcaCellCenter(l, i);
        await walkTo(st, c.x, c.y, 8);
        const before = roomOf(st).puzzle.beam.cells[i].mirror;
        await pressE(st, -Math.PI / 2);
        await waitFor(() => roomOf(st).puzzle.beam.cells[i].mirror !== before, 1500);
      }
    }
    await openChest(st); // validar
  } else if (kind === 'INTIHUATANA') {
    // v0.22.3: cada palanca desde el lado que gira el anillo por el camino más corto
    const levers = intiLeverPositions(pz.rings.length);
    for (let i = 0; i < pz.rings.length; i++) {
      for (let guard = 0; guard < 10; guard++) {
        const r = roomOf(st).puzzle.rings[i];
        if (r.pos === r.answer) break;
        const n = r.options.length;
        const fwd = (r.answer - r.pos + n) % n;
        const side = fwd <= n - fwd ? 1 : -1;
        await walkTo(st, levers[i].x + side * 30, levers[i].y, 8);
        const before = r.pos;
        await pressE(st, side > 0 ? Math.PI : 0);
        await waitFor(() => roomOf(st).puzzle.rings[i].pos !== before, 1500);
      }
    }
    await openChest(st); // validar
  } else if (kind === 'NAZCA') {
    const l = roomNazcaLayout(room);
    for (const cell of pz.board.path) {
      const c = nazcaCellCenter(l, cell);
      await walkTo(st, c.x, c.y, 6);
    }
  } else {
    for (let i = 0; i < nodes.length; i++) {
      const want = pz.pedestals.find((q) => q.conceptId === pz.nodes[i].entityId);
      if (!(await grab(st, want.id))) {
        res.why = `no agarró ${want.relicName}`;
        break;
      }
      await placeAt(st, want.id, nodes[i], i);
    }
  }
  await waitFor(() => roomOf(st)?.puzzle?.solved, 3000);
  res.solved = !!roomOf(st)?.puzzle?.solved;
  if (!res.solved && roomOf(st)?.puzzle?.pedestals?.length) res.placed = roomOf(st).puzzle.pedestals.map((q) => `${q.id}@${q.placedOnNode}${kind === 'BALANZAS' ? '/' + pz.binOf[q.id] : ''}`).join(' ');
  res.mistakes = roomOf(st)?.puzzle?.mistakes;
  if (res.solved) {
    await openChest(st);
    await waitFor(() => roomOf(st)?.chestOpened, 3000);
  }
  await sleep(800);
  res.chestOpened = !!roomOf(st)?.chestOpened;
  res.bag = runOf(st.match, meOf(st)).resources.length;
  res.resources = runOf(st.match, meOf(st)).resources.length - resourcesBefore;
  // En coop el cofre da el doble; el altar acertado, un recurso más (×2 en coop)
  res.ok = res.solved && res.chestOpened && res.mistakes === 0 && res.resources === (kind === 'ALTAR' ? 4 : 2);
  return res;
}

const host = connect('caballero', undefined, (code) => {
  connect('pistolero', code);
});
const t0 = Date.now();
await waitFor(() => host.playing && host.match && meOf(host), 20000);
host.send({ t: MSG.debug, op: { op: 'cheats', infiniteHp: true, infiniteMana: true } });
await sleep(1500);
const all = [];
for (const kind of KINDS) {
  if (Date.now() - t0 > LIMIT_MS) break;
  const r = await solve(host, kind);
  all.push(r);
  console.log(JSON.stringify(r));
}
const fine = all.length === KINDS.length && all.every((r) => r.ok);
console.log(fine ? `OK: las ${KINDS.length} salas resueltas por el servidor (cofre ×2 en coop)` : `FALLÓ (${all.length}/${KINDS.length} salas probadas)`);
console.log('avisos:', [...new Set(host.toasts)].slice(-12).join(' | '));
process.exit(fine ? 0 : 1);
