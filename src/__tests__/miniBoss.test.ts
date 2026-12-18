import { describe, expect, it } from 'vitest';
import { BALANCE } from '../data/balanceConfig';
import { CODEX_ENTITIES, ENTITY_BY_ID } from '../data/codexEntities';
import { applyBossHpLoss, bossHealCeiling, type ActiveBossMinigame, createBossState, failBossMinigame } from '../rules/bossRules';
import { buildFloorBossProfile, generateDungeon, miniBossHp, type FloorBossProfile } from '../rules/dungeonGenerator';
import { buildPillars, buildTurrets, hitPillar, hitTurret } from '../rules/miniBossRules';
import { SeededRng } from '../rules/prng';
import { bossSwordArc, coopBossHp, createPlayer, createWorld, damageBoss, resetBossSwing, spawnBoss, stepBoss, type SimEvent, type SimWorld } from '../sim';
import { ROOM_CENTER_X, ROOM_CENTER_Y } from '../sim/room/layout';

/** v0.27.0: reglas comunes de los minijefes y el Degollador de Chavín. */

function degollador(floor = 1): FloorBossProfile {
  for (let i = 0; i < 200; i++) {
    const p = buildFloorBossProfile(floor, new SeededRng('x'), `semilla-${i}`);
    if (p.archetypeId === 'DEGOLLADOR_CHAVIN') return p;
  }
  throw new Error('sin Degollador');
}

const ofType = <T extends SimEvent['type']>(w: SimWorld, t: T) => w.events.filter((e) => e.type === t) as Extract<SimEvent, { type: T }>[];

function setup(players = 1) {
  const w = createWorld({ seed: 'deg' });
  const p = createPlayer(w, 'local', ROOM_CENTER_X, ROOM_CENTER_Y + 180);
  for (let i = 1; i < players; i++) createPlayer(w, `p${i}`, ROOM_CENTER_X + 40 * i, ROOM_CENTER_Y + 180);
  const b = spawnBoss(w, degollador());
  return { w, p, b };
}

describe('minijefes: reglas comunes (v0.27.0)', () => {
  it('vida: base × 1,05 por piso y +10 % por cada jugador de más', () => {
    expect(miniBossHp(1200, 1)).toBe(1200);
    expect(miniBossHp(1200, 2)).toBe(1260);
    expect(miniBossHp(1200, 3)).toBe(1320);
    expect(degollador(2).maxHp).toBe(1260);
    expect(coopBossHp(1200, 1)).toBe(1200);
    expect(coopBossHp(1200, 3)).toBe(1440);
    expect(setup(2).b.state.maxHp).toBe(1320);
  });

  it('los pisos I a III no repiten jefe en la misma partida, y el IV es el jefe final', () => {
    for (let i = 0; i < 40; i++) {
      const seed = `run-${i}`;
      const ids = [1, 2, 3].map((f) => generateDungeon(seed, { floor: f }).bossProfile.archetypeId);
      expect(new Set(ids).size).toBe(3);
      expect(ids).not.toContain('AMARU_FINAL');
    }
    expect(generateDungeon('run-1', { floor: 4 }).bossProfile.isFinal).toBe(true);
  });

  it('el fallo cura un 30 % sin pasar el techo del umbral anterior', () => {
    const st = createBossState(1000, { healRatioOnFail: 0.3, minigamePlan: ['TORRETAS', 'PILARES', 'PILARES'] });
    applyBossHpLoss(st, 260); // cruza el 75 %
    expect(st.hp).toBe(750);
    expect(bossHealCeiling(st)).toBe(1000);
    expect(failBossMinigame(st)).toBe(250); // 300 de cura, tope 1000
    applyBossHpLoss(st, 600); // cruza el 50 %
    expect(st.hp).toBe(500);
    expect(bossHealCeiling(st)).toBe(750);
    failBossMinigame(st);
    expect(st.hp).toBe(750);
    expect(st.phase).toBe('COMBAT');
  });
});

describe('Degollador: minijuegos (v0.27.0)', () => {
  it('Torretas: 4 cabezas, entre 1 y 3 válidas; romper una que no va falla', () => {
    for (let i = 0; i < 60; i++) {
      const mg = buildTurrets(new SeededRng(`t${i}`), CODEX_ENTITIES, [], 'chavin');
      expect(mg.turrets).toHaveLength(4);
      const valid = mg.turrets.filter((t) => t.valid).length;
      expect(valid).toBeGreaterThanOrEqual(1);
      expect(valid).toBeLessThanOrEqual(3);
    }
    const mg = buildTurrets(new SeededRng('t'), CODEX_ENTITIES, [], 'chavin');
    const bad = mg.turrets.findIndex((t) => !t.valid);
    hitTurret(mg, bad);
    hitTurret(mg, bad);
    expect(hitTurret(mg, bad)).toEqual({ destroyed: true, wrong: true, done: false });
  });

  it('la cultura del jefe sale en los íconos cerca del 75 % de las veces', () => {
    let withCulture = 0;
    for (let i = 0; i < 400; i++) {
      const mg = buildPillars(new SeededRng(`c${i}`), CODEX_ENTITIES, [], 'chavin', false);
      if (mg.pillars.some((p) => p.glyph.id === 'chavin')) withCulture++;
    }
    expect(withCulture / 400).toBeGreaterThan(0.7);
    expect(withCulture / 400).toBeLessThan(0.95);
  });

  it('Pilares: periodos distintos, en orden cronológico; uno fuera de orden los levanta todos', () => {
    const mg = buildPillars(new SeededRng('p'), CODEX_ENTITIES, [], 'chavin', false);
    const orders = mg.order.map((i) => mg.pillars[i].glyph.order);
    expect([...orders].sort((a, b) => a - b)).toEqual(orders);
    expect(new Set(orders).size).toBe(orders.length);
    expect(hitPillar(mg, mg.order[0])).toBe('ok');
    expect(hitPillar(mg, mg.order[2])).toBe('reset');
    expect(mg.next).toBe(0);
    expect(mg.pillars.every((p) => !p.broken)).toBe(true);
    for (let k = 0; k < mg.order.length - 1; k++) hitPillar(mg, mg.order[k]);
    expect(hitPillar(mg, mg.order[mg.order.length - 1])).toBe('done');
  });

  it('con las fichas del profesor usa esas, y completa si no alcanzan', () => {
    const mine = ['caral', 'chavin', 'paracas', 'nazca'].map((id) => ENTITY_BY_ID[id]);
    const mg = buildPillars(new SeededRng('prof'), mine, [], 'chavin', false);
    expect(mg.pillars.every((p) => mine.some((e) => e.id === p.glyph.id))).toBe(true);
    const few = buildTurrets(new SeededRng('pocas'), [ENTITY_BY_ID.caral], [], 'chavin');
    expect(few.turrets).toHaveLength(4);
  });
});

describe('Degollador en la simulación (v0.27.0)', () => {
  it('al 75 % se escuda con Torretas y sigue atacando; romper las válidas lo deja vulnerable 3 s', () => {
    const { w, p, b } = setup();
    damageBoss(w, 400);
    expect(b.state.phase).toBe('SHIELDED_MINIGAME');
    const mg = b.state.activeMinigame;
    if (mg?.kind !== 'TORRETAS') throw new Error('esperaba Torretas');
    expect(mg.turrets[0].x).toBeGreaterThan(0);
    // Sigue atacando mientras está escudado
    w.events.length = 0;
    for (let t = 0; t < 3000; t += w.stepMs) stepBoss(w, p, w.stepMs);
    expect(w.enemyBullets.some((x) => x.look === 'boss')).toBe(true);
    for (const t of mg.turrets.filter((q) => q.valid)) {
      for (let k = 0; k < 3; k++) {
        resetBossSwing(w);
        expect(bossSwordArc(w, t.x, t.y, 30, 10)).toBe(true);
      }
    }
    expect(b.state.phase).toBe('VULNERABLE');
    expect(b.state.vulnerableRemainingMs).toBe(BALANCE.miniBoss.vulnerableMs);
    expect(w.enemyBullets.some((x) => x.look === 'boss')).toBe(false);
  });

  it('se acaba el tiempo: castigo en área y se cura hasta el techo', () => {
    const { w, p, b } = setup();
    damageBoss(w, 400);
    expect(b.state.hp).toBe(900);
    for (let t = 0; t < 27_000; t += w.stepMs) stepBoss(w, p, w.stepMs);
    expect(b.state.phase).not.toBe('SHIELDED_MINIGAME');
    expect(b.state.hp).toBe(1200);
    expect(ofType(w, 'bossSeal').some((e) => !e.ok)).toBe(true);
  });

  it('al 50 % brotan los pilares y el jefe embiste al jugador', () => {
    const { w, p, b } = setup();
    damageBoss(w, 400);
    b.state.phase = 'COMBAT';
    b.state.activeMinigame = null;
    damageBoss(w, 400);
    const mg = b.state.activeMinigame as ActiveBossMinigame | null;
    if (mg?.kind !== 'PILARES') throw new Error('esperaba Pilares');
    const y0 = b.body.y;
    for (let t = 0; t < 1700; t += w.stepMs) stepBoss(w, p, w.stepMs);
    expect(Math.abs(b.body.y - y0)).toBeGreaterThan(40);
    // Un pilar delante del jugador: la embestida lo derriba (si es el que toca) o los levanta
    const first = mg.pillars[mg.order[0]];
    b.body.x = first.x;
    b.body.y = first.y - 120;
    p.body.x = first.x;
    p.body.y = first.y + 80;
    b.pattern = 'IDLE';
    mg.stage = 'aim';
    for (let t = 0; t < 2000 && mg.next === 0; t += w.stepMs) stepBoss(w, p, w.stepMs);
    expect(mg.next).toBe(1);
  });
});
