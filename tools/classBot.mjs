// v0.14.5: PRUEBA DE CLASES CONTRA EL SERVIDOR REAL. Dos bots (caballero anfitrión y pistolero) se
// unen a una sala, suben de nivel con el panel de depuración, eligen todas las habilidades y las
// usan una tras otra. Cada bot arma su copia de la partida con las fotos (como el navegador) y
// cuenta qué estado de su clase llegó: ondas, sierra, juicio, balas, monedas, marcas…
//   npm run build:server && GAME_PORT=3002 node tools/classBot.mjs [segundos] [clase del invitado]
// v0.18.0: el invitado puede ser el guerrero (`... node tools/classBot.mjs 25 guerrero`).
// v0.23.0: o el curandero (`... 25 curandero`): báculo dual, posturas y cargas (sin habilidades aún).
// (el servidor tiene que aceptar las órdenes de depuración: en desarrollo o con GAME_DEBUG=1)
import WebSocket from 'ws';
import * as game from '../dist-server/game.mjs';

const { MSG, PROTOCOL_VERSION, BTN, encode, decodeServer, createMatch, addMatchPlayer, applySnapshot, kitOf, runOf } = game;
const SECS = Number(process.argv[2] ?? 25);
const GUEST = process.argv[3] ?? 'pistolero';
const URL = `ws://localhost:${process.env.GAME_PORT ?? 3001}/ws`;
// v0.20.0: TIER3=1 da todas las hojas del Códice (las habilidades en Tier III)
const TIER3 = process.env.TIER3 === '1';
const SKILLS = { caballero: ['embiste', 'sierra', 'tajo', 'juicio'], pistolero: ['fullshot', 'fanning', 'coinshot', 'deadeye'], guerrero: ['provocar', 'giro', 'castigo', 'salto'], curandero: ['urna', 'atado', 'espejos', 'altar'] };
// Dead Eye antes del abanico (que vacía el tambor)
const BUTTONS = [BTN.attack, BTN.secondary, BTN.skill4, BTN.skill3, BTN.skill1, BTN.skill2];

function bot(classId, hostCode) {
  return new Promise((resolve) => {
    const ws = new WebSocket(URL);
    const send = (m) => ws.send(encode(m));
    const seen = {};
    const note = (k, ok) => {
      if (ok) seen[k] = (seen[k] ?? 0) + 1;
    };
    let me = '';
    let code = hostCode;
    let match = null;
    let playing = false;
    let seq = 0;
    let t0 = 0;
    let actionId = 1;
    let errors = 0;
    let snaps = 0;
    // v0.16.0: rebotes con que se vio por primera vez cada bala del Fanning
    const fanBounces = new Map();
    ws.on('open', () => send({ t: MSG.hello, v: PROTOCOL_VERSION, h: game.DATA_HASH }));
    ws.on('message', (d) => {
      const m = decodeServer(d.toString());
      if (!m) return;
      if (m.t === MSG.welcome) {
        me = m.id;
        if (!m.debug) console.log(`[${classId}] el servidor no acepta depuración (GAME_DEBUG=1)`);
        send(code ? { t: MSG.joinRoom, code } : { t: MSG.createRoom });
      }
      if (m.t === MSG.error || m.t === MSG.lobbyError) console.log(`[${classId}] error`, m.code ?? '', m.msg ?? '');
      if (m.t === MSG.room && m.room) {
        const mine = m.room.players.find((p) => p.id === me);
        if (!code) {
          code = m.room.code;
          bots.onCode?.(code);
        }
        if (m.room.state === 'lobby' && mine && mine.classId !== classId) send({ t: MSG.pickClass, classId });
        else if (m.room.state === 'lobby' && mine && !hostCode && m.room.players.length > 1 && m.room.players.every((p) => p.id === me || p.ready)) send({ t: MSG.startMatch });
        else if (m.room.state === 'lobby' && mine && hostCode && !mine.ready) send({ t: MSG.setReady, ready: true });
        if (m.room.state === 'playing' && !playing) {
          playing = true;
          t0 = Date.now();
          if (!hostCode) {
            // v0.18.6: el grupo recibe daño de verdad (el guerrero lo acumula para el Castigo) y pelea en
            // una sala de combate. v0.19.0: siempre, así los golpes también interrumpen cargas y canalizaciones
            const fights = true;
            send({ t: MSG.debug, op: { op: 'cheats', infiniteHp: !fights, infiniteMana: true } });
            for (let i = 0; i < 4; i++) send({ t: MSG.debug, op: { op: 'xp', amount: 5000 } });
            if (TIER3) send({ t: MSG.debug, op: { op: 'codexPages' } });
            if (fights) setTimeout(() => send({ t: MSG.debug, op: { op: 'combatRoom' } }), 4000);
          }
          // Las elecciones de habilidad (el servidor responde NOT_OFFERED si ya no quedan)
          let tries = 0;
          const pick = setInterval(() => {
            for (const skill of SKILLS[classId]) send({ t: MSG.action, id: actionId++, action: { type: 'chooseSkill', skill } });
            if (++tries > 6) clearInterval(pick);
          }, 500);
        }
      }
      // v0.19.0: los avisos de interrupción y de armadura de casteo llegan como eventos
      if (m.t === MSG.events) {
        for (const ev of m.events) {
          if (ev.type !== 'classFx' || ev.by !== me || ev.fx.k !== 'floatText') continue;
          if (ev.fx.text === '¡Interrumpido!') note('interrumpido', true);
          if (ev.fx.text === 'Armadura') note('armadura', true);
          // v0.20.1 Tier III del guerrero: Provocar que quiebra y Castigo que aturde
          if (ev.fx.text.startsWith('¡QUIEBRA!')) note('quiebra', true);
          if (ev.fx.text.startsWith('💢') && ev.fx.text.endsWith('aturde')) note('castigo aturde', true);
        }
      }
      if (m.t === MSG.snapshot) {
        snaps++;
        try {
          if (m.s.full && !match) {
            match = createMatch({ seed: m.s.seed, classId });
            for (const [id] of m.s.ent.players.u) addMatchPlayer(match, id, undefined, undefined, id === me ? classId : classId === 'caballero' ? GUEST : 'caballero');
          }
          if (match) {
            applySnapshot(match, m.s);
            const p = match.players.find((x) => x.id === me);
            const sim = p ? kitOf(match, p).sim : null;
            if (sim) {
              note('estado', true);
              note('caído', p.state.hp !== undefined ? p.state.hp <= 0 : runOf(match, p)?.hp <= 0);
              if (classId === 'caballero') {
                note('embiste', sim.embisteMs > 0);
                note('estocadas', sim.stabsLeft > 0);
                note('sierra', sim.saw !== null);
                note('carga tajo', sim.tajoCharging);
                note('ondas', sim.waves.length > 0);
                note('juicio', sim.juicioMs > 0);
              } else if (classId === 'curandero') {
                // v0.23.0: proyectiles de las dos posturas, cambio de postura y las 3 cargas del visor
                note('condena', sim.bolts.some((b) => b.stance === 'condena'));
                note('gracia', sim.bolts.some((b) => b.stance === 'gracia'));
                note('postura gracia', sim.stance === 'gracia');
                note('3 cargas', sim.charges.length === 3);
                note('mezcla', new Set(sim.charges).size === 2);
                note('enemigos', match.world.enemies.length > 0);
                // v0.23.1: urna (y su postura) y espejos
                note('urna', sim.urns.length > 0);
                note('urna gracia', sim.urns.some((u) => u.stance === 'gracia'));
                note('urna condena', sim.urns.some((u) => u.stance === 'condena'));
                note('espejos', sim.mirrors.length > 0);
                note('2 espejos', sim.mirrors.length === 2);
                note('abanico', sim.bolts.some((b) => b.mirrored));
                note('enemigos lentos', match.world.enemies.some((e) => e.status.has('control.lento.urna')));
                // v0.23.2: atado (aliado o enemigo), orbes y la Ira del Supay
                note('atado', sim.links.length > 0);
                note('atado enemigo', sim.links.some((l) => l.kind === 'enemy'));
                note('orbes', sim.orbs.length > 0);
                note('supay', sim.supay.length > 0);
                note('juicio', (sim.cooldowns.altar ?? 0) > 0);
                // v0.23.3 Tier III: urna cargada, aura/azufre y cono/haz de los espejos
                note('tier3 espejo', sim.mirrors.some((m) => m.tier >= 3));
                note('urna t3', sim.urns.some((u) => u.tier >= 3));
                note('urna cargada', sim.urns.some((u) => u.overcharge));
                note('aura', sim.zones.some((z) => z.kind === 'aura'));
                note('azufre', sim.zones.some((z) => z.kind === 'azufre'));
                note('cono', sim.flows.some((x) => x.kind === 'cono'));
                note('haz', sim.flows.some((x) => x.kind === 'haz'));
                note('2 atados', sim.links.length === 2);
              } else if (classId === 'guerrero') {
                // v0.18.0: el combo del champi (2 mazazos); sus habilidades llegan en las fases siguientes
                note('mazazo', p.state.attackCooldownMs > 0);
                note('2.º mazazo', p.state.comboIndex === 0 && p.state.attackCooldownMs > 0);
                // v0.18.1: mazazo en línea (clic derecho): preparación y golpe
                note('prepara línea', sim.slamWindupMs > 0);
                note('golpe en línea', sim.slamStrikeMs > 0);
                // v0.18.2: Provocar activa la furia
                note('furia', sim.furyMs > 0);
                // v0.18.3: el Giro (preparación o giro)
                note('giro', sim.spinWindupMs > 0 || sim.spinStrikeMs > 0);
                // v0.18.4: daño acumulado para el Castigo
                note('en sala', match.roomId !== null);
                note('enemigos', match.world.enemies.length > 0);
                note('acumulado', p.state.storedDamage > 0);
                note('castigo', (sim.cooldowns.castigo ?? 0) > 0);
                // v0.18.5: Salto del Inti (definitiva): en el aire
                note('salto', sim.saltoAir);
                // v0.20.2 Tier III: torbellino (golpes que quedan) y grietas del salto que frenan
                note('torbellino', sim.spinHitsLeft > 0);
                note('grietas', sim.cracks.length > 0);
                note('lentos', match.world.enemies.some((e) => e.status.has('control.lento')));
              } else {
                note('balas', sim.bullets.length > 0);
                note('lazo', sim.lassoMs > 0);
                note('carga full', sim.fullCharging);
                // v0.24.1: bala cargada y Full shot incrustado
                note('full cargado', sim.fullLoaded > 0);
                note('full incrustado', sim.pending.some((x) => x.a === 'stuck'));
                note('rebotes', sim.bullets.some((b) => b.kind === 'fan' && b.bounces < 997));
                note('abanico', (sim.cooldowns.get('fanning') ?? 0) > 0);
                for (const b of sim.bullets) if (b.kind === 'fan' && !fanBounces.has(b.id)) fanBounces.set(b.id, b.bounces);
                note('rebote', sim.bullets.some((b) => b.kind === 'fan' && b.bounces < fanBounces.get(b.id)));
                // v0.24.3 Tier III: 3 balas cargadas, Fanning perforante y con marcas, monedas en cadena
                note('3 cargas', sim.fullCharges > 1);
                note('perfora', sim.bullets.some((b) => b.pierced?.length > 0));
                note('marcas', sim.bullets.some((b) => b.markDamage > 0));
                note('2 monedas', sim.coins.length >= 2);
                note('monedas', sim.coins.length > 0);
                // v0.16.1: mitad que salta de una moneda a otra
                note('salto', sim.bullets.some((b) => b.kind === 'half' && b.target !== null && typeof b.target === 'object'));
                note('dead eye', sim.deadEyeChanneling);
                // v0.24.2: mitades que heredaron el Fanning o el Full shot
                note('mitad fan', sim.bullets.some((b) => b.kind === 'half' && b.halfOf === 'fan'));
                note('mitad full', sim.bullets.some((b) => b.kind === 'half' && b.halfOf === 'full'));
                // v0.16.3: balas que entraron con la pasiva Mostazero
                note('mostazero', sim.gun.passiveBullets > 0);
                note('recarga', sim.gun.reloadMs > 0);
              }
            }
          }
        } catch (e) {
          if (errors++ < 3) console.log(`[${classId}] error al aplicar la foto:`, e.message);
        }
      }
    });
    const iv = setInterval(() => {
      if (!playing) return;
      const t = (Date.now() - t0) / 1000;
      if (t > SECS) {
        clearInterval(iv);
        ws.close();
        const p = match?.players.find((x) => x.id === me);
        const run = p ? runOf(match, p) : null;
        resolve({ classId, snaps, errors, seen, level: run?.level, skills: run?.skillsUnlocked });
        return;
      }
      if (t < 4) return; // primero sube de nivel y elige
      const cmds = [1, 2, 3].map(() => {
        seq++;
        // Cada 150 pasos (2,5 s) otro botón: mantenido 40 pasos y suelto el resto (las habilidades largas terminan) (el ataque se repite)
        const phase = Math.floor(seq / 150) % BUTTONS.length;
        const btn = BUTTONS[phase];
        const step = seq % 150;
        const first = step === 1;
        // v0.23.1: los espejos del curandero se ponen con un toque (mantener F los gira)
        const holdSteps = classId === 'curandero' && btn === BTN.skill3 ? (Math.floor(seq / 150 / BUTTONS.length) % 2 === 0 ? 3 : 30) : 40;
        const last = step === holdSteps;
        const idle = step === 0 || step > holdSteps;
        let a = seq * 0.02;
        let aimDist;
        // v0.23.3: la urna cerca (120 px) para que los disparos le lleguen antes que a un enemigo
        if (classId === 'curandero' && btn === BTN.skill1) aimDist = 120;
        // v0.23.2: el atado del curandero apunta al compañero (o al enemigo más cercano en fases impares)
        if (classId === 'curandero' && btn === BTN.skill2 && match) {
          const meP = match.players.find((x) => x.id === me);
          const odd = Math.floor(seq / 150 / BUTTONS.length) % 2 === 1;
          const tgt = odd ? match.world.enemies.find((e) => !e.dead)?.body : match.players.find((x) => x.id !== me)?.body;
          if (meP && tgt) {
            a = Math.atan2(tgt.y - meP.body.y, tgt.x - meP.body.x);
            aimDist = Math.hypot(tgt.x - meP.body.x, tgt.y - meP.body.y);
          }
        }
        const cmd = { seq, moveX: 0, moveY: 0, aim: a, held: last || idle ? 0 : btn, pressed: !idle && (first || (phase === 0 && seq % 8 === 0)) ? btn : 0, released: last ? btn : 0 };
        // v0.23.3: tras poner la urna o un espejo, el curandero les dispara (sobrecarga, cono y haz)
        if (classId === 'curandero' && (btn === BTN.skill1 || btn === BTN.skill3) && step > holdSteps + 6 && step % 24 === 0 && match) {
          const meP = match.players.find((x) => x.id === me);
          const sim = meP ? kitOf(match, meP).sim : null;
          const tgt = btn === BTN.skill1 ? sim?.urns?.[0] : sim?.mirrors?.[sim.mirrors.length - 1];
          if (meP && tgt) {
            cmd.aim = Math.atan2(tgt.y - meP.body.y, tgt.x - meP.body.x);
            cmd.pressed |= BTN.attack;
            cmd.held |= BTN.attack;
          }
        }
        if (aimDist !== undefined) cmd.aimDist = aimDist;
        return cmd;
      });
      send({ t: MSG.input, cmds });
    }, 50);
  });
}

const bots = {};
const host = bot('caballero', null);
const guest = new Promise((resolve) => {
  bots.onCode = (code) => bot(GUEST, code).then(resolve);
});
const results = await Promise.all([host, guest]);
for (const r of results) console.log(`${r.classId} (nivel ${r.level}, ${r.skills?.join(' ')}): ${r.snaps} fotos, ${r.errors} errores;`, JSON.stringify(r.seen));
process.exit(0);
