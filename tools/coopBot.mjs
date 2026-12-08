// v0.13.1: SEGUNDO JUGADOR DE PRUEBA para el cooperativo en local. Uso (con el servidor en marcha y una partida creada en el navegador):
//   npm run build:server && node tools/coopBot.mjs CODIGO [segundos]
// v0.13.2: con `host` en vez del código, el bot CREA la sala (imprime el código) y la empieza cuando alguien más esté listo.
// Se une con el código, elige pistolero, marca listo y, cuando empieza la partida, camina en círculos disparando.
import WebSocket from 'ws';
import * as game from '../dist-server/game.mjs';
const { MSG, PROTOCOL_VERSION, encode, decodeServer } = game;
const hosting = process.argv[2] === 'host';
let code = process.argv[2];
const secs = Number(process.argv[3] ?? 60);
// v0.14.0: `GAME_PORT` para usarlo contra un servidor en otro puerto (por defecto 3001)
const ws = new WebSocket(`ws://localhost:${process.env.GAME_PORT ?? 3001}/ws`);
let seq = 0, playing = false, t0 = 0, snaps = 0, me = '';
const send = (m) => ws.send(encode(m));
ws.on('open', () => send({ t: MSG.hello, v: PROTOCOL_VERSION, h: game.DATA_HASH }));
ws.on('message', (d) => {
  const m = decodeServer(d.toString());
  if (!m) return;
  if (m.t === MSG.welcome) { me = m.id; send(hosting ? { t: MSG.createRoom } : { t: MSG.joinRoom, code }); }
  if (m.t === MSG.lobbyError) console.log('lobby', m.code, m.msg);
  if (m.t === MSG.room && m.room) {
    const mine = m.room.players.find((p) => p.id === me);
    if (hosting && code !== m.room.code) { code = m.room.code; console.log('sala', code); }
    if (hosting && m.room.state === 'lobby' && m.room.players.length > 1 && m.room.players.every((p) => p.id === me || p.ready)) send({ t: MSG.startMatch });
    if (m.room.state === 'lobby' && mine && mine.classId !== 'pistolero') send({ t: MSG.pickClass, classId: 'pistolero' });
    else if (m.room.state === 'lobby' && mine && !mine.ready) send({ t: MSG.setReady, ready: true });
    if (m.room.state === 'playing' && !playing) { playing = true; t0 = Date.now(); console.log('jugando', me); }
  }
  if (m.t === MSG.snapshot) snaps++;
});
setInterval(() => {
  if (!playing) return;
  const t = (Date.now() - t0) / 1000;
  if (t > secs) { console.log('fin; fotos', snaps); ws.close(); process.exit(0); }
  const a = t * 1.5;
  const cmds = [1, 2, 3].map(() => ({ seq: ++seq, moveX: Math.cos(a) > 0.3 ? 1 : Math.cos(a) < -0.3 ? -1 : 0, moveY: Math.sin(a) > 0.3 ? 1 : Math.sin(a) < -0.3 ? -1 : 0, aim: a, held: 0, pressed: seq % 30 === 0 ? 1 : 0, released: 0 }));
  send({ t: MSG.input, cmds });
}, 50);
