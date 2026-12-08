import { describe, expect, it } from 'vitest';
import { computePlayerStats } from '../rules/stats';
import {
  addMatchPlayer,
  applyMatchEvent,
  classOf,
  createMatch,
  emptyCommand,
  enterMatchRoom,
  heroRuns,
  removeMatchPlayer,
  runOf,
  statsOf,
  stepMatch,
  type SimMatch
} from '../sim';

/**
 * v0.14.0: la partida no tiene "primer jugador". Cada héroe tiene su run, su clase y sus
 * estadísticas; si se va el primero, los demás siguen igual y nadie hereda nada.
 */

function trio(seed = 'sin-lider'): SimMatch {
  const m = createMatch({ seed, classId: 'caballero' });
  addMatchPlayer(m, 'g:a', 400, 400, 'caballero');
  addMatchPlayer(m, 'g:b', 600, 400, 'pistolero');
  addMatchPlayer(m, 'g:c', 800, 400, 'caballero');
  return m;
}

const combatRoom = (m: SimMatch) =>
  Object.values(m.dungeon.rooms)
    .filter((r) => r.kind === 'COMBAT')
    .sort((a, b) => a.id.localeCompare(b.id))[0];

describe('cooperativo sin "primer jugador" (v0.14.0)', () => {
  it('si sale el primero a mitad del piso, los otros dos no cambian de run, clase ni estadísticas', () => {
    const m = trio();
    const [a, b, c] = m.players;
    enterMatchRoom(m, combatRoom(m).id);
    for (let i = 0; i < 10; i++) stepMatch(m, [emptyCommand(), emptyCommand(), emptyCommand()]);

    runOf(m, b).hp = 37;
    runOf(m, c).hp = 51;
    const runB = runOf(m, b);
    const runC = runOf(m, c);
    const maxHpB = computePlayerStats(runB).maxHp;
    const maxHpC = computePlayerStats(runC).maxHp;

    expect(removeMatchPlayer(m, a.id)).toBe(true);

    expect(m.players).toEqual([b, c]);
    expect(runOf(m, b)).toBe(runB);
    expect(runOf(m, c)).toBe(runC);
    expect(classOf(m, b)).toBe('pistolero');
    expect(classOf(m, c)).toBe('caballero');
    expect(runOf(m, b).hp).toBe(37);
    expect(runOf(m, c).hp).toBe(51);
    expect(statsOf(m, b).maxHp).toBe(maxHpB);
    expect(statsOf(m, c).maxHp).toBe(maxHpC);
    expect(heroRuns(m)).toEqual([runB, runC]);

    // La partida sigue sin errores con los dos que quedan
    expect(() => {
      for (let i = 0; i < 60; i++) stepMatch(m, [emptyCommand(), emptyCommand()]);
    }).not.toThrow();
    // La bolsa sigue siendo del grupo
    expect(runOf(m, b).gold).toBe(m.party.gold);
    expect(runOf(m, c).gold).toBe(m.party.gold);
  });

  it('pedir la run de un jugador que no está es un error, no se presta la de otro', () => {
    const m = trio();
    expect(() => runOf(m, { id: 'g:nadie' })).toThrow(/no tiene run/);
  });

  it('un recolectable de quien ya se fue no se le da a nadie', () => {
    const m = trio();
    const [a, b] = m.players;
    removeMatchPlayer(m, a.id);
    const gold = m.party.gold;
    const mana = runOf(m, b).mana;
    applyMatchEvent(m, { type: 'pickupCollected', id: 1, playerId: a.id, kind: 'gold', amount: 25, x: 0, y: 0 }, []);
    applyMatchEvent(m, { type: 'pickupCollected', id: 2, playerId: a.id, kind: 'mana', amount: 10, x: 0, y: 0 }, []);
    expect(m.party.gold).toBe(gold);
    expect(runOf(m, b).mana).toBe(mana);
  });

  it('una partida sin jugadores no tiene runs (no hay run "de reserva")', () => {
    const m = createMatch({ seed: 'vacia', classId: 'pistolero' });
    expect(heroRuns(m)).toEqual([]);
    expect(m.party.floor).toBe(1);
    const p = addMatchPlayer(m, 'g:solo');
    expect(classOf(m, p)).toBe('pistolero');
  });
});
