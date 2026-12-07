import { describe, expect, it } from 'vitest';
import type { DungeonRoom } from '../rules/dungeonGenerator';
import { applySnapshot, SnapshotWriter } from '../net/replica';
import { makeBot } from './helpers/matchBot';
import {
  addMatchPlayer,
  applyMatchAction,
  applyMatchEvent,
  classOf,
  createFlow,
  createMatch,
  emptyCommand,
  enterMatchRoom,
  kitOf,
  runOf,
  spawnEnemy,
  spawnPickup,
  statsOf,
  stepMatch,
  teleportPlayer,
  type SimEvent,
  type SimMatch
} from '../sim';

/**
 * v0.13.0: VARIOS HÉROES en la misma partida. La bolsa (oro, consumibles, mochila, hojas) es
 * del grupo; la vida, el maná, el nivel, la XP, la clase y lo puesto son de cada uno.
 */

function firstCombatRoom(m: SimMatch): DungeonRoom {
  const rooms = Object.values(m.dungeon.rooms)
    .filter((r) => r.kind === 'COMBAT' && (r.combatTemplate?.initialEnemies.length ?? 0) > 0)
    .sort((a, b) => a.id.localeCompare(b.id));
  return rooms[0];
}

function duo(seed = 'coop') {
  const m = createMatch({ seed, classId: 'caballero' });
  const a = addMatchPlayer(m, 'g:a', 500, 400, 'caballero');
  const b = addMatchPlayer(m, 'g:b', 700, 400, 'pistolero');
  return { m, a, b };
}

describe('cooperativo: varios héroes en la simulación (v0.13.0)', () => {
  it('cada héroe tiene su clase, vida, nivel y kit; la bolsa es del grupo', () => {
    const { m, a, b } = duo();
    expect(classOf(m, a)).toBe('caballero');
    expect(classOf(m, b)).toBe('pistolero');
    expect(kitOf(m, a)).not.toBe(kitOf(m, b));
    const ra = runOf(m, a);
    const rb = runOf(m, b);
    expect(ra).toBe(m.run);
    expect(ra).not.toBe(rb);
    // Vida propia
    rb.hp -= 10;
    expect(ra.hp).toBe(statsOf(m, a).maxHp);
    // Oro, pociones y mochila compartidos
    ra.gold += 50;
    expect(rb.gold).toBe(ra.gold);
    expect(m.party.gold).toBe(ra.gold);
    rb.consumables.potion = 0;
    expect(ra.consumables.potion).toBe(0);
    expect(ra.inventory).toBe(rb.inventory);
    // El equipo inicial de los dos está en la mochila, cada uno con lo suyo puesto
    expect(ra.equipped.sword).not.toBe(rb.equipped.sword);
    expect(ra.inventory.some((i) => i.uid === rb.equipped.sword)).toBe(true);
    // El pistolero no usa escudo: no trae uno
    expect(rb.equipped.shield).toBeNull();
  });

  it('no puedes equipar ni descartar lo que lleva puesto un compañero', () => {
    const { m, a, b } = duo();
    const swordB = runOf(m, b).equipped.sword!;
    expect(applyMatchAction(m, a, { type: 'equip', uid: swordB })).toEqual({ ok: false, reason: 'ALLY_ITEM' });
    expect(applyMatchAction(m, a, { type: 'discard', uid: swordB })).toEqual({ ok: false, reason: 'ALLY_ITEM' });
    expect(runOf(m, b).equipped.sword).toBe(swordB);
  });

  it('una baja cuenta una vez y da su XP completa a cada héroe', () => {
    const { m, a, b } = duo();
    const out: SimEvent[] = [];
    applyMatchEvent(m, { type: 'enemyKilled', id: 1, kind: 'melee', x: 600, y: 400 }, out);
    expect(m.party.counters.kills).toBe(1);
    const xp = out.filter((e) => e.type === 'xpGained');
    expect(xp.map((e) => e.type === 'xpGained' && e.playerId)).toEqual([a.id, b.id]);
    expect(runOf(m, a).xp + runOf(m, a).level).toBe(runOf(m, b).xp + runOf(m, b).level);
    expect(runOf(m, a).xp + runOf(m, a).level).toBeGreaterThan(1);
  });

  it('el oro recogido va a la bolsa; el maná, a quien lo recoge', () => {
    const { m, a, b } = duo();
    enterMatchRoom(m, firstCombatRoom(m).id);
    m.world.enemies.length = 0;
    teleportPlayer(a, 300, 300);
    teleportPlayer(b, 800, 500);
    runOf(m, a).mana = 0;
    runOf(m, b).mana = 0;
    const gold0 = m.party.gold;
    spawnPickup(m.world, 'gold', 7, 800, 500);
    spawnPickup(m.world, 'mana', 5, 800, 500);
    for (let i = 0; i < 120; i++) stepMatch(m, []);
    expect(m.party.gold).toBe(gold0 + 7);
    expect(runOf(m, b).mana).toBeGreaterThan(runOf(m, a).mana);
  });

  it('los enemigos persiguen y golpean al jugador más cercano', () => {
    const { m, a, b } = duo('persecucion');
    enterMatchRoom(m, firstCombatRoom(m).id);
    m.world.enemies.length = 0;
    teleportPlayer(a, 260, 260);
    teleportPlayer(b, 760, 420);
    const e = spawnEnemy(m.world, 700, 420, 'melee');
    const d0 = Math.hypot(e.body.x - b.body.x, e.body.y - b.body.y);
    const hits: SimEvent[] = [];
    for (let i = 0; i < 600; i++) hits.push(...stepMatch(m, []).filter((ev) => ev.type === 'playerHit'));
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h) => h.type === 'playerHit' && h.playerId === b.id)).toBe(true);
    expect(runOf(m, a).hp).toBe(statsOf(m, a).maxHp);
    expect(Math.hypot(e.body.x - b.body.x, e.body.y - b.body.y)).toBeLessThanOrEqual(d0);
  });

  it('dos bots limpian juntos una sala, y es determinista', () => {
    const play = (seed: string) => {
      const { m, a, b } = duo(seed);
      const room = firstCombatRoom(m);
      enterMatchRoom(m, room.id);
      teleportPlayer(b, a.body.x + 60, a.body.y);
      const botA = makeBot(m, 0);
      const botB = makeBot(m, 1);
      const events: SimEvent[] = [];
      let steps = 0;
      while (!room.cleared && steps < 10800) {
        events.push(...stepMatch(m, [botA(), botB()]));
        steps++;
      }
      return { m, a, b, room, events, steps };
    };
    const r = play('dueto');
    expect(r.room.cleared).toBe(true);
    const kills = r.events.filter((e) => e.type === 'enemyKilled').length;
    expect(r.m.party.counters.kills).toBe(kills);
    // Los dos subieron lo mismo (la XP no se reparte)
    expect(runOf(r.m, r.a).xp).toBe(runOf(r.m, r.b).xp);
    expect(runOf(r.m, r.a).level).toBe(runOf(r.m, r.b).level);
    const trace = (x: ReturnType<typeof play>) =>
      [x.steps, x.m.party.gold, runOf(x.m, x.a).hp, runOf(x.m, x.b).hp, Math.round(x.a.body.x), Math.round(x.b.body.y), x.events.length].join(',');
    expect(trace(play('dueto'))).toBe(trace(r));
  });

  it('con 4 jugadores el paso corre con un comando por jugador (y sin comando, quieto)', () => {
    const m = createMatch({ seed: 'cuarteto', classId: 'caballero' });
    const ps = ['g:1', 'g:2', 'g:3', 'g:4'].map((id, i) => addMatchPlayer(m, id, 400 + i * 80, 400, i % 2 ? 'pistolero' : 'caballero'));
    enterMatchRoom(m, firstCombatRoom(m).id);
    const x0 = ps.map((p) => p.body.x);
    for (let s = 1; s <= 30; s++) {
      const c = emptyCommand(s);
      c.moveY = 1;
      stepMatch(m, [c, c, undefined, c]);
    }
    expect(ps[2].body.x).toBe(x0[2]);
    expect(ps[2].body.y).toBe(400);
    expect(ps[0].body.y).toBeGreaterThan(400);
    expect(ps[3].body.y).toBeGreaterThan(400);
  });

  it('la foto de la red lleva la bolsa una vez y la run de cada héroe', () => {
    const { m, b } = duo('foto');
    m.party.gold = 321;
    runOf(m, b).hp = 17;
    const snap = JSON.parse(JSON.stringify(new SnapshotWriter().write(m, createFlow(), 0)));
    expect(snap.run.party.gold).toBe(321);
    expect(snap.run.runs['g:b'].hp).toBe(17);
    expect('gold' in snap.run.runs['g:b']).toBe(false);
    // Un navegador con los mismos héroes la aplica
    const c = createMatch({ seed: 'foto', classId: 'caballero' });
    addMatchPlayer(c, 'g:a', 500, 400, 'caballero');
    const cb = addMatchPlayer(c, 'g:b', 700, 400, 'pistolero');
    applySnapshot(c, snap);
    expect(runOf(c, cb).gold).toBe(321);
    expect(runOf(c, cb).hp).toBe(17);
    expect(c.run.gold).toBe(321);
  });
});
