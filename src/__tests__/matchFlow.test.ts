import { describe, expect, it } from 'vitest';
import { FINAL_FLOOR } from '../rules/dungeonGenerator';
import { computePlayerStats } from '../rules/stats';
import {
  BTN,
  CAMP,
  addMatchPlayer,
  campSpotNear,
  createFlow,
  createMatch,
  descend,
  emptyCommand,
  enterCamp,
  goToRoom,
  roomEntryPoint,
  stepMatchFlow,
  type MatchFlow,
  type PlayerCommand,
  type SimEvent,
  type SimMatch,
  runOf,
  statsOf
} from '../sim';
import { MAX_QUEUED_COMMANDS, MatchRunner, SIM_STEPS_PER_TICK, readAction, readCommand } from '../net/matchRunner';
import { makeBot } from './helpers/matchBot';

/** v0.12.4: el flujo de la run en Node (campamento, portal, puertas, pisos, caída, victoria). */

function setup(seed = 'flujo') {
  const m = createMatch({ seed, classId: 'caballero' });
  addMatchPlayer(m, 'p1');
  const flow = createFlow();
  enterCamp(m);
  m.world.events = [];
  let seq = 0;
  const step = (fill: (c: PlayerCommand) => void = () => {}): SimEvent[] => {
    const c = emptyCommand(++seq);
    fill(c);
    return stepMatchFlow(m, flow, [c]);
  };
  return { m, flow, step };
}

/** Camina hacia un punto hasta llegar (o hasta que pase algo: devuelve los eventos). */
function walkTo(m: SimMatch, step: (f?: (c: PlayerCommand) => void) => SimEvent[], x: number, y: number, maxSteps = 600, until?: (evs: SimEvent[]) => boolean): SimEvent[] {
  const out: SimEvent[] = [];
  for (let i = 0; i < maxSteps; i++) {
    const p = m.players[0];
    const dx = x - p.body.x;
    const dy = y - p.body.y;
    if (!until && Math.hypot(dx, dy) < 8) break;
    const evs = step((c) => {
      c.moveX = Math.abs(dx) > 4 ? Math.sign(dx) : 0;
      c.moveY = Math.abs(dy) > 4 ? Math.sign(dy) : 0;
    });
    out.push(...evs);
    if (until?.(evs)) break;
  }
  return out;
}

const pressE = (c: PlayerCommand) => {
  c.pressed = BTN.interact;
};

describe('flujo de la run (v0.12.4)', () => {
  it('campamento: el portal con [E] lleva a la sala de inicio del piso', () => {
    const { m, step } = setup();
    expect(m.roomId).toBeNull();
    expect(campSpotNear(m.players[0])).toBeNull();
    walkTo(m, step, CAMP.portal.x, CAMP.portal.y + 50);
    expect(campSpotNear(m.players[0])).toBe('portal');
    const evs = step(pressE);
    expect(m.roomId).toBe(m.dungeon.startRoomId);
    expect(evs).toContainEqual({ type: 'roomEntered', roomId: m.dungeon.startRoomId, from: null });
    expect(m.dungeon.rooms[m.dungeon.startRoomId].visited).toBe(true);
    // v0.12.5: la misma [E] no usa además el atril de la sala de inicio
    expect(evs.some((ev) => ev.type === 'roomUsed')).toBe(false);
  });

  it('puertas: al llegar a una puerta abierta pasa a la sala de al lado, por el lado opuesto', () => {
    const { m, flow, step } = setup();
    goToRoom(m, flow, m.dungeon.startRoomId, null);
    m.world.events = [];
    const door = m.world.terrain.doors.find((d) => !d.hiddenSecret)!;
    const evs = walkTo(m, step, door.x, door.y, 600, (e) => e.some((ev) => ev.type === 'roomEntered'));
    const entered = evs.find((ev) => ev.type === 'roomEntered');
    expect(entered).toMatchObject({ roomId: door.targetRoomId });
    expect(m.roomId).toBe(door.targetRoomId);
    // Llega junto a la puerta de regreso, no rebota en ella
    expect(flow.graceMs).toBeGreaterThan(0);
  });

  it('v0.17: por la puerta de una celda extra se entra a la sala XL por esa celda, y se vuelve por ella', () => {
    // Una semilla con una sala XL que tiene puerta en una celda extra
    let found: { m: SimMatch; flow: MatchFlow; step: ReturnType<typeof setup>['step']; xl: string; other: string } | null = null;
    for (let i = 0; i < 400 && !found; i++) {
      const s = setup(`puertas-xl-${i}`);
      const xl = s.m.dungeon.roomList.find((r) => r.xl && r.cellDoors?.length);
      if (xl) found = { ...s, xl: xl.id, other: xl.cellDoors![0].to };
    }
    expect(found).not.toBeNull();
    const { m, flow, step, xl, other } = found!;
    const xlRoom = m.dungeon.rooms[xl];
    const slot = xlRoom.cellDoors!.find((d) => d.to === other)!;
    // Las dos salas ya limpias (puertas abiertas)
    xlRoom.cleared = true;
    m.dungeon.rooms[other].cleared = true;

    goToRoom(m, flow, other, null);
    m.world.events = [];
    flow.graceMs = 0;
    const door = m.world.terrain.doors.find((d) => d.targetRoomId === xl)!;
    expect(door).toBeDefined();
    const p = m.players[0];
    const start = roomEntryPoint(m.dungeon.rooms[other], door.dir, xl);
    p.body.x = start.x;
    p.body.y = start.y;
    const evs = walkTo(m, step, door.x, door.y, 300, (e) => e.some((ev) => ev.type === 'roomEntered'));
    expect(evs.find((ev) => ev.type === 'roomEntered')).toMatchObject({ roomId: xl, from: slot.dir });
    expect(m.roomId).toBe(xl);
    // Aparece junto a la puerta de la celda extra (no en la ancla)
    const back = m.world.terrain.doors.find((d) => d.targetRoomId === other)!;
    expect(Math.hypot(p.body.x - back.x, p.body.y - back.y)).toBeLessThan(160);

    // Y vuelve por la misma puerta
    for (let i = 0; i < 40; i++) step();
    const evs2 = walkTo(m, step, back.x, back.y, 300, (e) => e.some((ev) => ev.type === 'roomEntered'));
    expect(evs2.find((ev) => ev.type === 'roomEntered')).toMatchObject({ roomId: other });
    expect(Math.hypot(p.body.x - door.x, p.body.y - door.y)).toBeLessThan(160);
  });

  it('caer en combate: renaces en la sala de inicio con la vida llena', () => {
    const { m, flow, step } = setup();
    goToRoom(m, flow, m.dungeon.startRoomId, null);
    runOf(m, m.players[0]).hp = 1;
    // Un golpe enemigo que llega en este paso
    m.world.events.push({ type: 'enemyStrike', id: 1, damage: 50, fromX: 0, fromY: 0 });
    const evs = step();
    expect(evs.some((ev) => ev.type === 'playerDowned')).toBe(true);
    expect(m.roomId).toBe(m.dungeon.startRoomId);
    expect(runOf(m, m.players[0]).hp).toBe(computePlayerStats(runOf(m, m.players[0])).maxHp);
  });

  it('trampilla: baja al campamento del piso siguiente con +25 de vida; del último no baja', () => {
    const { m } = setup();
    runOf(m, m.players[0]).hp = 10;
    expect(descend(m)).toBe(true);
    expect(m.floor).toBe(2);
    expect(m.roomId).toBeNull();
    expect(runOf(m, m.players[0]).hp).toBe(35);
    m.floor = FINAL_FLOOR;
    expect(descend(m)).toBe(false);
  });

  it('victoria: al caer el jefe final la run termina', () => {
    const { m, flow, step } = setup();
    runOf(m, m.players[0]).finalBossDefeated = true;
    expect(step()).toContainEqual({ type: 'runOver', victory: true });
    expect((flow as MatchFlow).over).toBe(true);
    expect(step()).toEqual([]);
  });
});

describe('partida en el servidor: MatchRunner (v0.12.4)', () => {
  it('SIM_STEPS_PER_TICK pasos de 60 Hz por tick (v0.15.0: 2); reconoce el último comando (ack); ignora a otros jugadores', () => {
    const r = new MatchRunner({ seed: 'runner', classId: 'caballero', playerId: 'g:a' });
    const first = r.tick();
    expect(first.some((ev) => ev.type === 'campEntered')).toBe(true);
    expect(SIM_STEPS_PER_TICK).toBe(2);
    expect(r.match.world.tick).toBe(SIM_STEPS_PER_TICK);
    const x0 = r.match.players[0].body.x;
    const cmds = Array.from({ length: SIM_STEPS_PER_TICK }, (_, i) => ({ ...emptyCommand(i + 1), moveX: 1 }));
    r.pushCommands('g:otro', cmds);
    r.tick();
    expect(r.match.players[0].body.x).toBe(x0);
    r.pushCommands('g:a', cmds);
    r.pushCommands('g:a', cmds); // repetidos: se ignoran
    r.tick();
    expect(r.match.players[0].body.x).toBeGreaterThan(x0);
    expect(r.snapshot().acks['g:a']).toBe(SIM_STEPS_PER_TICK);
    // Sin comandos nuevos repite el último (sigue caminando) sin reaplicar botones
    const x1 = r.match.players[0].body.x;
    r.tick();
    expect(r.match.players[0].body.x).toBeGreaterThan(x1);
  });

  it('el servidor juega una sala de combate entera con los comandos de un bot', () => {
    const r = new MatchRunner({ seed: 'bot-servidor', classId: 'caballero', playerId: 'g:a' });
    const m = r.match;
    const id = Object.keys(m.dungeon.rooms)
      .sort()
      .find((k) => m.dungeon.rooms[k].kind === 'COMBAT' && (m.dungeon.rooms[k].combatTemplate?.initialEnemies.length ?? 0) > 0)!;
    goToRoom(m, r.flow, id, null);
    const bot = makeBot(m);
    let cleared = false;
    let enemiesSeen = 0;
    for (let t = 0; t < 20 * 60 && !cleared; t++) {
      r.pushCommands('g:a', Array.from({ length: SIM_STEPS_PER_TICK }, () => bot()));
      const evs = r.tick();
      enemiesSeen = Math.max(enemiesSeen, r.snapshot().ent.enemies.ids.length);
      cleared = evs.some((ev) => ev.type === 'roomCleared');
    }
    expect(enemiesSeen).toBeGreaterThan(0);
    expect(cleared).toBe(true);
    expect(m.dungeon.rooms[id].cleared).toBe(true);
  });

  it('la cola de comandos tiene tope (descarta los más viejos)', () => {
    const r = new MatchRunner({ seed: 'cola', classId: 'caballero', playerId: 'g:a' });
    r.pushCommands('g:a', Array.from({ length: 40 }, (_, i) => emptyCommand(i + 1)));
    r.tick();
    expect(r.snapshot().acks['g:a']).toBe(40 - MAX_QUEUED_COMMANDS + SIM_STEPS_PER_TICK);
  });

  it('v0.12.8: al descartar comandos viejos no se pierden los clics', () => {
    const r = new MatchRunner({ seed: 'cola-clic', classId: 'caballero', playerId: 'g:a' });
    const cmds = Array.from({ length: 20 }, (_, i) => emptyCommand(i + 1));
    cmds[2].pressed = BTN.potion;
    runOf(r.match, r.match.players[0]).consumables.potion = 1;
    runOf(r.match, r.match.players[0]).hp = 10;
    r.pushCommands('g:a', cmds);
    const evs = [r.tick(), r.tick()].flat();
    expect(evs.some((ev) => ev.type === 'consumableUsed' && ev.ok)).toBe(true);
  });

  it('snapshot: run, jugador y sala; acciones de menú validadas', () => {
    const r = new MatchRunner({ seed: 'foto', classId: 'pistolero', playerId: 'g:a' });
    r.tick();
    const s = r.snapshot();
    expect(s.roomId).toBeNull();
    expect(s.ent.players.ids).toEqual(['g:a']);
    // v0.14.4: la foto completa trae al jugador entero (con los campos que viajan)
    expect(s.ent.players.u[0][1]).toMatchObject({ id: 'g:a' });
    expect(s.ent.players.u[0][1]).not.toHaveProperty('prevX');
    expect(s.full).toBe(true);
    // v0.13.0: la bolsa del grupo y la run de cada héroe
    const run = s.run as { party: { gold: number }; runs: Record<string, { hp: number }> };
    expect(run.runs['g:a'].hp).toBe(statsOf(r.match, r.match.players[0]).maxHp);
    expect(run.party.gold).toBe(runOf(r.match, r.match.players[0]).gold);
    expect(r.action('g:a', { type: 'bomb' })).toEqual({ ok: false, reason: 'IN_CAMP' });
    runOf(r.match, r.match.players[0]).gold = 999;
    expect(r.action('g:a', { type: 'buy', kind: 'potion' }).ok).toBe(true);
    expect(r.action('g:nadie', { type: 'potion' }).ok).toBe(false);
  });

  it('lectura de lo que manda el cliente: comandos acotados y acciones revisadas', () => {
    expect(readCommand({ seq: 5, moveX: 9, moveY: -0.2, aim: 1, held: 0xffff, pressed: 1, released: 0 })).toEqual({
      seq: 5, moveX: 1, moveY: -1, aim: 1, held: 0x7ff, pressed: 1, released: 0
    });
    expect(readCommand({ seq: 0, moveX: 0, moveY: 0, aim: 0, held: 0, pressed: 0, released: 0 })).toBeNull();
    expect(readCommand({ seq: 1, moveX: 'x' })).toBeNull();
    expect(readAction({ type: 'buy', kind: 'potion' })).toEqual({ type: 'buy', kind: 'potion' });
    expect(readAction({ type: 'buy', kind: 'oro' })).toBeNull();
    expect(readAction({ type: 'unequip', slot: 'casco' })).toBeNull();
    expect(readAction({ type: 'hackear' })).toBeNull();
  });
});
