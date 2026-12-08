import { describe, expect, it } from 'vitest';
import {
  BOSS_NET,
  BULLET_NET,
  BUSH_NET,
  ENEMY_NET,
  PLAYER_NET,
  SAME,
  applyDelta,
  diffWire,
  netFields,
  type NetRole,
  writeEntity
} from '../net/delta';
import { MatchRunner, SIM_STEPS_PER_TICK } from '../net/matchRunner';
import { applySnapshot, fromWire, mergeWire, toWire, type MatchSnapshot } from '../net/replica';
import type { DungeonRoom } from '../rules/dungeonGenerator';
import { BTN, addMatchPlayer, createMatch, goToRoom, kitNetFields, type PlayerCommand, type SimMatch } from '../sim';

/**
 * v0.14.4: réplica declarada. Viajan solo los campos declarados de cada entidad y solo lo que
 * cambió desde la foto anterior; la copia del navegador tiene que quedar igual que la del servidor.
 */

const PLAYERS = [
  { id: 'g:a', classId: 'caballero' as const },
  { id: 'g:b', classId: 'pistolero' as const }
];

/** La copia del navegador: misma semilla y mismos jugadores. */
function clientFor(r: MatchRunner): SimMatch {
  const c = createMatch({ seed: r.match.seed, classId: 'caballero' });
  for (const p of PLAYERS) addMatchPlayer(c, p.id, undefined, undefined, p.classId);
  return c;
}

/** Lo que viaja de la partida (los campos declarados), para comparar servidor y navegador. */
function view(m: SimMatch) {
  const w = m.world;
  const list = (xs: readonly object[], decl: Readonly<Record<string, NetRole>>) => xs.map((x) => writeEntity(x, netFields(decl), toWire));
  const kits: Record<string, unknown> = {};
  for (const [id, k] of Object.entries(m.kits)) kits[id] = { aim: k.aim, sim: writeEntity(k.sim, kitNetFields(k.classId), toWire) };
  return {
    roomId: m.roomId,
    players: list(m.players, PLAYER_NET),
    enemies: list(w.enemies, ENEMY_NET),
    bullets: list(w.enemyBullets, BULLET_NET),
    boss: w.boss ? writeEntity(w.boss, netFields(BOSS_NET), toWire) : null,
    bushes: list(w.bushes, BUSH_NET),
    kits
  };
}

/** Comando de bot: camina en círculo y ataca seguido. */
function bot(i: number, seq: number): PlayerCommand {
  const a = seq * 0.05 + i * 2;
  const attack = seq % 7 === i ? BTN.attack : 0;
  return { seq, moveX: Math.cos(a) > 0.3 ? 1 : Math.cos(a) < -0.3 ? -1 : 0, moveY: Math.sin(a) > 0.3 ? 1 : Math.sin(a) < -0.3 ? -1 : 0, aim: a, held: attack, pressed: attack, released: 0 };
}

function play(r: MatchRunner, client: SimMatch, ticks: number, seq: { n: number }, onSnap?: (s: MatchSnapshot) => void): void {
  for (let t = 0; t < ticks; t++) {
    PLAYERS.forEach((p, i) => r.pushCommands(p.id, Array.from({ length: SIM_STEPS_PER_TICK }, () => bot(i, ++seq.n))));
    r.tick();
    // Por la red: JSON de ida y vuelta
    const snap = JSON.parse(JSON.stringify(r.snapshot())) as MatchSnapshot;
    onSnap?.(snap);
    applySnapshot(client, snap);
    expect(view(client)).toEqual(view(r.match));
  }
}

function roomOf(r: MatchRunner, pick: (room: DungeonRoom) => boolean): DungeonRoom {
  const room = Object.values(r.match.dungeon.rooms)
    .sort((a, b) => a.id.localeCompare(b.id))
    .find(pick);
  if (!room) throw new Error('sin sala');
  return room;
}

describe('réplica declarada (v0.14.4)', () => {
  it('en combate con arbustos y en el jefe, la copia del navegador queda igual (2 jugadores)', () => {
    const r = new MatchRunner({ seed: 'delta', classId: 'caballero', playerId: 'g:a', players: PLAYERS });
    r.match.cheats.infiniteHp = true;
    const client = clientFor(r);
    const seq = { n: 0 };
    let partial = 0;
    let withDungeon = 0;
    play(r, client, 2, seq);
    goToRoom(r.match, r.flow, roomOf(r, (x) => x.kind === 'COMBAT' && x.bushes.length > 0).id, null);
    play(r, client, 120, seq, (s) => {
      if (!s.full) {
        partial++;
        if (s.dun !== undefined) withDungeon++;
      }
    });
    expect(client.world.bushes.length).toBeGreaterThan(0);
    expect(partial).toBeGreaterThan(80);
    // El reloj de los arbustos ya no manda el mapa en cada foto
    expect(withDungeon).toBeLessThan(partial / 4);

    goToRoom(r.match, r.flow, roomOf(r, (x) => x.kind === 'BOSS').id, null);
    play(r, client, 120, seq);
    expect(client.world.boss).not.toBeNull();
  });

  it('un campo que no está declarado no viaja', () => {
    const r = new MatchRunner({ seed: 'delta-campo', classId: 'caballero', playerId: 'g:a' });
    goToRoom(r.match, r.flow, roomOf(r, (x) => x.kind === 'COMBAT' && (x.combatTemplate?.initialEnemies.length ?? 0) > 0).id, null);
    r.tick();
    for (const e of r.match.world.enemies) (e as unknown as Record<string, unknown>).secretoDelServidor = 123;
    r.requestFull();
    const json = JSON.stringify(r.snapshot());
    expect(r.match.world.enemies.length).toBeGreaterThan(0);
    expect(json).not.toContain('secretoDelServidor');
    // Tampoco lo que calcula el navegador
    const s = JSON.parse(json) as MatchSnapshot;
    for (const [, e] of s.ent.enemies.u) expect(e).not.toHaveProperty('prevX');
  });

  it('en una foto parcial solo viaja lo que cambió de cada entidad', () => {
    const r = new MatchRunner({ seed: 'delta-parcial', classId: 'caballero', playerId: 'g:a' });
    r.tick();
    r.snapshot();
    r.tick();
    const s = r.snapshot();
    expect(s.full).toBe(false);
    // Nadie se movió: el jugador no trae nada (o solo campos sueltos)
    for (const [, d] of s.ent.players.u) expect((d as Record<string, unknown>).$p).toBe(1);
    expect(JSON.stringify(s).length).toBeLessThan(1500);
  });

  it('diffWire / applyDelta: campos nuevos, cambiados, anidados y borrados', () => {
    const before = { a: 1, b: { c: 2, d: [1, 2] }, gone: true };
    const after = { a: 1, b: { c: 3, d: [1, 2] }, nuevo: 'x' };
    const prev = toWire(before);
    const d = diffWire(prev, toWire(after));
    expect(d).toEqual({ $p: 1, b: { $p: 1, c: 3 }, gone: { $u: 1 }, nuevo: 'x' });
    expect(diffWire(prev, toWire(before))).toBe(SAME);
    const target = fromWire(prev) as Record<string, unknown>;
    const inner = target.b;
    applyDelta(target, JSON.parse(JSON.stringify(d)), mergeWire);
    expect(target).toEqual(after);
    // Sin cambiar la identidad de los objetos (las vistas guardan referencias)
    expect(target.b).toBe(inner);
  });
});
