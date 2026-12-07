import { describe, expect, it } from 'vitest';
import { BALANCE } from '../data/balanceConfig';
import { applyBossHpLoss, applyDamageToBoss, createBossState } from '../rules/bossRules';
import { TEAM_RELATION, resolveHit, type DamageModifier, type HitIntent } from '../rules/damage';
import { crowDamageTakenMultiplier } from '../rules/enemyAi';
import { computeDamageTaken, playerDamageModifiers } from '../rules/stats';

const sword = (amount: number): HitIntent => ({ amount, sourceTeam: 'jugador', tags: ['espada'] });
const enemyHit = (amount: number): HitIntent => ({ amount, sourceTeam: 'hostil' });

describe('pipeline único de daño (v0.8.8)', () => {
  it('espada contra un enemigo normal: el daño entero, redondeado', () => {
    for (const dmg of [10, 13, 17.4, 24]) {
      const r = resolveHit(sword(dmg), { team: 'hostil', modifiers: [] });
      expect(r.applied).toBe('dano');
      expect(r.finalAmount).toBe(Math.round(dmg));
    }
  });

  it('cuervo en descanso recibe ×1.5 (igual que antes)', () => {
    const mult = crowDamageTakenMultiplier({ phase: 'REST' } as never);
    expect(mult).toBe(BALANCE.enemies.crow.restDamageMult);
    const mods: DamageModifier[] = [{ kind: 'multiplicador', id: 'cuervo-descanso', value: mult }];
    expect(resolveHit(sword(13), { team: 'hostil', modifiers: mods }).finalAmount).toBe(Math.round(13 * 1.5));
  });

  it('jugador: defensa con mínimo, escudo normal y escudo perfecto', () => {
    const hit = (amount: number, defense: number, pct: number, perfect = false) =>
      resolveHit(enemyHit(amount), { team: 'jugador', modifiers: playerDamageModifiers(defense, pct, perfect) });

    expect(hit(14, 0, 0).finalAmount).toBe(14);
    expect(hit(14, 2, 0).finalAmount).toBe(12);
    expect(hit(14, 20, 0).finalAmount).toBe(BALANCE.player.minDamageTaken);
    // Escudo 55%: 14 × 0.45 = 6.3 → 6 − 1 de defensa = 5
    const normal = hit(14, 1, 55);
    expect(normal).toEqual({ applied: 'dano', finalAmount: 5, blockedPct: 55, perfect: false });
    const perfect = hit(14, 1, 100, true);
    expect(perfect).toEqual({ applied: 'bloqueado', finalAmount: 0, blockedPct: 100, perfect: true });
    // Igual que la función de siempre
    for (const [a, d, p] of [[14, 0, 0], [14, 2, 0], [14, 0, 100], [14, 5, 80], [30, 3, 60]]) {
      expect(hit(a, d, p).finalAmount).toBe(computeDamageTaken(a, d, p));
    }
  });

  it('invulnerable: el golpe se ignora', () => {
    const r = resolveHit(enemyHit(50), { team: 'jugador', modifiers: [{ kind: 'inmune', id: 'dash' }] });
    expect(r.applied).toBe('ignorado');
    expect(resolveHit(enemyHit(50), { team: 'jugador', tags: ['inmune.dano'], modifiers: [] }).applied).toBe('ignorado');
  });

  it('jefe: escudado bloquea todo y vulnerable multiplica ×2.25, como applyDamageToBoss', () => {
    const shielded = resolveHit(sword(40), { team: 'hostil', modifiers: [{ kind: 'escudado', id: 'escudo-de-bloqueo' }] });
    expect(shielded.applied).toBe('bloqueado');
    expect(shielded.finalAmount).toBe(0);

    const viaPipeline = createBossState(600);
    const viaOld = createBossState(600);
    viaPipeline.phase = 'VULNERABLE';
    viaOld.phase = 'VULNERABLE';
    const r = resolveHit(sword(13), {
      team: 'hostil',
      modifiers: [{ kind: 'multiplicador', id: 'vulnerable', value: viaPipeline.vulnerableDamageMultiplier }]
    });
    expect(r.finalAmount).toBe(Math.round(13 * 2.25));
    expect(applyBossHpLoss(viaPipeline, r.finalAmount)).toEqual(applyDamageToBoss(viaOld, 13));
    expect(viaPipeline.hp).toBe(viaOld.hp);
  });

  it('los equipos: nadie se daña a sí mismo ni a sus aliados; las trampas dañan a todos', () => {
    expect(resolveHit({ amount: 10, sourceTeam: 'jugador' }, { team: 'jugador', modifiers: [] }).applied).toBe('ignorado');
    expect(resolveHit({ amount: 10, sourceTeam: 'hostil' }, { team: 'hostil', modifiers: [] }).applied).toBe('ignorado');
    expect(TEAM_RELATION.neutral.jugador).toBe('hostil');
    expect(TEAM_RELATION.neutral.hostil).toBe('hostil');
  });

  it('el orden de los modificadores no cambia el resultado', () => {
    const a: DamageModifier[] = [
      { kind: 'defensa', id: 'd', value: 2, min: 3 },
      { kind: 'bloqueo', id: 'e', pct: 50, perfect: false },
      { kind: 'multiplicador', id: 'm', value: 1.5 }
    ];
    const b = [...a].reverse();
    expect(resolveHit(enemyHit(20), { team: 'jugador', modifiers: a })).toEqual(
      resolveHit(enemyHit(20), { team: 'jugador', modifiers: b })
    );
  });
});
