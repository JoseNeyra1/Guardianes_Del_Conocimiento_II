import http from 'node:http';
import { describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { AUDIT_ACTIONS, audit, cleanAuditDetails } from '../audit.mjs';
import { BACKUP_TABLE_ORDER, checkBackupRateLimit, orderBackupTables, resetBackupLimiterForTest } from '../backup.mjs';
import { GRADES, gradeOf } from '../content.mjs';
import { sessionPayload, setSession, tempPassword } from '../auth.mjs';
import {
  DEFAULT_SCHOOL_SCHEDULE,
  cleanDebugSetting,
  cleanMaintenance,
  computeDebugAllowed,
  isInSchoolHours,
  parseHHMM
} from '../settings.mjs';
import { attachGameServer } from '../game/gameServer.mjs';
import { GRADES as TS_GRADES, gradeLabel } from '../../src/data/codexContent';
import * as protocol from '../../src/net/protocol.ts';
import * as lobbyMod from '../../src/net/lobby.ts';
import * as runnerMod from '../../src/net/matchRunner.ts';

/** v0.26.0: panel del admin. */
function fakeRes() {
  const headers = {};
  return { headers, getHeader: (k) => headers[k], setHeader: (k, v) => (headers[k] = v) };
}
const reqWith = (cookie) => ({ headers: { cookie } });

describe('panel del admin (v0.26.0)', () => {
  it('los grados del servidor y del navegador son los mismos', () => {
    expect([...TS_GRADES]).toEqual(GRADES);
    expect(gradeOf('S3')).toBe('S3');
    expect(gradeOf('s3')).toBeNull();
    expect(gradeOf(undefined)).toBeNull();
    expect(gradeLabel('S3')).toBe('3.º de Secundaria');
    expect(gradeLabel('P1')).toBe('1.º de Primaria');
    expect(gradeLabel(null)).toBe('Sin grado');
  });

  it('la contraseña temporal tiene 12 caracteres sin letras que se confunden', () => {
    const seen = new Set();
    for (let i = 0; i < 200; i++) {
      const p = tempPassword();
      expect(p).toMatch(/^[a-km-zA-HJ-NP-Z2-9]{12}$/);
      expect(p).not.toMatch(/[lIO01]/);
      seen.add(p);
    }
    expect(seen.size).toBe(200);
  });

  it('la sesión lleva su generación y el admin tiene su propia cookie', () => {
    const res = fakeRes();
    setSession({ headers: {} }, res, 'a', 7, 3);
    const cookie = String(res.headers['Set-Cookie']).split(';')[0];
    expect(cookie.startsWith('gdc_a=')).toBe(true);
    expect(String(res.headers['Set-Cookie'])).toContain('Max-Age=43200');
    expect(sessionPayload(reqWith(cookie), 'a')).toEqual({ id: 7, gen: 3 });
    // Una cookie de admin no sirve como profesor
    expect(sessionPayload(reqWith(cookie.replace('gdc_a=', 'gdc_t=')), 't')).toBeNull();
    // Una sesión vieja (sin generación) cuenta como la generación 0
    const res2 = fakeRes();
    setSession({ headers: {} }, res2, 't', 5);
    expect(sessionPayload(reqWith(String(res2.headers['Set-Cookie']).split(';')[0]), 't')).toEqual({ id: 5, gen: 0 });
  });
});

/** v0.26.1: servidor, interruptores (mantenimiento, depuración en horario escolar, backup) y auditoría. */
describe('panel del admin: servidor, ajustes y auditoría (v0.26.1)', () => {
  it('horario escolar en Lima (America/Lima, UTC-5): lunes a viernes de 07:30 a 15:30', () => {
    expect(parseHHMM('07:30')).toBe(450);
    expect(parseHHMM('15:30')).toBe(930);
    expect(parseHHMM('24:00')).toBeNull();
    expect(parseHHMM('7:30')).toBeNull();

    // 2026-12-07 es lunes; en Lima (UTC-5) las 07:30 son las 12:30Z y las 15:30 son las 20:30Z
    expect(isInSchoolHours(DEFAULT_SCHOOL_SCHEDULE, new Date('2026-12-07T12:29:00Z'))).toBe(false);
    expect(isInSchoolHours(DEFAULT_SCHOOL_SCHEDULE, new Date('2026-12-07T12:30:00Z'))).toBe(true);
    expect(isInSchoolHours(DEFAULT_SCHOOL_SCHEDULE, new Date('2026-12-11T20:29:00Z'))).toBe(true); // viernes 15:29
    expect(isInSchoolHours(DEFAULT_SCHOOL_SCHEDULE, new Date('2026-12-11T20:30:00Z'))).toBe(false); // viernes 15:30
    expect(isInSchoolHours(DEFAULT_SCHOOL_SCHEDULE, new Date('2026-12-12T15:00:00Z'))).toBe(false); // sábado 10:00
  });

  it('GAME_DEBUG sigue siendo el interruptor maestro y valida horario y mantenimiento', () => {
    const inside = new Date('2026-12-10T15:00:00Z'); // jueves 10:00 Lima
    const outside = new Date('2026-12-10T22:00:00Z'); // jueves 17:00 Lima
    const schoolMode = cleanDebugSetting({ mode: 'school_off' }).value;
    const onMode = cleanDebugSetting({ mode: 'on' }).value;
    const offMode = cleanDebugSetting({ mode: 'off' }).value;

    // Sin GAME_DEBUG=1 nunca hay depuración
    expect(computeDebugAllowed({ masterEnv: false, debugSetting: onMode, now: outside })).toBe(false);
    expect(computeDebugAllowed({ masterEnv: false, debugSetting: schoolMode, now: outside })).toBe(false);

    // Con GAME_DEBUG=1 manda el modo elegido
    expect(computeDebugAllowed({ masterEnv: true, debugSetting: onMode, now: inside })).toBe(true);
    expect(computeDebugAllowed({ masterEnv: true, debugSetting: offMode, now: outside })).toBe(false);
    expect(computeDebugAllowed({ masterEnv: true, debugSetting: schoolMode, now: inside })).toBe(false);
    expect(computeDebugAllowed({ masterEnv: true, debugSetting: schoolMode, now: outside })).toBe(true);

    // Validación de entradas
    expect(cleanDebugSetting({ mode: 'cualquiera' }).error).toBeTruthy();
    expect(cleanDebugSetting({ mode: 'school_off', schedule: { start: '16:00', end: '07:30' } }).error).toContain('posterior');
    expect(cleanDebugSetting({ mode: 'school_off', schedule: { days: [1, 8] } }).error).toBeTruthy();
    expect(cleanMaintenance({ enabled: 1, message: '  Volvemos   pronto  ' }).value).toEqual({
      enabled: true,
      message: 'Volvemos pronto'
    });
  });

  it('auditoría: quita contraseñas, tokens y texto largo de fichas, y un fallo en transacción usa SAVEPOINT sin romperla', async () => {
    const cleaned = cleanAuditDetails({
      name: 'Chavín',
      teacherId: 4,
      password: 'secreta',
      pass_hash: 'scrypt$abc',
      resetToken: 'tok123',
      pin: '1234',
      codexText: 'Texto completo de la ficha que no debe copiarse a la auditoría',
      codex_text: 'Otro texto largo',
      summary: 'Resumen',
      hint: 'Pista',
      wall: 'Frase del muro',
      nested: { cookie: 'gdc_a=xxx', note: 'Corrige el año' }
    });
    expect(cleaned).toEqual({
      name: 'Chavín',
      teacherId: 4,
      nested: { note: 'Corrige el año' }
    });
    expect(AUDIT_ACTIONS.length).toBeGreaterThanOrEqual(15);

    // Éxito dentro de una transacción: SAVEPOINT → INSERT → RELEASE SAVEPOINT
    const callsOk = [];
    const ok = await audit(
      { kind: 'admin', id: 1 },
      'ficha.aprobar',
      { kind: 'entity', id: 9 },
      { name: 'Paracas', password: 'no' },
      async (sql, params) => {
        callsOk.push([sql, params]);
      }
    );
    expect(ok).toBe(true);
    expect(callsOk.map((c) => c[0])).toEqual([
      'SAVEPOINT sp_audit',
      'INSERT INTO audit_log (actor_kind, actor_id, action, target_kind, target_id, details) VALUES ($1, $2, $3, $4, $5, $6::jsonb)',
      'RELEASE SAVEPOINT sp_audit'
    ]);
    expect(JSON.parse(callsOk[1][1][5])).toEqual({ name: 'Paracas' });

    // Fallo del INSERT dentro de una transacción: vuelve al SAVEPOINT y no lanza excepción
    const callsFail = [];
    const errSpy = console.error;
    console.error = () => {};
    try {
      const failed = await audit({ kind: 'teacher', id: 2 }, 'bloque.crear', { kind: 'block', id: 3 }, { name: 'Andes' }, async (sql) => {
        callsFail.push(sql);
        if (sql.startsWith('INSERT')) throw new Error('fallo simulado');
      });
      expect(failed).toBe(false);
    } finally {
      console.error = errSpy;
    }
    expect(callsFail).toEqual([
      'SAVEPOINT sp_audit',
      'INSERT INTO audit_log (actor_kind, actor_id, action, target_kind, target_id, details) VALUES ($1, $2, $3, $4, $5, $6::jsonb)',
      'ROLLBACK TO SAVEPOINT sp_audit',
      'RELEASE SAVEPOINT sp_audit'
    ]);
  });

  it('backup: ordena las tablas respetando claves foráneas, descarta nombres inseguros y aplica enfriamiento', () => {
    const ordered = orderBackupTables(['audit_log', 'tabla_futura', 'teachers', 'admins', 'malo; DROP TABLE x']);
    expect(ordered).toEqual(['admins', 'teachers', 'audit_log', 'tabla_futura']);
    expect(BACKUP_TABLE_ORDER).toContain('app_settings');
    expect(BACKUP_TABLE_ORDER).toContain('audit_log');

    resetBackupLimiterForTest(10_000);
    expect(checkBackupRateLimit(1000)).toEqual({ ok: true });
  });

  it('gameServer: mantenimiento bloquea salas y partidas nuevas con el mensaje del admin sin cortar las que están en curso, y debug cambia en vivo', async () => {
    const game = { ...protocol, ...lobbyMod, ...runnerMod };
    const { MSG, PROTOCOL_VERSION, WS_PATH, encode, decodeServer } = game;
    let maint = null;
    let dbg = true;
    const server = http.createServer((_req, res) => res.end('ok'));
    const gs = attachGameServer(server, {
      game,
      debug: () => dbg,
      maintenance: () => maint,
      reconnectGraceMs: 200,
      log: { error() {}, warn() {}, log() {} },
      async identify(req) {
        const id = req.headers['x-test-id'] || 'p1';
        return { id: `g:${id}`, kind: 'invitado', name: `J-${id}` };
      }
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const url = `ws://127.0.0.1:${server.address().port}${WS_PATH}`;

    function openClient(id) {
      const ws = new WebSocket(url, { headers: { 'x-test-id': id } });
      const msgs = [];
      const waiters = [];
      let cursor = 0;
      ws.on('message', (d) => {
        msgs.push(decodeServer(d.toString()));
        waiters.splice(0).forEach((w) => w());
      });
      return {
        ws,
        msgs,
        send: (m) => ws.send(encode(m)),
        closedP: new Promise((res) => ws.on('close', res)),
        until: async (pred) => {
          for (;;) {
            while (cursor < msgs.length) {
              const m = msgs[cursor++];
              if (m && pred(m)) return m;
            }
            await new Promise((r) => waiters.push(r));
          }
        }
      };
    }

    try {
      // Jugador A arranca su partida antes del mantenimiento
      const a = openClient('jugando0001');
      wsOpenSendHello(a, MSG, PROTOCOL_VERSION);
      const wa = await a.until((m) => m.t === MSG.welcome);
      expect(wa.debug).toBe(true);
      await a.until((m) => m.t === MSG.room);
      a.send({ t: MSG.createRoom });
      const { room } = await a.until((m) => m.t === MSG.room && m.room);
      a.send({ t: MSG.startMatch });
      await a.until((m) => m.t === MSG.snapshot);
      expect(gs.stats().matches).toBe(1);

      // El admin activa mantenimiento con un mensaje propio
      maint = 'Mantenimiento programado: volvemos a las 16:00.';

      // Jugador B intenta crear o unirse: recibe MAINTENANCE con el mensaje del admin
      const b = openClient('nuevo000002');
      wsOpenSendHello(b, MSG, PROTOCOL_VERSION);
      await b.until((m) => m.t === MSG.room);
      b.send({ t: MSG.createRoom });
      const errCreate = await b.until((m) => m.t === MSG.lobbyError);
      expect(errCreate).toEqual({ t: MSG.lobbyError, code: 'MAINTENANCE', msg: 'Mantenimiento programado: volvemos a las 16:00.' });
      b.send({ t: MSG.joinRoom, code: room.code });
      const errJoin = await b.until((m) => m.t === MSG.lobbyError);
      expect(errJoin).toEqual({ t: MSG.lobbyError, code: 'MAINTENANCE', msg: 'Mantenimiento programado: volvemos a las 16:00.' });

      // La partida en curso de A sigue viva, y al apagar debug en vivo ya no acepta órdenes de depuración
      dbg = false;
      a.send({ t: MSG.debug, op: { op: 'nextFloor' } });
      const snapStillCamp = await a.until((m) => m.t === MSG.snapshot);
      expect(snapStillCamp.s.roomId).toBeNull();

      // Un jugador que conecta con debug apagado recibe debug: false en welcome
      const c = openClient('sinDebug003');
      wsOpenSendHello(c, MSG, PROTOCOL_VERSION);
      const wc = await c.until((m) => m.t === MSG.welcome);
      expect(wc.debug).toBe(false);

      // La partida de A termina normal; al volver a la sala no puede arrancar otra mientras siga el mantenimiento
      gs.runners.get(room.code).match.party.finalBossDefeated = true;
      await a.until((m) => m.t === MSG.room && m.room?.state === 'results');
      a.send({ t: MSG.backToLobby });
      await a.until((m) => m.t === MSG.room && m.room?.state === 'lobby');
      a.send({ t: MSG.startMatch });
      const errStart = await a.until((m) => m.t === MSG.lobbyError);
      expect(errStart.code).toBe('MAINTENANCE');

      // Al quitar mantenimiento, B ya puede crear sala
      maint = null;
      b.send({ t: MSG.createRoom });
      const createdAfter = await b.until((m) => m.t === MSG.room && m.room);
      expect(createdAfter.room.code).toHaveLength(5);

      a.ws.close();
      b.ws.close();
      c.ws.close();
      await Promise.all([a.closedP, b.closedP, c.closedP]);
    } finally {
      gs.close();
      await new Promise((r) => server.close(r));
    }
  });
});

function wsOpenSendHello(client, MSG, PROTOCOL_VERSION) {
  client.ws.on('open', () => client.send({ t: MSG.hello, v: PROTOCOL_VERSION }));
}
