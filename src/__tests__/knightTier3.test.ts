import { describe, expect, it } from 'vitest';
import { EMBISTE_TIER3, SKILL_BY_ID, TAJO_TIER3 } from '../data/skillCatalog';
import { embisteDurationMs, embisteStabsTotalDamage } from '../rules/skills';

describe('Tier III del caballero (v0.10.0)', () => {
  it('el embiste Tier III va 15% más lento y recorre la misma distancia', () => {
    const range = SKILL_BY_ID.embiste.base.range;
    const normal = embisteDurationMs(range, 900, false);
    const t3 = embisteDurationMs(range, 900, true);
    expect(t3).toBeCloseTo(normal / EMBISTE_TIER3.speedMult);
    // misma distancia: velocidad × tiempo
    expect(900 * EMBISTE_TIER3.speedMult * (t3 / 1000)).toBeCloseTo(range);
  });

  it('la ráfaga de estocadas pega más que un embiste si todas aciertan', () => {
    const dmg = SKILL_BY_ID.embiste.base.damage;
    expect(embisteStabsTotalDamage(dmg)).toBeGreaterThan(dmg);
    expect(EMBISTE_TIER3.stabs * EMBISTE_TIER3.stabIntervalMs).toBeLessThan(1000);
  });

  it('la onda Tier III del Tajo es más lenta que la normal (760) y golpea por ticks', () => {
    expect(TAJO_TIER3.speed).toBeLessThan(760);
    expect(TAJO_TIER3.tickMs).toBeGreaterThan(0);
    const ticks = SKILL_BY_ID.tajo.base.range / TAJO_TIER3.speed / (TAJO_TIER3.tickMs / 1000);
    // si arrastra a un enemigo todo el recorrido, el daño total no pasa de ~2,5 veces el golpe normal
    expect(ticks * TAJO_TIER3.tickDamageRatio).toBeLessThan(2.5);
  });

  it('los textos de Tier III describen el nuevo comportamiento', () => {
    expect(SKILL_BY_ID.embiste.tier3Text).toMatch(/estocadas/);
    expect(SKILL_BY_ID.sierra.tier3Text).toMatch(/regreso/);
    expect(SKILL_BY_ID.tajo.tier3Text).toMatch(/arrastra/);
  });
});
