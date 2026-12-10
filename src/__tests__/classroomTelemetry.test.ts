import { describe, expect, it } from 'vitest';
import { addMatchPlayer, applyMatchEvent, createMatch, type SimEvent } from '../sim';

/** v0.25.0: cada golpe al jugador dice de dónde vino (la telemetría registra la causa de cada caída). */
describe('causa de los golpes (v0.25.0)', () => {
  const causeOf = (ev: SimEvent): string | undefined => {
    const m = createMatch({ seed: 'causas', classId: 'caballero' });
    const p = addMatchPlayer(m, 'local');
    const out: SimEvent[] = [];
    const evFor = 'playerId' in ev ? { ...ev, playerId: p.id } : ev;
    applyMatchEvent(m, evFor as SimEvent, out);
    const hit = out.find((e) => e.type === 'playerHit');
    return hit?.type === 'playerHit' ? hit.cause : undefined;
  };

  it('enemigo, jefe, sello y trampa', () => {
    expect(causeOf({ type: 'enemyStrike', id: 1, damage: 5, fromX: 0, fromY: 0 })).toBe('enemigo');
    expect(causeOf({ type: 'bossStrike', damage: 5, fromX: 0, fromY: 0 })).toBe('jefe');
    expect(causeOf({ type: 'bossStrike', damage: 5, fromX: 0, fromY: 0, seal: true })).toBe('sello');
    expect(causeOf({ type: 'hazardTouched', playerId: 'x', damage: 5 })).toBe('trampa');
    // Fuera de la sala del jefe, las balas son de enemigos
    expect(causeOf({ type: 'bulletHitPlayer', playerId: 'x', damage: 5, fromX: 0, fromY: 0 })).toBe('enemigo');
  });
});
