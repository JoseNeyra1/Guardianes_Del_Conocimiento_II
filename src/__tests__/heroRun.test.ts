import { describe, expect, it } from 'vitest';
import { applySnapshot, SnapshotWriter } from '../net/replica';
import { createHeroRun, createParty, createRunState, HERO_KEYS, HeroRun, PARTY_KEYS } from '../rules/runState';
import { computePlayerStats } from '../rules/stats';
import { addMatchPlayer, createFlow, createMatch, runOf } from '../sim';

/**
 * v0.14.1: la run de cada héroe es un `HeroRun` con dos partes explícitas: `hero` (lo suyo) y
 * `party` (la bolsa común). Sin campos ocultos con `Object.defineProperty`.
 */
describe('HeroRun: lo del héroe y lo del grupo, explícitos (v0.14.1)', () => {
  it('lo del grupo es común a todos los héroes y lo del héroe es de cada uno', () => {
    const party = createParty();
    const a = createHeroRun(party, 'caballero');
    const b = createHeroRun(party, 'pistolero');
    a.gold = 777;
    a.consumables.potion = 9;
    expect(b.gold).toBe(777);
    expect(b.consumables.potion).toBe(9);
    expect(party.gold).toBe(777);
    a.hp = 12;
    a.level = 4;
    expect(b.hp).not.toBe(12);
    expect(b.level).toBe(1);
    expect(a.hero.hp).toBe(12);
  });

  it('el equipo inicial de cada héroe va a la mochila común, y cada uno lleva puesto el suyo', () => {
    const party = createParty();
    const a = createHeroRun(party, 'caballero');
    const b = createHeroRun(party, 'pistolero');
    const uidsA = Object.values(a.equipped).filter(Boolean);
    const uidsB = Object.values(b.equipped).filter(Boolean);
    expect(uidsA.length).toBeGreaterThan(0);
    expect(uidsB.length).toBeGreaterThan(0);
    for (const uid of [...uidsA, ...uidsB]) expect(party.inventory.some((i) => i.uid === uid)).toBe(true);
    // Sin uids repetidos: el contador de uids es del grupo
    const all = party.inventory.map((i) => i.uid);
    expect(new Set(all).size).toBe(all.length);
  });

  it('copiar lo del héroe no arrastra la bolsa, y JSON solo lleva lo del héroe', () => {
    const party = createParty();
    const a = createHeroRun(party, 'caballero');
    const copy = structuredClone(a.hero);
    expect(Object.keys(copy).sort()).toEqual([...HERO_KEYS].sort());
    copy.hp = 1;
    expect(a.hp).not.toBe(1);
    const json = JSON.parse(JSON.stringify(a));
    expect(Object.keys(json).sort()).toEqual([...HERO_KEYS].sort());
    for (const k of PARTY_KEYS) expect(json).not.toHaveProperty(k);
  });

  it('da las mismas estadísticas que una run plana con los mismos datos', () => {
    const plain = createRunState('pistolero');
    const party = createParty();
    const hero = createHeroRun(party, 'pistolero');
    expect(hero).toBeInstanceOf(HeroRun);
    expect(computePlayerStats(hero)).toEqual(computePlayerStats(plain));
  });

  it('la foto de la red manda la bolsa una sola vez y lo de cada héroe aparte', () => {
    const m = createMatch({ seed: 'bolsa', classId: 'caballero' });
    const a = addMatchPlayer(m, 'g:a', 400, 400, 'caballero');
    const b = addMatchPlayer(m, 'g:b', 600, 400, 'pistolero');
    runOf(m, a).gold = 432;
    runOf(m, b).hp = 21;
    const snap = new SnapshotWriter().write(m, createFlow(), {});
    const r = snap.run as { party: Record<string, unknown>; runs: Record<string, Record<string, unknown>> };
    expect(r.party.gold).toBe(432);
    for (const id of ['g:a', 'g:b']) {
      expect(Object.keys(r.runs[id]).sort()).toEqual([...HERO_KEYS].sort());
      expect(r.runs[id]).not.toHaveProperty('gold');
    }

    // El navegador aplica la foto: la bolsa es común y cada héroe recibe lo suyo
    const c = createMatch({ seed: 'bolsa', classId: 'caballero' });
    const ca = addMatchPlayer(c, 'g:a', 400, 400, 'caballero');
    const cb = addMatchPlayer(c, 'g:b', 600, 400, 'pistolero');
    applySnapshot(c, snap);
    expect(runOf(c, ca).gold).toBe(432);
    expect(runOf(c, cb).gold).toBe(432);
    expect(runOf(c, cb).hp).toBe(21);
    expect(runOf(c, ca).hp).not.toBe(21);
    // Sigue siendo la misma run (las vistas guardan la referencia)
    expect(c.runs['g:b']).toBeInstanceOf(HeroRun);
  });
});
