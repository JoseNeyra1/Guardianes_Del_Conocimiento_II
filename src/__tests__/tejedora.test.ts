import { describe, expect, it } from 'vitest';
import { CODEX_CRITERIA, CODEX_ENTITIES, ENTITY_BY_ID, entityMatches } from '../data/codexEntities';
import { bossProfileById } from '../rules/dungeonGenerator';
import { buildLanes, buildSpheres, breakSphere } from '../rules/miniBossRules';
import type { ActiveBossMinigame } from '../rules/bossRules';
import { SeededRng } from '../rules/prng';
import { bossSwordArc, createPlayer, createWorld, damageBoss, resetBossSwing, spawnBoss, stepBoss, stepPlayer, type SimWorld } from '../sim';
import { SPHERES_WIND, THREAD_SLOW } from '../sim/boss/fields';
import { laneY } from '../sim/boss/tejedora';
import { ROOM_CENTER_X, ROOM_CENTER_Y } from '../sim/room/layout';

/** v0.27.1: la Tejedora de Paracas. */

function setup() {
  const w = createWorld({ seed: 'tej' });
  w.playerBounds = { minX: 184, minY: 176, maxX: 1016, maxY: 624 };
  const p = createPlayer(w, 'local', ROOM_CENTER_X, ROOM_CENTER_Y + 120);
  const b = spawnBoss(w, bossProfileById('TEJEDORA_PARACAS', 1));
  return { w, p, b };
}
const walk = (w: SimWorld, p: ReturnType<typeof createPlayer>, moveX: number, moveY = 0) =>
  stepPlayer(w, p, { seq: p.lastSeq + 1, moveX, moveY, aim: 0, held: 0, pressed: 0 } as never, w.stepMs, { moveSpeed: 240, movement: { mode: 'libre', speedFactor: 1 } });
const mgOf = (b: ReturnType<typeof setup>['b']) => b.state.activeMinigame as ActiveBossMinigame | null;
/** Fuerza el bloqueo `n` (1 a 3). */
function lock(s: ReturnType<typeof setup>, n: number) {
  for (let i = 0; i < n; i++) {
    s.b.state.phase = 'COMBAT';
    damageBoss(s.w, 400);
  }
}

describe('Tejedora: reglas (v0.27.1)', () => {
  it('Esferas: 2 oleadas de 3, entre 2 y 4 válidas y al menos una por oleada', () => {
    for (let i = 0; i < 150; i++) {
      const mg = buildSpheres(new SeededRng(`e${i}`), CODEX_ENTITIES, [], 'paracas');
      expect(mg.spheres).toHaveLength(6);
      expect(new Set(mg.spheres.map((s) => s.glyph.id)).size).toBe(6);
      const crit = CODEX_CRITERIA.find((c) => c.id === mg.criterionId)!;
      for (const s of mg.spheres) expect(s.valid).toBe(entityMatches(ENTITY_BY_ID[s.glyph.id], crit));
      for (const wave of [0, 1]) expect(mg.spheres.filter((s) => s.wave === wave && s.valid).length).toBeGreaterThanOrEqual(1);
      expect(mg.spheres.filter((s) => s.valid).length).toBeLessThanOrEqual(4);
    }
    const mg = buildSpheres(new SeededRng('e'), CODEX_ENTITIES, [], 'paracas');
    const i = mg.spheres.findIndex((s) => !s.valid);
    expect(breakSphere(mg, i).broken).toBe(false); // todavía no cae
    mg.spheres[i].state = 'cae';
    expect(breakSphere(mg, i)).toEqual({ broken: true, wrong: true, done: false });
  });

  it('Mareas: 3 olas de 4 carriles con uno solo seguro, sin repetir la pregunta seguida', () => {
    for (let i = 0; i < 150; i++) {
      const mg = buildLanes(new SeededRng(`m${i}`), CODEX_ENTITIES, [], 'paracas', false);
      expect(mg.waves).toHaveLength(3);
      mg.waves.forEach((w, k) => {
        expect(new Set(w.lanes.map((q) => q.id)).size).toBe(4);
        if (k > 0) expect(w.question).not.toBe(mg.waves[k - 1].question);
        const c = CODEX_CRITERIA.find((x) => w.question.endsWith(x.phrase));
        const ok = c
          ? w.lanes.map((q) => entityMatches(ENTITY_BY_ID[q.id], c) === true)
          : w.lanes.map((q) => q.order === (w.question.includes('ANTIGUA') ? Math.min : Math.max)(...w.lanes.map((x) => x.order)));
        expect(ok.flatMap((v, j) => (v ? [j] : []))).toEqual([w.safe]);
      });
    }
    expect(buildLanes(new SeededRng('x'), [ENTITY_BY_ID.caral], [], 'paracas', true).waves).toHaveLength(3);
  });
});

describe('Tejedora en la simulación (v0.27.1)', () => {
  it('un hilo frena al caminar, no al dash, y un golpe lo corta', () => {
    const { w, p, b } = setup();
    walk(w, p, 1);
    expect(p.body.vx).toBeCloseTo(240);
    b.webs = [{ x1: p.body.x - 80, y1: p.body.y, x2: p.body.x + 80, y2: p.body.y, warnMs: 0, lifeMs: 9000, hurts: false }];
    walk(w, p, 1);
    expect(p.body.vx).toBeCloseTo(240 * THREAD_SLOW);
    p.state.dashActiveMs = 100;
    walk(w, p, 1);
    expect(p.body.vx).toBeGreaterThan(400);
    resetBossSwing(w);
    bossSwordArc(w, p.body.x, p.body.y, 30, 10);
    expect(b.webs).toHaveLength(0);
  });

  it('75 %: el viento empuja; romper las válidas deja vulnerable, dejar caer una falla', () => {
    const s = setup();
    const { w, p, b } = s;
    lock(s, 1);
    const mg = mgOf(b);
    if (mg?.kind !== 'ESFERAS') throw new Error('esperaba Esferas');
    walk(w, p, 0);
    expect(p.body.vy).toBe(SPHERES_WIND);
    for (let t = 0; t < 11_000 && b.state.phase === 'SHIELDED_MINIGAME'; t += w.stepMs) {
      stepBoss(w, p, w.stepMs);
      for (const q of mg.spheres) {
        if (q.state !== 'cae' || !q.valid) continue;
        resetBossSwing(w);
        bossSwordArc(w, q.x, q.y, 10, 5);
      }
    }
    expect(b.state.phase).toBe('VULNERABLE');

    const s2 = setup();
    lock(s2, 1);
    for (let t = 0; t < 11_000; t += s2.w.stepMs) stepBoss(s2.w, s2.p, s2.w.stepMs);
    expect(s2.b.state.hp).toBe(s2.b.state.maxHp);
  });

  it('50 % y 25 %: cruzar las 3 olas por el carril seguro la deja vulnerable; por otro, falla', () => {
    for (const n of [2, 3]) {
      for (const good of [true, false]) {
        const s = setup();
        lock(s, n);
        const mg = mgOf(s.b);
        if (mg?.kind !== 'MAREAS') throw new Error('esperaba Mareas');
        expect(mg.fast).toBe(n === 3);
        for (let t = 0; t < 30_000 && s.b.state.phase === 'SHIELDED_MINIGAME'; t += s.w.stepMs) {
          const safe = mg.waves[mg.wave].safe;
          s.p.body.y = laneY(good ? safe : (safe + 1) % 4);
          stepBoss(s.w, s.p, s.w.stepMs);
        }
        expect(s.b.state.phase).toBe(good ? 'VULNERABLE' : 'COMBAT');
      }
    }
  });

  it('cruzar el carril seguro con dash no hace daño; caminando, un rasguño', () => {
    for (const dash of [true, false]) {
      const s = setup();
      lock(s, 2);
      const mg = mgOf(s.b);
      if (mg?.kind !== 'MAREAS') throw new Error('esperaba Mareas');
      s.w.events.length = 0;
      s.p.body.y = laneY(mg.waves[0].safe);
      for (let t = 0; t < 12_000 && mg.wave === 0; t += s.w.stepMs) {
        if (dash) s.p.state.dashActiveMs = 100;
        stepBoss(s.w, s.p, s.w.stepMs);
      }
      expect(mg.wave).toBe(1);
      expect(s.w.events.filter((e) => e.type === 'bossStrike')).toHaveLength(dash ? 0 : 1);
    }
  });

  it('usa sus patrones de cada fase y en la 4 cierra los bordes', () => {
    const s = setup();
    const seen = new Set<string>();
    for (const r of [1, 0.7, 0.45, 0.2]) {
      s.b.state.triggeredThresholds = s.b.state.thresholds.map((t) => t >= r);
      s.b.state.hp = Math.round(s.b.state.maxHp * r);
      for (let t = 0; t < 14_000; t += s.w.stepMs) {
        stepBoss(s.w, s.p, s.w.stepMs);
        seen.add(s.b.pattern);
        s.w.enemyBullets.length = 0;
      }
    }
    for (const p of ['NEEDLES', 'THREAD', 'WEB', 'LOOM', 'NEEDLE_SPIRAL']) expect(seen).toContain(p);
    expect(s.b.borderMs).toBe(0);
    s.w.events.length = 0;
    s.p.body.x = 195;
    stepBoss(s.w, s.p, s.w.stepMs);
    expect(s.w.events.some((e) => e.type === 'bossStrike')).toBe(true);
  });
});
