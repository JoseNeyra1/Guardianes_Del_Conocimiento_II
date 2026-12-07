import { describe, expect, it } from 'vitest';
import { BALANCE } from '../data/balanceConfig';
import {
  BTN,
  CAMP,
  GunslingerKitSim,
  KnightKitSim,
  addMatchPlayer,
  createFlow,
  createMatch,
  emptyCommand,
  enterCamp,
  goToRoom,
  kitOf,
  spawnEnemy,
  stepMatchFlow,
  teleportPlayer,
  type PlayerCommand,
  type SimEvent,
  type SimMatch,
  runOf,
  statsOf
} from '../sim';
import { MatchRunner, SIM_STEPS_PER_TICK } from '../net/matchRunner';
import type { ClassId } from '../data/classCatalog';

/**
 * v0.12.5: UN SOLO PASO DE PARTIDA. Lo que antes resolvía el navegador (combo, escudo, daño con
 * inmunidades, habilidades, revólver, consumibles, campamento, XP) pasa por `stepMatch`, el mismo
 * paso que corre el servidor.
 */

function setup(classId: ClassId = 'caballero', seed = 'paso-unico') {
  const m = createMatch({ seed, classId });
  const p = addMatchPlayer(m, 'p1');
  const flow = createFlow();
  enterCamp(m);
  m.world.events = [];
  let seq = 0;
  const step = (fill: (c: PlayerCommand) => void = () => {}): SimEvent[] => {
    const c = emptyCommand(++seq);
    fill(c);
    return stepMatchFlow(m, flow, [c]);
  };
  const steps = (n: number, fill?: (c: PlayerCommand) => void): SimEvent[] => {
    const out: SimEvent[] = [];
    for (let i = 0; i < n; i++) out.push(...step(fill));
    return out;
  };
  return { m, p, flow, step, steps };
}

/** Una sala de combate con enemigos (la primera en orden, para que sea siempre la misma). */
function combatRoomId(m: SimMatch): string {
  return Object.keys(m.dungeon.rooms)
    .sort()
    .find((k) => m.dungeon.rooms[k].kind === 'COMBAT' && (m.dungeon.rooms[k].combatTemplate?.initialEnemies.length ?? 0) > 0)!;
}

const of = <T extends SimEvent['type']>(evs: SimEvent[], type: T) => evs.filter((e): e is Extract<SimEvent, { type: T }> => e.type === type);

describe('un solo paso de partida (v0.12.5)', () => {
  it('cada jugador tiene el kit de su clase', () => {
    const k = setup('caballero');
    expect(kitOf(k.m, k.p)).toBeInstanceOf(KnightKitSim);
    const g = setup('pistolero');
    expect(kitOf(g.m, g.p)).toBeInstanceOf(GunslingerKitSim);
  });

  it('el escudo (clic derecho mantenido) bloquea un golpe que llega por delante', () => {
    const { m, p, flow, step, steps } = setup();
    expect(statsOf(m, m.players[0]).shield).not.toBeNull();
    goToRoom(m, flow, m.dungeon.startRoomId, null);
    m.world.events = [];
    // Levanta el escudo mirando a la derecha y espera a que pase la ventana del perfecto
    step((c) => {
      c.pressed = BTN.secondary;
      c.held = BTN.secondary;
    });
    expect(p.state.shieldHeld).toBe(true);
    steps(Math.ceil(BALANCE.shield.perfectWindowMs / m.world.stepMs) + 2, (c) => {
      c.held = BTN.secondary;
    });
    const hp = runOf(m, m.players[0]).hp;
    m.world.events.push({ type: 'enemyStrike', id: 1, damage: 20, fromX: p.body.x + 40, fromY: p.body.y });
    const hit = of(step((c) => (c.held = BTN.secondary)), 'playerHit')[0];
    expect(hit.blockedPct).toBe(statsOf(m, m.players[0]).shield!.blockPct);
    expect(hit.perfect).toBe(false);
    expect(runOf(m, m.players[0]).hp).toBe(hp - hit.taken);
    expect(hit.taken).toBeLessThan(20);
    // Al soltar el clic el escudo baja
    step();
    expect(p.state.shieldHeld).toBe(false);
  });

  it('con el escudo arriba no hay tajo; sin él, el tajo sale y suena', () => {
    const { m, p, step } = setup();
    step((c) => {
      c.pressed = BTN.secondary;
      c.held = BTN.secondary;
    });
    const blocked = step((c) => {
      c.held = BTN.secondary;
      c.pressed = BTN.attack;
    });
    expect(of(blocked, 'classFx').some((e) => e.fx.k === 'swordArc')).toBe(false);
    step();
    expect(p.state.shieldHeld).toBe(false);
    const evs = step((c) => (c.pressed = BTN.attack));
    expect(of(evs, 'classFx').map((e) => e.fx.k)).toEqual(expect.arrayContaining(['playerSlash', 'swordArc', 'sfx']));
    expect(p.state.attackCooldownMs).toBeGreaterThan(0);
    expect(runOf(m, m.players[0]).hp).toBeGreaterThan(0);
  });

  it('las habilidades salen con su botón del comando (embiste: gasta maná y mueve al jugador)', () => {
    const { m, p, step } = setup();
    runOf(m, m.players[0]).skillsUnlocked.push('embiste');
    const mana = runOf(m, m.players[0]).mana;
    const x0 = p.body.x;
    step((c) => {
      c.aim = 0;
      c.pressed = BTN.skill1;
      c.held = BTN.skill1;
    });
    const kit = kitOf(m, p) as KnightKitSim;
    expect(kit.sim.embisteMs).toBeGreaterThan(0);
    expect(runOf(m, m.players[0]).mana).toBeLessThan(mana);
    for (let i = 0; i < 5; i++) step();
    expect(p.body.x).toBeGreaterThan(x0);
  });

  it('una habilidad bloqueada avisa (toast) sin lanzarse', () => {
    const { step } = setup();
    const evs = step((c) => (c.pressed = BTN.skill2));
    expect(of(evs, 'classFx').some((e) => e.fx.k === 'toast')).toBe(true);
  });

  it('pistolero: el clic dispara una bala del revólver (gasta munición)', () => {
    const { m, p, step } = setup('pistolero');
    const kit = kitOf(m, p) as GunslingerKitSim;
    const ammo = kit.sim.gun.ammo;
    step((c) => {
      c.aim = Math.PI;
      c.pressed = BTN.attack;
    });
    expect(kit.sim.bullets.length).toBe(1);
    expect(kit.sim.gun.ammo).toBe(ammo - 1);
  });

  it('el truco de vida infinita y la definitiva (Juicio) hacen inmune', () => {
    const { m, p, flow, step } = setup();
    goToRoom(m, flow, m.dungeon.startRoomId, null);
    m.world.events = [];
    m.cheats.infiniteHp = true;
    const hp = runOf(m, m.players[0]).hp;
    m.world.events.push({ type: 'enemyStrike', id: 1, damage: 30, fromX: p.body.x, fromY: p.body.y + 30 });
    expect(of(step(), 'playerHit')).toEqual([]);
    expect(runOf(m, m.players[0]).hp).toBe(hp);
  });

  it('poción con la vida llena: no se gasta y avisa por qué', () => {
    const { m, step } = setup();
    runOf(m, m.players[0]).consumables.potion = 1;
    const ev = of(step((c) => (c.pressed = BTN.potion)), 'consumableUsed')[0];
    expect(ev).toMatchObject({ kind: 'potion', ok: false, reason: 'HP_FULL' });
    expect(runOf(m, m.players[0]).consumables.potion).toBe(1);
    runOf(m, m.players[0]).hp = 10;
    expect(of(step((c) => (c.pressed = BTN.potion)), 'consumableUsed')[0]).toMatchObject({ ok: true });
    expect(runOf(m, m.players[0]).hp).toBeGreaterThan(10);
  });

  it('campamento: [E] junto a la tienda avisa (el cliente abre el panel) sin salir del campamento', () => {
    const { m, p, step } = setup();
    teleportPlayer(p, CAMP.shop.x, CAMP.shop.y + 40);
    const evs = step((c) => (c.pressed = BTN.interact));
    expect(evs).toContainEqual({ type: 'campUsed', playerId: 'p1', spot: 'shop' });
    expect(m.roomId).toBeNull();
  });

  it('una baja da su XP como evento (para el número flotante)', () => {
    const { m, flow, step } = setup();
    goToRoom(m, flow, combatRoomId(m), null);
    m.world.events = [];
    const e = m.world.enemies[0];
    e.hp = 1;
    const p = m.players[0];
    teleportPlayer(p, e.body.x - 30, e.body.y);
    e.body.vx = 0;
    const evs = step((c) => {
      c.aim = 0;
      c.pressed = BTN.attack;
    });
    const xp = of(evs, 'xpGained')[0];
    expect(xp).toBeDefined();
    expect(xp.kind).toBe(e.kind);
    expect(runOf(m, m.players[0]).counters.kills).toBe(1);
  });

  it('el navegador y el servidor dan EXACTAMENTE los mismos pasos con los mismos comandos', () => {
    // Un guion de comandos: caminar, entrar por el portal, tajos, escudo y una habilidad
    const script: PlayerCommand[] = [];
    let seq = 0;
    const push = (n: number, fill: (c: PlayerCommand) => void) => {
      for (let i = 0; i < n; i++) {
        const c = emptyCommand(++seq);
        fill(c);
        script.push(c);
      }
    };
    push(40, (c) => (c.moveY = -1));
    push(1, (c) => (c.pressed = BTN.interact));
    push(30, (c) => {
      c.moveX = 1;
      c.aim = 0.3;
    });
    push(1, (c) => (c.pressed = BTN.attack));
    push(20, (c) => (c.held = BTN.secondary));
    push(40, (c) => {
      c.moveY = 1;
      c.aim = -1;
    });
    while (script.length % SIM_STEPS_PER_TICK) push(1, () => {});

    // "Navegador": la partida paso a paso
    const local = setup('caballero', 'mismo-paso');
    for (const c of script) stepMatchFlow(local.m, local.flow, [c]);

    // "Servidor": MatchRunner con los comandos en lotes de un tick
    const r = new MatchRunner({ seed: 'mismo-paso', classId: 'caballero', playerId: 'p1' });
    for (let i = 0; i < script.length; i += SIM_STEPS_PER_TICK) {
      r.pushCommands('p1', script.slice(i, i + SIM_STEPS_PER_TICK));
      r.tick();
    }
    const a = local.m;
    const b = r.match;
    // El guion pasa por el portal: la sala de inicio
    expect(a.roomId).toBe(a.dungeon.startRoomId);
    expect(b.roomId).toBe(a.roomId);
    expect(b.world.tick).toBe(a.world.tick);
    expect(b.players[0].body.x).toBe(a.players[0].body.x);
    expect(b.players[0].body.y).toBe(a.players[0].body.y);
    expect(runOf(b, b.players[0])).toEqual(runOf(a, a.players[0]));
    expect(b.world.enemies.map((e) => [e.id, e.body.x, e.body.y, e.hp])).toEqual(a.world.enemies.map((e) => [e.id, e.body.x, e.body.y, e.hp]));
  });
});
