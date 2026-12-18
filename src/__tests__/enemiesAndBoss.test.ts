import { describe, expect, it } from 'vitest';
import { BALANCE } from '../data/balanceConfig';
import { ROMAN_SLOTS } from '../data/codexData';
import { applyDamageToBoss, createBossState, stepBossTimers } from '../rules/bossRules';
import {
  createCrowBrain,
  createWolfBrain,
  crowDamageTakenMultiplier,
  crowVolleyAngles,
  packChargeSlotsFree,
  stepCrowBrain,
  stepWolfBrain
} from '../rules/enemyAi';

describe('Lobo: acecho → telegrafía → embestida → recuperación', () => {
  it('recorre los estados y deja una ventana de castigo', () => {
    const cfg = BALANCE.enemies.wolf;
    const w = createWolfBrain(500, 1);
    stepWolfBrain(w, 400, { distToPlayer: 200, packAllowsCharge: true, nextCooldownMs: 1500 });
    expect(w.phase).toBe('STALK');
    const t = stepWolfBrain(w, 200, { distToPlayer: 200, packAllowsCharge: true, nextCooldownMs: 1500 });
    expect(t.startedTelegraph).toBe(true);
    expect(w.phase).toBe('TELEGRAPH');
    const c = stepWolfBrain(w, cfg.telegraphMs, { distToPlayer: 200, packAllowsCharge: true, nextCooldownMs: 1500 });
    expect(c.startedCharge).toBe(true);
    const e = stepWolfBrain(w, cfg.chargeMs, { distToPlayer: 200, packAllowsCharge: true, nextCooldownMs: 1500 });
    expect(e.endedCharge).toBe(true);
    expect(w.phase).toBe('RECOVER');
    stepWolfBrain(w, cfg.recoverMs, { distToPlayer: 200, packAllowsCharge: true, nextCooldownMs: 1500 });
    expect(w.phase).toBe('STALK');
    expect(w.cooldownMs).toBe(1500);
  });

  it('la manada solo deja embestir a un lobo a la vez', () => {
    const pack = [createWolfBrain(0, 1), createWolfBrain(0, -1), createWolfBrain(0, 1)];
    for (const w of pack) {
      const allow = packChargeSlotsFree(pack) > 0;
      stepWolfBrain(w, 16, { distToPlayer: 180, packAllowsCharge: allow, nextCooldownMs: 1000 });
    }
    expect(pack.filter((w) => w.phase === 'TELEGRAPH' || w.phase === 'CHARGE')).toHaveLength(1);
    expect(packChargeSlotsFree(pack)).toBe(0);
  });

  it('no embiste si el jugador está lejos', () => {
    const w = createWolfBrain(0, 1);
    stepWolfBrain(w, 16, { distToPlayer: 900, packAllowsCharge: true, nextCooldownMs: 1000 });
    expect(w.phase).toBe('STALK');
  });
});

describe('Cuervo: distancia → apunta → 3 proyectiles → descanso vulnerable', () => {
  it('dispara 3 proyectiles y queda vulnerable durante el descanso', () => {
    const cfg = BALANCE.enemies.crow;
    const c = createCrowBrain(100);
    stepCrowBrain(c, 120, { distToPlayer: 300, nextCooldownMs: 1500 });
    expect(c.phase).toBe('AIM');
    expect(crowDamageTakenMultiplier(c)).toBe(1);
    const fire = stepCrowBrain(c, cfg.aimMs, { distToPlayer: 300, nextCooldownMs: 1500 });
    expect(fire.fireVolley).toBe(true);
    expect(c.phase).toBe('REST');
    expect(crowDamageTakenMultiplier(c)).toBe(cfg.restDamageMult);
    expect(crowVolleyAngles(0)).toHaveLength(3);
    stepCrowBrain(c, cfg.restMs, { distToPlayer: 300, nextCooldownMs: 1500 });
    expect(c.phase).toBe('KEEP_AWAY');
  });
});

describe('Jefes con N umbrales', () => {
  it('los jefes de piso siguen con 3 bloqueos (75/50/25)', () => {
    const b = createBossState(600);
    expect(b.thresholds).toEqual([0.75, 0.5, 0.25]);
    expect(b.minigamePlan).toEqual(['TORRETAS', 'PILARES', 'PILARES_SALTOS']);
  });
});
