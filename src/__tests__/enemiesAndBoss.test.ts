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
import {
  FINAL_MINIGAME_PLAN,
  absorbFinalPolarityOrb,
  conceptMatches,
  deliverFinalRelicOrb,
  finalStoneHitsBoss,
  grabFinalStone,
  pickFinalRelicOrb,
  stepOnFinalQuadrant,
  toggleFinalTotem,
  validateFinalTotems
} from '../rules/finalBossRules';
import { CULTURE_GLYPHS } from '../data/codexData';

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
    expect(b.minigamePlan).toEqual(['ORBS_4', 'SAFE_ZONES_3_STEPS', 'SAFE_ZONES_3_STEPS']);
  });

  it('el jefe final tiene 5 bloqueos con 5 minijuegos distintos', () => {
    const b = createBossState(1500, {
      thresholds: BALANCE.finalBoss.thresholds,
      minigamePlan: FINAL_MINIGAME_PLAN,
      seedBase: 'amaru-test'
    });
    expect(new Set(b.minigamePlan).size).toBe(5);
    const seen: string[] = [];
    for (let i = 0; i < 5; i++) {
      // Forzar el siguiente bloqueo
      b.phase = 'COMBAT';
      b.activeMinigame = null;
      const r = applyDamageToBoss(b, 5000);
      expect(r.triggeredLockIndex).toBe(i);
      expect(b.hp).toBe(Math.round(1500 * BALANCE.finalBoss.thresholds[i]));
      seen.push(b.activeMinigame!.kind);
    }
    expect(seen).toEqual(FINAL_MINIGAME_PLAN);
    b.phase = 'COMBAT';
    b.activeMinigame = null;
    expect(applyDamageToBoss(b, 5000).defeatedNow).toBe(true);
  });

  function finalBossAt(lock: number) {
    const b = createBossState(1500, {
      thresholds: BALANCE.finalBoss.thresholds,
      minigamePlan: FINAL_MINIGAME_PLAN,
      healRatioOnFail: BALANCE.finalBoss.healRatioOnFail,
      seedBase: `amaru-${lock}`
    });
    for (let i = 0; i <= lock; i++) {
      b.phase = 'COMBAT';
      b.activeMinigame = null;
      applyDamageToBoss(b, 5000);
    }
    return b;
  }

  it('Fase 1 — tótems: acertar deja vulnerable, fallar cura y castiga', () => {
    const b = finalBossAt(0);
    const mg = b.activeMinigame!;
    if (mg.kind !== 'FINAL_TOTEMS') throw new Error('kind');
    for (const t of mg.totems) if (t.shouldLight) toggleFinalTotem(b, t.slot);
    expect(validateFinalTotems(b).success).toBe(true);
    expect(b.phase).toBe('VULNERABLE');

    const b2 = finalBossAt(0);
    const hpBefore = b2.hp;
    const res = validateFinalTotems(b2); // ninguno encendido: siempre hay al menos 2 que deben encenderse
    expect(res.failed).toBe(true);
    expect(res.punishDamage).toBeGreaterThan(0);
    expect(b2.hp).toBeGreaterThan(hpBefore);
  });

  it('Fase 2 — cuadrantes: orden estricto, reinicio por error y fallo tras demasiados errores', () => {
    const b = finalBossAt(1);
    const mg = b.activeMinigame!;
    if (mg.kind !== 'FINAL_QUADRANTS') throw new Error('kind');
    const wrong = ROMAN_SLOTS.find((s) => s !== mg.expected[0])!;
    const r = stepOnFinalQuadrant(b, wrong);
    expect(r.reset).toBe(true);
    expect(mg.progress).toBe(0);
    for (const s of mg.expected) {
      mg.lastSteppedSlot = null;
      stepOnFinalQuadrant(b, s);
    }
    expect(b.phase).toBe('VULNERABLE');

    const b2 = finalBossAt(1);
    const mg2 = b2.activeMinigame!;
    if (mg2.kind !== 'FINAL_QUADRANTS') throw new Error('kind');
    const bad = ROMAN_SLOTS.find((s) => s !== mg2.expected[0])!;
    let last;
    for (let i = 0; i <= mg2.maxMistakes; i++) {
      mg2.lastSteppedSlot = null;
      last = stepOnFinalQuadrant(b2, bad);
    }
    expect(last!.failed).toBe(true);
    expect(b2.phase).toBe('COMBAT');
  });

  it('Fase 3 — orbes y pilares: el orbe equivocado cura; 3 correctos rompen el sello', () => {
    const b = finalBossAt(2);
    const mg = b.activeMinigame!;
    if (mg.kind !== 'FINAL_ORBS_PILLARS') throw new Error('kind');
    const orb = mg.orbs[0];
    const wrongPillar = mg.pillars.find((p) => p.concept.id !== orb.conceptId)!;
    expect(pickFinalRelicOrb(b, orb.id)).toBe(true);
    const hp = b.hp;
    const wrong = deliverFinalRelicOrb(b, wrongPillar.slot);
    expect(wrong.correctDelivery).toBe(false);
    expect(b.hp).toBeGreaterThan(hp);
    for (const o of mg.orbs) {
      pickFinalRelicOrb(b, o.id);
      deliverFinalRelicOrb(b, mg.pillars.find((p) => p.concept.id === o.conceptId)!.slot);
    }
    expect(b.phase).toBe('VULNERABLE');
  });

  it('Fase 4 — polaridad: absorber lo verdadero suma, lo falso resta y castiga', () => {
    const b = finalBossAt(3);
    const mg = b.activeMinigame!;
    if (mg.kind !== 'FINAL_POLARITY') throw new Error('kind');
    const good = CULTURE_GLYPHS.find((c) => conceptMatches(c, mg.criterion))!;
    const bad = CULTURE_GLYPHS.find((c) => !conceptMatches(c, mg.criterion))!;
    absorbFinalPolarityOrb(b, good.id);
    expect(mg.collected).toBe(1);
    const r = absorbFinalPolarityOrb(b, bad.id);
    expect(r.punishDamage).toBeGreaterThan(0);
    expect(mg.collected).toBe(0);
    for (let i = 0; i < mg.needed; i++) absorbFinalPolarityOrb(b, good.id);
    expect(b.phase).toBe('VULNERABLE');
  });

  it('Fase 5 — sobrevivir, agarrar la piedra Chavín y lanzarla', () => {
    const b = finalBossAt(4);
    const mg = b.activeMinigame!;
    if (mg.kind !== 'FINAL_STONE') throw new Error('kind');
    const correct = mg.stones.find((s) => s.concept.id === 'chavin')!;
    expect(grabFinalStone(b, correct.slot).grabbed).toBe(false); // aún en supervivencia
    stepBossTimers(b, mg.surviveRemainingMs + 10);
    expect(mg.stage).toBe('STONES');
    const wrong = mg.stones.find((s) => s.concept.id !== 'chavin')!;
    expect(grabFinalStone(b, wrong.slot)).toEqual({ grabbed: false, correct: false });
    expect(wrong.crumbled).toBe(true);
    expect(grabFinalStone(b, correct.slot).grabbed).toBe(true);
    expect(finalStoneHitsBoss(b).success).toBe(true);
    expect(b.phase).toBe('VULNERABLE');
  });

  it('agotar el tiempo de un minijuego final cura al jefe', () => {
    const b = finalBossAt(0);
    const hp = b.hp;
    const r = stepBossTimers(b, 60000);
    expect(r.finalTimeoutHealed).toBeGreaterThan(0);
    expect(b.hp).toBeGreaterThan(hp);
    expect(b.phase).toBe('COMBAT');
  });
});
