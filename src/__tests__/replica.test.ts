import { describe, expect, it } from 'vitest';
import { MatchRunner, SIM_STEPS_PER_TICK, readDebug } from '../net/matchRunner';
import { applySnapshot, fromWire, mergeWire, toWire, type MatchSnapshot } from '../net/replica';
import { STATUS } from '../data/statusCatalog';
import { StatusSet } from '../rules/status';
import { BTN, addMatchPlayer, circleRectContact, createMatch, emptyCommand, goToRoom, type GunslingerSim, type PlayerCommand, type SimMatch, runOf } from '../sim';
import type { ClassId } from '../data/classCatalog';
import { computeSkillStats } from '../rules/skills';

/**
 * v0.12.6: RÉPLICA. El servidor simula; el navegador aplica sus fotos sobre su copia de la
 * partida y debe quedar con el mismo estado (lo que dibujan las vistas).
 */

const sansPrev = (list: unknown) => JSON.parse(JSON.stringify(list, (k, v) => (k === 'prevX' || k === 'prevY' ? undefined : v)));

function view(m: SimMatch) {
  const w = m.world;
  return {
    seed: m.seed,
    floor: m.floor,
    roomId: m.roomId,
    party: toWire(m.party),
    runs: toWire(m.runs),
    rooms: toWire(m.dungeon.rooms),
    players: sansPrev(toWire(m.players)),
    enemies: sansPrev(toWire(w.enemies)),
    bullets: sansPrev(toWire(w.enemyBullets)),
    boss: sansPrev(toWire(w.boss)),
    pickups: toWire(w.pickups),
    terrain: toWire(w.terrain),
    puzzle: toWire(m.puzzle),
    kits: Object.fromEntries(Object.entries(m.kits).map(([id, k]) => [id, toWire((k as unknown as { sim: unknown }).sim)]))
  };
}

function clientFor(r: MatchRunner, classId: ClassId): SimMatch {
  const m = createMatch({ seed: r.match.seed, classId });
  addMatchPlayer(m, r.playerId);
  return m;
}

/** Guion: caminar al portal, entrar, moverse atacando por la sala de inicio. */
function script(): PlayerCommand[] {
  const out: PlayerCommand[] = [];
  let seq = 0;
  const push = (n: number, fill: (c: PlayerCommand) => void) => {
    for (let i = 0; i < n; i++) {
      const c = emptyCommand(++seq);
      fill(c);
      out.push(c);
    }
  };
  push(40, (c) => (c.moveY = -1));
  push(1, (c) => (c.pressed = BTN.interact));
  push(30, (c) => (c.moveX = 1));
  push(1, (c) => (c.pressed = BTN.attack));
  push(20, (c) => (c.held = BTN.secondary));
  push(30, (c) => (c.moveY = 1));
  while (out.length % SIM_STEPS_PER_TICK) push(1, () => {});
  return out;
}

describe('réplica de la partida (v0.12.6)', () => {
  it('ida y vuelta: StatusSet, Map, Set y números no finitos', () => {
    const st = new StatusSet();
    st.add(STATUS.aturdido, 300);
    const v = { s: st, m: new Map([['tajo', 2]]), set: new Set([1, 2]), inf: Infinity, f: () => 1 };
    const back = fromWire(JSON.parse(JSON.stringify(toWire(v)))) as typeof v;
    expect(back.s).toBeInstanceOf(StatusSet);
    expect(back.s.remainingMs('aturdido')).toBe(300);
    expect(back.m.get('tajo')).toBe(2);
    expect([...back.set]).toEqual([1, 2]);
    expect(back.inf).toBe(Infinity);
    expect('f' in back).toBe(false);
  });

  it('poner al día conserva los objetos (por id) y borra lo que ya no está', () => {
    const a = { id: 1, hp: 5, brain: { x: 1 } };
    const list: unknown[] = [a, { id: 2, hp: 3 }];
    mergeWire(list, [{ id: 1, hp: 4 }]);
    expect(list).toHaveLength(1);
    expect(list[0]).toBe(a);
    expect(a).toEqual({ id: 1, hp: 4 });
  });

  for (const classId of ['caballero', 'pistolero'] as const) {
    it(`${classId}: la copia del navegador queda igual que la partida del servidor`, () => {
      const r = new MatchRunner({ seed: `replica-${classId}`, classId, playerId: 'g:a' });
      const client = clientFor(r, classId);
      const cmds = script();
      let deltas = 0;
      for (let i = 0; i < cmds.length; i += SIM_STEPS_PER_TICK) {
        r.pushCommands('g:a', cmds.slice(i, i + SIM_STEPS_PER_TICK));
        r.tick();
        // Por la red: JSON de ida y vuelta
        const snap = JSON.parse(JSON.stringify(r.snapshot())) as MatchSnapshot;
        if (!snap.full) deltas++;
        applySnapshot(client, snap);
        expect(view(client)).toEqual(view(r.match));
      }
      expect(deltas).toBeGreaterThan(0);
      expect(client.roomId).toBe(client.dungeon.startRoomId);
    });
  }

  it('pistolero v3: la mitad que salta a otra moneda viaja en la foto con su objetivo', () => {
    const r = new MatchRunner({ seed: 'replica-monedas', classId: 'pistolero', playerId: 'g:a' });
    const client = clientFor(r, 'pistolero');
    const tickAndApply = () => {
      r.tick();
      applySnapshot(client, JSON.parse(JSON.stringify(r.snapshot())) as MatchSnapshot);
      expect(view(client)).toEqual(view(r.match));
    };
    tickAndApply();
    const simOf = (m: SimMatch) => (m.kits['g:a'] as unknown as { sim: GunslingerSim }).sim;
    const sim = simOf(r.match);
    const p = r.match.players[0].body;
    // Una moneda a 200 px y una mitad que va hacia ella (no llega en un tick)
    sim.coins.push({ id: 9001, startX: p.x + 200, startY: p.y, dirX: 0, dirY: 0, dist: 0, ageMs: 0, lifeMs: 100000, x: p.x + 200, y: p.y, groundX: p.x + 200, groundY: p.y, stopped: true });
    sim.bullets.push({ id: 9002, x: p.x, y: p.y, dirX: 1, dirY: 0, speed: 900, traveled: 0, range: 760, damage: 10, kind: 'half', fullLevel: 0, target: { coin: 9001 }, bounces: 0, pierceLeft: 0, pierced: [], seek: false });
    // v0.16.2: la racha de monedas también viaja (la HUD la muestra en la ranura del Dead Eye)
    sim.coinStreak = 2;
    tickAndApply();
    expect(simOf(client).bullets.find((b) => b.id === 9002)?.target).toEqual({ coin: 9001 });
    expect(simOf(client).coinStreak).toBe(2);
  });

  it('sala de combate, cambio de piso y run nueva por depuración', () => {
    const r = new MatchRunner({ seed: 'replica-pisos', classId: 'caballero', playerId: 'g:a' });
    const client = clientFor(r, 'caballero');
    const tickAndApply = () => {
      r.tick();
      return applySnapshot(client, JSON.parse(JSON.stringify(r.snapshot())) as MatchSnapshot);
    };
    tickAndApply();
    const combat = Object.keys(r.match.dungeon.rooms)
      .sort()
      .find((k) => r.match.dungeon.rooms[k].kind === 'COMBAT' && (r.match.dungeon.rooms[k].combatTemplate?.initialEnemies.length ?? 0) > 0)!;
    goToRoom(r.match, r.flow, combat, null);
    for (let i = 0; i < 30; i++) tickAndApply();
    expect(client.world.enemies.length).toBeGreaterThan(0);
    expect(view(client)).toEqual(view(r.match));

    r.debug('g:a', { op: 'killAll' });
    tickAndApply();
    expect(client.world.enemies).toHaveLength(0);

    r.debug('g:a', { op: 'nextFloor' });
    const res = tickAndApply();
    expect(res.floorChanged).toBe(true);
    expect(client.floor).toBe(2);
    expect(client.roomId).toBeNull();
    expect(view(client)).toEqual(view(r.match));

    r.debug('g:a', { op: 'newRun', seed: 'OTRA-SEMILLA', floor: 1, sizePreset: 'COMPACT' });
    tickAndApply();
    expect(client.seed).toBe('OTRA-SEMILLA');
    expect(client.sizePreset).toBe('COMPACT');
    expect(view(client)).toEqual(view(r.match));
  });

  it('v0.18.6: la orden combatRoom lleva desde el campamento a una sala de combate con enemigos', () => {
    const r = new MatchRunner({ seed: 'combate', classId: 'guerrero', playerId: 'g:a' });
    r.tick();
    expect(r.match.roomId).toBeNull();
    expect(readDebug({ op: 'combatRoom' })).toEqual({ op: 'combatRoom' });
    r.debug('g:a', { op: 'combatRoom' });
    for (let i = 0; i < 30; i++) r.tick();
    const room = r.match.dungeon.rooms[r.match.roomId!];
    expect(room.kind).toBe('COMBAT');
    expect(r.match.world.enemies.length).toBeGreaterThan(0);
    // Otra vez: a otra sala de combate (no a la misma)
    r.debug('g:a', { op: 'combatRoom' });
    expect(r.match.roomId).not.toBe(room.id);
  });

  it('v0.20.0: la orden codexPages da todas las hojas y deja las habilidades en Tier III', () => {
    const r = new MatchRunner({ seed: 'hojas', classId: 'pistolero', playerId: 'g:a' });
    const run = runOf(r.match, r.match.players[0]);
    expect(computeSkillStats(run, 'fullshot').hasTier3).toBe(false);
    expect(readDebug({ op: 'codexPages' })).toEqual({ op: 'codexPages' });
    r.debug('g:a', { op: 'codexPages' });
    for (const id of ['fullshot', 'fanning', 'coinshot'] as const) expect(computeSkillStats(run, id).hasTier3).toBe(true);
  });

  it('v0.19.1: al entrar sin puerta de llegada el héroe no queda dentro de una roca ni sobre pinchos', () => {
    let checked = 0;
    for (const seed of ['combate', 'rocas-1', 'rocas-2', 'rocas-3', 'rocas-4']) {
      const r = new MatchRunner({ seed, classId: 'guerrero', playerId: 'g:a' });
      const p = r.match.players[0];
      for (const room of Object.values(r.match.dungeon.rooms)) {
        if (room.kind !== 'COMBAT') continue;
        goToRoom(r.match, r.flow, room.id, null);
        const w = r.match.world;
        const body = { x: p.body.x, y: p.body.y, r: p.body.r };
        for (const s of [...w.room.solids, ...w.room.playerSolids, ...w.terrain.spikes]) expect(circleRectContact(body, s)).toBeNull();
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(10);
  });

  it('la Crónica: la da el servidor al llegar a cada campamento (los temas menos vistos)', () => {
    const r = new MatchRunner({ seed: 'cronica', classId: 'caballero', playerId: 'g:a', cronica: { topics: [3, 5, 7, 9], seen: { 3: 2, 5: 0, 7: 1 } } });
    const evs = r.tick();
    expect(evs).toContainEqual({ type: 'cronicaPages', topics: [5, 9] });
    expect(runOf(r.match, r.match.players[0]).cronica).toEqual([5, 9]);
    r.debug('g:a', { op: 'nextFloor' });
    r.debug('g:a', { op: 'nextFloor' });
    expect(r.tick()).toContainEqual({ type: 'cronicaPages', topics: [7, 3] });
  });

  it('la foto en cada tick es pequeña; la completa trae el mapa', () => {
    const r = new MatchRunner({ seed: 'tamano', classId: 'caballero', playerId: 'g:a' });
    r.tick();
    const full = JSON.stringify(r.snapshot());
    r.tick();
    const delta = JSON.stringify(r.snapshot());
    expect(delta.length).toBeLessThan(full.length / 3);
    expect(delta.length).toBeLessThan(6000);
  });
});

describe('pausa con un menú abierto (v0.12.6)', () => {
  it('con el botón de pausa mantenido el servidor no avanza la partida', () => {
    const r = new MatchRunner({ seed: 'pausa', classId: 'caballero', playerId: 'g:a' });
    r.tick();
    const t = r.match.world.tick;
    r.pushCommands('g:a', [1, 2, 3].map((seq) => ({ ...emptyCommand(seq), moveX: 1, held: BTN.pause })));
    r.tick();
    expect(r.match.world.tick).toBe(t);
    // Sin comandos nuevos sigue en pausa (repite el último)
    r.tick();
    expect(r.match.world.tick).toBe(t);
    r.pushCommands('g:a', [4, 5, 6].map((seq) => emptyCommand(seq)));
    r.tick();
    expect(r.match.world.tick).toBe(t + SIM_STEPS_PER_TICK);
  });
});

describe('depuración en la sala del jefe (v0.12.6)', () => {
  it('vencer al jefe con "matar a todos" limpia la sala, da la XP y deja la trampilla', () => {
    const r = new MatchRunner({ seed: 'jefe-debug', classId: 'caballero', playerId: 'g:a' });
    const m = r.match;
    const bossId = Object.keys(m.dungeon.rooms).find((k) => m.dungeon.rooms[k].kind === 'BOSS')!;
    goToRoom(m, r.flow, bossId, null);
    r.tick();
    const xp = runOf(m, m.players[0]).xp;
    const evs = [];
    for (let i = 0; i < 40 && !m.dungeon.rooms[bossId].cleared; i++) {
      r.debug('g:a', { op: 'killAll' });
      evs.push(...r.tick());
    }
    expect(m.dungeon.rooms[bossId].cleared).toBe(true);
    expect(evs.some((ev) => ev.type === 'bossCleared')).toBe(true);
    expect(runOf(m, m.players[0]).xp).toBeGreaterThan(xp);
    expect(m.world.terrain.doorsLocked).toBe(false);
  });
});
