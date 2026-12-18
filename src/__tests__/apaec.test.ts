import { describe, expect, it } from 'vitest';
import { CODEX_CRITERIA, CODEX_ENTITIES, ENTITY_BY_ID, entityMatches } from '../data/codexEntities';
import { bossProfileById } from '../rules/dungeonGenerator';
import { buildOrbit } from '../rules/miniBossRules';
import type { ActiveBossMinigame } from '../rules/bossRules';
import { SeededRng } from '../rules/prng';
import { bossSwordArc, createPlayer, createWorld, damageBoss, resetBossSwing, spawnBoss, stepBoss, stepPlayer, stunBoss } from '../sim';
import { orbitPos, shellOrbsOn } from '../sim/boss/apaec';
import { TIDE_PUSH } from '../sim/boss/fields';
import { ROOM_CENTER_X, ROOM_CENTER_Y } from '../sim/room/layout';

/** v0.27.2: Ai Apaec, el Decapitador. */

function setup() {
  const w = createWorld({ seed: 'apaec' });
  w.playerBounds = { minX: 184, minY: 176, maxX: 1016, maxY: 624 };
  const p = createPlayer(w, 'local', ROOM_CENTER_X, ROOM_CENTER_Y + 120);
  const b = spawnBoss(w, bossProfileById('AI_APAEC', 1));
  return { w, p, b };
}
type S = ReturnType<typeof setup>;
const mgOf = (b: S['b']) => b.state.activeMinigame as ActiveBossMinigame | null;
function lock(s: S, n: number) {
  for (let i = 0; i < n; i++) {
    s.b.state.phase = 'COMBAT';
    damageBoss(s.w, 480);
  }
}
/** Golpe del jugador desde un lado del jefe. */
function strikeFrom(s: S, dx: number, dy: number): number {
  const before = s.b.state.hp;
  const at = { x: s.b.body.x + dx, y: s.b.body.y + dy };
  resetBossSwing(s.w);
  bossSwordArc(s.w, s.b.body.x + dx * 0.5, s.b.body.y + dy * 0.5, 30, 10, at);
  return before - s.b.state.hp;
}
const run = (s: S, ms: number, each?: () => void) => {
  for (let t = 0; t < ms; t += s.w.stepMs) {
    stepBoss(s.w, s.p, s.w.stepMs);
    each?.();
  }
};

describe('Órbita Escudo: reglas (v0.27.2)', () => {
  it('4 orbes distintos y exactamente uno cumple la pregunta', () => {
    for (let i = 0; i < 200; i++) {
      const mg = buildOrbit(new SeededRng(`o${i}`), CODEX_ENTITIES, [], 'mochica', i % 2 === 0);
      expect(new Set(mg.orbs.map((q) => q.id)).size).toBe(4);
      const c = CODEX_CRITERIA.find((x) => mg.prompt.includes(`cultura ${x.phrase}`));
      const ok = c
        ? mg.orbs.map((q) => entityMatches(ENTITY_BY_ID[q.id], c) === true)
        : mg.orbs.map((q) => q.order === (mg.prompt.includes('ANTIGUA') ? Math.min : Math.max)(...mg.orbs.map((x) => x.order)));
      expect(ok.flatMap((v, j) => (v ? [j] : []))).toEqual([mg.valid]);
    }
  });
});

describe('Ai Apaec en la simulación (v0.27.2)', () => {
  it('como cangrejo para los golpes de frente, no los de espalda ni estando aturdido; como guerrero no se cubre', () => {
    const s = setup();
    s.b.facing = Math.PI / 2; // mira hacia abajo
    expect(strikeFrom(s, 0, 70)).toBe(0);
    expect(strikeFrom(s, 0, -70)).toBe(10);
    expect(damageBoss(s.w, 10)).toBe(true); // en área
    s.b.stance = 'guerrero';
    expect(strikeFrom(s, 0, 70)).toBe(10);
    s.b.stance = 'cangrejo';
    stunBoss(s.w, 1000);
    expect(strikeFrom(s, 0, 70)).toBe(10);
  });

  it('gira más lento que un jugador que lo rodea', () => {
    const s = setup();
    let a = Math.PI / 2;
    let hits = 0;
    run(s, 3000, () => {
      a += (240 / 80) * (s.w.stepMs / 1000);
      s.p.body.x = s.b.body.x + Math.cos(a) * 80;
      s.p.body.y = s.b.body.y + Math.sin(a) * 80;
      if (s.b.stance === 'cangrejo' && strikeFrom(s, Math.cos(a) * 80, Math.sin(a) * 80) > 0) hits++;
      s.b.state.hp = s.b.state.maxHp;
    });
    expect(hits).toBeGreaterThan(20);
  });

  it('la ola golpea una sola vez y empuja; en pleno dash no empuja', () => {
    const s = setup();
    const { w, p, b } = s;
    b.tides = [{ x: p.body.x, y: p.body.y - 60, dx: 0, dy: 1, hit: [] }];
    w.events.length = 0;
    const hold = () => void (b.patternTimerMs = 9999);
    hold();
    let pushed = 0;
    run(s, 700, () => {
      hold();
      stepPlayer(w, p, { seq: p.lastSeq + 1, moveX: 0, moveY: 0, aim: 0, held: 0, pressed: 0 } as never, w.stepMs, { moveSpeed: 240, movement: { mode: 'libre', speedFactor: 1 } });
      pushed = Math.max(pushed, p.body.vy);
    });
    expect(pushed).toBe(TIDE_PUSH);
    expect(w.events.filter((e) => e.type === 'bossStrike')).toHaveLength(1);
    b.tides = [{ x: p.body.x, y: p.body.y, dx: 1, dy: 0, hit: ['local'] }];
    p.state.dashActiveMs = 100;
    p.state.dashDirX = 0;
    p.state.dashDirY = -1;
    stepPlayer(w, p, { seq: p.lastSeq + 1, moveX: 0, moveY: 0, aim: 0, held: 0, pressed: 0 } as never, w.stepMs, { moveSpeed: 240, movement: { mode: 'libre', speedFactor: 1 } });
    expect(Math.abs(p.body.vx)).toBeLessThan(1);
  });

  it('75 % Esferas, 50 % Órbita y 25 % Órbita inversa', () => {
    const s = setup();
    lock(s, 1);
    expect(mgOf(s.b)?.kind).toBe('ESFERAS');
    lock(s, 1);
    expect(mgOf(s.b)).toMatchObject({ kind: 'ORBITA', reverses: false });
    lock(s, 1);
    expect(mgOf(s.b)).toMatchObject({ kind: 'ORBITA', reverses: true });
  });

  it('golpear el orbe correcto la supera; otro orbe o el tiempo, falla y se cura', () => {
    for (const mode of ['bien', 'mal', 'tiempo']) {
      const s = setup();
      lock(s, 2);
      const mg = mgOf(s.b);
      if (mg?.kind !== 'ORBITA') throw new Error('esperaba Órbita');
      const hp = s.b.state.hp;
      run(s, 1000);
      if (mode === 'tiempo') run(s, 22_000);
      else {
        const o = orbitPos(s.b, mg, mode === 'bien' ? mg.valid : (mg.valid + 1) % 4);
        resetBossSwing(s.w);
        expect(bossSwordArc(s.w, o.x, o.y, 8, 5)).toBe(true);
      }
      expect(s.b.state.phase).toBe(mode === 'bien' ? 'VULNERABLE' : 'COMBAT');
      if (mode !== 'bien') expect(s.b.state.hp).toBeGreaterThan(hp);
    }
  });

  it('durante la Órbita los orbes no se meten en las paredes, ni al embestir', () => {
    const s = setup();
    s.b.body.y = 210;
    lock(s, 2);
    const mg = mgOf(s.b);
    if (mg?.kind !== 'ORBITA') throw new Error('esperaba Órbita');
    s.p.body.x = 200;
    s.p.body.y = 190;
    run(s, 1000);
    run(s, 12_000, () => {
      for (let i = 0; i < 4; i++) {
        const o = orbitPos(s.b, mg, i);
        expect(Math.min(o.x - 184, 1016 - o.x, o.y - 176, 624 - o.y)).toBeGreaterThan(0);
      }
    });
  });

  it('en el 25 % un golpe al cuerpo invierte el giro, con una pausa entre inversiones', () => {
    const s = setup();
    lock(s, 3);
    const mg = mgOf(s.b);
    if (mg?.kind !== 'ORBITA') throw new Error('esperaba Órbita');
    const spin = mg.spin;
    const body = () => {
      resetBossSwing(s.w);
      return bossSwordArc(s.w, s.b.body.x, s.b.body.y, 8, 5);
    };
    expect(body()).toBe(true);
    expect(mg.spin).toBe(-spin);
    body();
    expect(mg.spin).toBe(-spin);
    run(s, 800);
    body();
    expect(mg.spin).toBe(spin);
  });

  it('usa los ataques de cada fase, alterna posturas y en la 3 lleva orbes', () => {
    const s = setup();
    const seen: Record<string, Set<string>> = {};
    for (const r of [1, 0.7, 0.45, 0.2]) {
      const set = (seen[r] = new Set<string>());
      s.b.state.triggeredThresholds = s.b.state.thresholds.map((t) => t >= r);
      s.b.state.hp = Math.round(s.b.state.maxHp * r);
      run(s, 16_000, () => {
        set.add(s.b.pattern);
        set.add(s.b.stance);
        s.w.enemyBullets.length = 0;
      });
      for (const st of ['cangrejo', 'guerrero', 'TIDE', 'TUMI']) expect(set).toContain(st);
      expect(shellOrbsOn(s.b)).toBe(r === 0.45);
    }
    expect(seen[1]).not.toContain('CLAWS');
    for (const r of [0.7, 0.45, 0.2]) expect(seen[r]).toContain('CLAWS');
    expect(seen[0.45]).toContain('DASH');
  });
});
