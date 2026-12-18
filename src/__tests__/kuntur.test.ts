import { describe, expect, it } from 'vitest';
import { CODEX_ENTITIES } from '../data/codexEntities';
import type { ActiveBossMinigame } from '../rules/bossRules';
import { FINAL_THRESHOLDS, buildInti, buildMagmaTides, kunturForm } from '../rules/kunturRules';
import { FINAL_FLOOR, buildFloorBossProfile } from '../rules/dungeonGenerator';
import { SeededRng } from '../rules/prng';
import {
  BTN,
  bossSwordArc,
  createPlayer,
  createWorld,
  damageBoss,
  emptyCommand,
  resetBossSwing,
  spawnBoss,
  stepBoss,
  stepPlayer,
  stunBoss,
  type PlayerCommand
} from '../sim';
import { addBossPush } from '../sim/boss/fields';
import { NODE_CD_MS, bossName, intiRing, nodeDashTarget } from '../sim/boss/kuntur';
import { LANE_H } from '../sim/boss/tejedora';
import { ROOM_CENTER_X, ROOM_CENTER_Y } from '../sim/room/layout';

/** v0.27.5: el Kuntur Solar, Forma 2 del jefe final. */

function setup(seed = 'kuntur') {
  const w = createWorld({ seed });
  w.playerBounds = { minX: 184, minY: 176, maxX: 1016, maxY: 624 };
  const p = createPlayer(w, 'local', ROOM_CENTER_X, ROOM_CENTER_Y + 160);
  const b = spawnBoss(w, buildFloorBossProfile(FINAL_FLOOR, new SeededRng('perfil')));
  return { w, p, b };
}
type S = ReturnType<typeof setup>;
const mgOf = (b: S['b']) => b.state.activeMinigame as ActiveBossMinigame | null;
const run = (s: S, ms: number, each?: () => void) => {
  for (let t = 0; t < ms; t += s.w.stepMs) {
    stepBoss(s.w, s.p, s.w.stepMs);
    each?.();
  }
};
/** Baja la vida hasta el umbral n (sin resolver los minijuegos anteriores). */
function lock(s: S, n: number) {
  for (let i = 0; i < n; i++) {
    s.b.state.phase = 'COMBAT';
    s.b.state.activeMinigame = null;
    s.b.hidden = false;
    run(s, 20);
    damageBoss(s.w, 99_999);
  }
}
/** Ya en la Forma 2 (tras superar el Reensamblaje). */
function kuntur(seed?: string) {
  const s = setup(seed);
  lock(s, 3);
  s.b.state.phase = 'VULNERABLE';
  s.b.state.vulnerableRemainingMs = 10;
  s.b.state.activeMinigame = null;
  run(s, 100);
  return s;
}
function hitAt(s: S, x: number, y: number) {
  resetBossSwing(s.w);
  return bossSwordArc(s.w, x, y, 12, 10);
}
const burnsOf = (s: S) => s.w.events.filter((e) => e.type === 'hazardTouched');

describe('Kuntur Solar: transformación y vida (v0.27.5)', () => {
  it('5 umbrales: 4800, 3600, 2400, 1200 y 600', () => {
    const { b } = setup();
    expect(FINAL_THRESHOLDS.map((t) => Math.round(6000 * t))).toEqual([4800, 3600, 2400, 1200, 600]);
    expect(b.state.thresholds).toEqual(FINAL_THRESHOLDS);
  });

  it('superar el Reensamblaje parte al Amaru: se alza el Kuntur sobre la caldera', () => {
    const s = setup();
    lock(s, 3);
    expect(mgOf(s.b)?.kind).toBe('REENSAMBLAJE');
    expect(kunturForm(s.b.state)).toBe(false);
    run(s, 100);
    expect(s.b.form).toBe(1);
    s.b.state.phase = 'VULNERABLE';
    s.b.state.vulnerableRemainingMs = 3000;
    s.b.state.activeMinigame = null;
    run(s, 50);
    expect(s.b.form).toBe(2);
    expect(bossName(s.b)).toBe('Kuntur Solar');
    expect(s.b.snake).toHaveLength(0);
    expect(s.b.magma.length).toBeGreaterThan(0);
    expect(s.b.nodes).toHaveLength(8);
    // Sigue vulnerable: el Kuntur se lleva el x2,25 y no se aturde
    const hp = s.b.state.hp;
    hitAt(s, s.b.body.x, s.b.body.y);
    expect(hp - s.b.state.hp).toBe(Math.round(10 * 2.25));
    s.b.state.phase = 'COMBAT';
    expect(stunBoss(s.w, 1000)).toBe(false);
  });

  it('si falla el Reensamblaje, el Amaru se rearma; al volver a 2400 se transforma sin otro bloqueo', () => {
    const s = setup();
    lock(s, 3);
    run(s, 23_000);
    expect(s.b.form).toBe(1);
    expect(s.b.state.hp).toBe(3600);
    s.b.state.phase = 'COMBAT';
    damageBoss(s.w, 99_999);
    // El umbral de 2400 ya se usó: el siguiente es el de 1200
    expect(s.b.state.phase).toBe('SHIELDED_MINIGAME');
    expect(mgOf(s.b)?.kind).toBe('MAREAS_MAGMA');
    expect(s.b.form).toBe(1);
    s.b.state.phase = 'COMBAT';
    s.b.state.activeMinigame = null;
    s.b.state.hp = 2400;
    s.b.state.triggeredThresholds = [true, true, true, false, false];
    run(s, 50);
    expect(s.b.form).toBe(2);
  });

  it('fallar en la Forma 2 cura un 30 % de sus 2400 (720), sin pasar el techo', () => {
    const s = kuntur();
    lock(s, 1);
    expect(s.b.state.hp).toBe(1200);
    run(s, 16_000);
    expect(s.b.state.phase).toBe('COMBAT');
    expect(s.b.state.hp).toBe(1920);
    s.b.state.hp = 700;
    lock(s, 1);
    expect(s.b.state.hp).toBe(600);
    run(s, 17_000);
    expect(s.b.state.hp).toBe(1200);
  });
});

describe('Kuntur: caldera de magma y Nodos Térmicos (v0.27.5)', () => {
  it('el magma quema (y deja quemadura); un nodo o el dash protegen', () => {
    const s = kuntur();
    const m = s.b.magma[2];
    s.p.body.x = m.x;
    s.p.body.y = m.y;
    s.w.events.length = 0;
    run(s, 40);
    expect(burnsOf(s).length).toBeGreaterThan(0);
    // Sale del magma: la quemadura sigue un rato
    s.p.body.x = s.b.nodes[0].x;
    s.p.body.y = s.b.nodes[0].y;
    s.w.events.length = 0;
    run(s, 1200);
    const late = burnsOf(s);
    expect(late.length).toBeGreaterThan(0);
    expect(late.every((e) => e.type === 'hazardTouched' && e.damage === 2)).toBe(true);
    run(s, 600);
    s.w.events.length = 0;
    run(s, 1000);
    expect(burnsOf(s)).toHaveLength(0);
    // En pleno dash no quema
    s.p.body.x = m.x;
    s.p.body.y = m.y;
    s.p.state.dashActiveMs = 500;
    s.w.events.length = 0;
    run(s, 40);
    expect(burnsOf(s)).toHaveLength(0);
  });

  it('el dash sobre un nodo salta al nodo más cercano hacia donde apuntas, y ese nodo se enfría', () => {
    const s = kuntur();
    const [a] = s.b.nodes;
    expect(nodeDashTarget(s.b, a.x, a.y, 12, 0, 1)).toEqual({ from: 0, to: 1 });
    const right = nodeDashTarget(s.b, a.x, a.y, 12, 1, 0)!;
    expect(s.b.nodes[right.to].x).toBeGreaterThan(800);
    expect(s.b.nodes[right.to].y).toBe(a.y);
    // Fuera de un nodo, dash normal
    expect(nodeDashTarget(s.b, 600, 400, 12, 1, 0)).toBeNull();
    s.p.body.x = a.x;
    s.p.body.y = a.y;
    const c: PlayerCommand = { ...emptyCommand(9), moveY: 1, pressed: BTN.dash };
    stepPlayer(s.w, s.p, c, s.w.stepMs, { moveSpeed: 200, movement: { mode: 'libre', speedFactor: 1 } });
    // Salta al nodo (y camina un paso desde ahí)
    expect(Math.hypot(s.p.body.x - s.b.nodes[1].x, s.p.body.y - s.b.nodes[1].y)).toBeLessThan(8);
    expect(s.b.nodes[0].cdMs).toBe(NODE_CD_MS);
    // Desde el nodo 1 no puede volver al 0 mientras se enfría
    expect(nodeDashTarget(s.b, s.b.nodes[1].x, s.b.nodes[1].y, 12, 0, -1)?.to).not.toBe(0);
    run(s, NODE_CD_MS + 50);
    expect(s.b.nodes[0].cdMs).toBe(0);
  });

  it('los Vientos Ígneos empujan hacia el magma, salvo sobre un nodo', () => {
    const s = kuntur();
    s.b.gust = { dx: 1, dy: 0, warnMs: 0, ms: 1000 };
    const v = { vx: 0, vy: 0 };
    addBossPush(s.w, 600, 400, 12, v);
    expect(v.vx).toBeGreaterThan(100);
    const n = s.b.nodes[0];
    const still = { vx: 0, vy: 0 };
    addBossPush(s.w, n.x, n.y, 12, still);
    expect(still.vx).toBe(0);
  });
});

describe('Kuntur: minijuegos (v0.27.5)', () => {
  it('reglas: 3 olas con un carril seguro; 4 orbes de periodos distintos en orden', () => {
    for (let i = 0; i < 60; i++) {
      const m = buildMagmaTides(new SeededRng(`m${i}`), CODEX_ENTITIES, [], 'inca');
      expect(m.waves).toHaveLength(3);
      for (const w of m.waves) expect(w.lanes).toHaveLength(4);
      const t = buildInti(new SeededRng(`i${i}`), CODEX_ENTITIES, [], null);
      expect(new Set(t.pillars.map((o) => o.glyph.order)).size).toBe(4);
      const orders = t.order.map((k) => t.pillars[k].glyph.order);
      expect(orders).toEqual([...orders].sort((a, b) => (t.desc ? b - a : a - b)));
    }
  });

  it('Mareas de Magma: en el carril seguro de cada ola queda vulnerable; en otro, falla', () => {
    for (const good of [true, false]) {
      const s = kuntur(`mar${good}`);
      lock(s, 1);
      const mg = mgOf(s.b);
      if (mg?.kind !== 'MAREAS_MAGMA') throw new Error('esperaba Mareas de Magma');
      run(s, 15_500, () => {
        if (mg !== s.b.state.activeMinigame) return;
        const w = mg.waves[mg.wave];
        const lane = good ? w.safe : (w.safe + 1) % 4;
        s.p.body.x = 700;
        s.p.body.y = 176 + LANE_H * (lane + 0.5);
      });
      expect(s.b.state.phase).not.toBe('SHIELDED_MINIGAME');
      if (good) expect(s.b.state.hp).toBe(1200);
      else expect(s.b.state.hp).toBe(1920);
    }
  });

  it('Mareas de Magma: el vendaval empuja de lado; sobre un nodo no', () => {
    const s = kuntur();
    lock(s, 1);
    const v = { vx: 0, vy: 0 };
    addBossPush(s.w, 600, 400, 12, v);
    expect(Math.abs(v.vy)).toBeGreaterThan(100);
    const n = s.b.nodes[3];
    const still = { vx: 0, vy: 0 };
    addBossPush(s.w, n.x, n.y, 12, still);
    expect(still.vy).toBe(0);
  });

  it('Renacimiento de Inti: fuera del anillo dorado quema; apagar los orbes en orden lo deja vulnerable', () => {
    const s = kuntur();
    lock(s, 2);
    const mg = mgOf(s.b);
    if (mg?.kind !== 'RENACIMIENTO_INTI') throw new Error('esperaba Inti');
    run(s, 100);
    const ring = intiRing(mg);
    s.p.body.x = ring.x;
    s.p.body.y = ring.y;
    s.w.events.length = 0;
    run(s, 20, () => {
      const r = intiRing(mg);
      s.p.body.x = r.x;
      s.p.body.y = r.y;
    });
    expect(burnsOf(s)).toHaveLength(0);
    s.p.body.x = ROOM_CENTER_X;
    s.p.body.y = ROOM_CENTER_Y + 30;
    run(s, 20);
    expect(burnsOf(s).length).toBeGreaterThan(0);
    // Fuera de orden: se encienden de nuevo
    const first = mg.pillars[mg.order[0]];
    hitAt(s, first.x, first.y);
    expect(mg.next).toBe(1);
    const third = mg.pillars[mg.order[2]];
    hitAt(s, third.x, third.y);
    expect(mg.next).toBe(0);
    for (const k of mg.order) hitAt(s, mg.pillars[k].x, mg.pillars[k].y);
    expect(s.b.state.phase).toBe('VULNERABLE');
  });
});

describe('Kuntur: combate por tramos (v0.27.5)', () => {
  it('tramo 4 vientos y embestidas; tramo 5 tornados; Ocaso con espiral, pausas y bolas de fuego; y cae', () => {
    const s = kuntur();
    const seen: Set<string>[] = [new Set(), new Set(), new Set()];
    let gust = false;
    let tornado = false;
    let fireballs = 0;
    for (let t = 0; t < 3; t++) {
      s.b.state.triggeredThresholds = [true, true, true, t >= 1, t >= 2];
      s.b.state.hp = [2300, 1100, 500][t];
      s.b.state.phase = 'COMBAT';
      s.b.state.activeMinigame = null;
      run(s, 14_000, () => {
        seen[t].add(s.b.pattern);
        if (s.b.gust) gust = true;
        if (s.b.tornados.length) tornado = true;
        if (t === 2) fireballs = Math.max(fireballs, s.b.hazards.length);
        s.w.enemyBullets.length = 0;
        s.w.events.length = 0;
      });
    }
    expect(seen[0]).toContain('GUST');
    expect(seen[0]).toContain('SWOOP');
    expect(seen[1]).toContain('TORNADO');
    expect(seen[2]).toContain('FEATHERS');
    expect(seen[2]).toContain('COOLDOWN');
    expect(gust && tornado).toBe(true);
    expect(fireballs).toBeGreaterThan(0);
    damageBoss(s.w, 99_999);
    expect(s.b.defeated).toBe(true);
  });
});
