import { describe, expect, it } from 'vitest';
import { CODEX_ENTITIES } from '../data/codexEntities';
import { ROTATION_BOSS_IDS, bossProfileById, buildFloorBossProfile } from '../rules/dungeonGenerator';
import { buildLaser, buildOptics, hitRubble, traceOptics, type OpticsMinigameState } from '../rules/miniBossRules';
import type { ActiveBossMinigame } from '../rules/bossRules';
import { SeededRng } from '../rules/prng';
import { bossSwordArc, createPlayer, createWorld, damageBoss, fireEnemyBullet, resetBossSwing, spawnBoss, stepBoss, stepPlayer } from '../sim';
import { cellPos, hitWalls, inBeam, solidWalls } from '../sim/boss/inca';
import { ROOM_CENTER_X, ROOM_CENTER_Y } from '../sim/room/layout';

/** v0.27.3: el Inca de Obsidiana y la rotación sin los jefes viejos. */

function setup() {
  const w = createWorld({ seed: 'inca' });
  w.playerBounds = { minX: 184, minY: 176, maxX: 1016, maxY: 624 };
  const p = createPlayer(w, 'local', ROOM_CENTER_X, ROOM_CENTER_Y + 150);
  const b = spawnBoss(w, bossProfileById('INCA_OBSIDIANA', 1));
  return { w, p, b };
}
type S = ReturnType<typeof setup>;
const mgOf = (b: S['b']) => b.state.activeMinigame as ActiveBossMinigame | null;
function lock(s: S, n: number) {
  for (let i = 0; i < n; i++) {
    s.b.state.phase = 'COMBAT';
    damageBoss(s.w, 560);
  }
}
const run = (s: S, ms: number, each?: () => void) => {
  for (let t = 0; t < ms; t += s.w.stepMs) {
    stepBoss(s.w, s.p, s.w.stepMs);
    each?.();
  }
};
const walk = (s: S, moveX: number, moveY: number) =>
  stepPlayer(s.w, s.p, { seq: s.p.lastSeq + 1, moveX, moveY, aim: 0, held: 0, pressed: 0 } as never, s.w.stepMs, { moveSpeed: 240, movement: { mode: 'libre', speedFactor: 1 } });
/** Pone los espejos para que la luz llegue al prisma `target`. */
function aim(mg: OpticsMinigameState, target: number) {
  for (const a of [false, true]) {
    for (const c of [false, true]) {
      mg.mirrors[0].slash = a;
      mg.mirrors[1].slash = c;
      const r = mg.rubble.map((q) => q.hp);
      mg.rubble.forEach((q) => (q.hp = 0));
      const end = traceOptics(mg).end;
      mg.rubble.forEach((q, i) => (q.hp = r[i]));
      if (end.kind === 'prisma' && end.index === target) return;
    }
  }
  throw new Error('sin camino');
}

describe('rotación (v0.27.3)', () => {
  it('solo los 4 minijefes, sin repetir en los pisos I a III', () => {
    expect([...ROTATION_BOSS_IDS].sort()).toEqual(['AI_APAEC', 'DEGOLLADOR_CHAVIN', 'INCA_OBSIDIANA', 'TEJEDORA_PARACAS']);
    for (let i = 0; i < 40; i++) {
      const ids = [1, 2, 3].map((f) => buildFloorBossProfile(f, new SeededRng(`x${i}`), `run${i}`).archetypeId);
      expect(new Set(ids).size).toBe(3);
    }
    expect(bossProfileById('INCA_OBSIDIANA', 3).maxHp).toBe(Math.round(2160 * 1.1));
  });
});

describe('Óptica y Láser: reglas (v0.27.3)', () => {
  it('cada lado lleva a un prisma; la luz se para en los escombros; romper el de la trampa falla', () => {
    for (let i = 0; i < 100; i++) {
      const mg = buildOptics(new SeededRng(`op${i}`), CODEX_ENTITIES, [], 'inca');
      expect(traceOptics(mg).end.kind).not.toBe('prisma');
      expect(mg.prisms[0].glyph.id).not.toBe(mg.prisms[1].glyph.id);
      for (const t of [0, 1]) aim(mg, t);
      aim(mg, mg.valid);
      const end = traceOptics(mg).end;
      expect(end).toEqual({ kind: 'escombro', index: mg.valid });
    }
    const mg = buildOptics(new SeededRng('op'), CODEX_ENTITIES, [], 'inca');
    const trap = mg.rubble.findIndex((r) => r.prism !== mg.valid);
    expect(hitRubble(mg, trap)).toEqual({ broken: false, trap: false });
    hitRubble(mg, trap);
    expect(hitRubble(mg, trap)).toEqual({ broken: true, trap: true });
  });

  it('Láser: pilares de periodos distintos, en orden del más antiguo', () => {
    for (let i = 0; i < 100; i++) {
      const mg = buildLaser(new SeededRng(`l${i}`), CODEX_ENTITIES, [], 'inca', i % 2 === 0);
      const orders = mg.order.map((k) => mg.pillars[k].glyph.order);
      expect(new Set(orders).size).toBe(mg.pillars.length);
      expect([...orders].sort((a, b) => a - b)).toEqual(orders);
    }
  });
});

describe('Inca en la simulación (v0.27.3)', () => {
  it('75 % Óptica: romper el escombro correcto y girar los espejos lo deja vulnerable', () => {
    for (const good of [true, false]) {
      const s = setup();
      lock(s, 1);
      const mg = mgOf(s.b);
      if (mg?.kind !== 'OPTICA') throw new Error('esperaba Óptica');
      run(s, 600);
      const target = good ? mg.valid : 1 - mg.valid;
      const hit = (c: { col: number; row: number }) => {
        const p = cellPos(c);
        resetBossSwing(s.w);
        expect(bossSwordArc(s.w, p.x, p.y, 10, 5)).toBe(true);
      };
      // Los espejos se giran a golpes hasta apuntar al prisma
      const want = (() => {
        const copy = structuredClone(mg);
        aim(copy, target);
        return copy.mirrors.map((m) => m.slash);
      })();
      mg.mirrors.forEach((m, i) => {
        if (m.slash !== want[i]) hit(m);
      });
      for (let k = 0; k < 3; k++) hit(mg.rubble[target]);
      run(s, 100);
      expect(s.b.state.phase).toBe(good ? 'VULNERABLE' : 'COMBAT');
    }
  });

  it('50 % Láser: pilares en orden lo dejan vulnerable; fuera de orden se reinician; el tiempo falla', () => {
    for (const mode of ['bien', 'tiempo']) {
      const s = setup();
      lock(s, 2);
      const mg = mgOf(s.b);
      if (mg?.kind !== 'LASER') throw new Error('esperaba Láser');
      expect(mg.double).toBe(false);
      run(s, 800);
      const hit = (k: number) => {
        resetBossSwing(s.w);
        bossSwordArc(s.w, mg.pillars[k].x, mg.pillars[k].y, 10, 5);
      };
      if (mode === 'tiempo') {
        hit(mg.order[0]);
        hit(mg.order[2]);
        expect(mg.next).toBe(0);
        const hp = s.b.state.hp;
        run(s, 16_000);
        expect(s.b.state.phase).toBe('COMBAT');
        expect(s.b.state.hp).toBeGreaterThan(hp);
      } else {
        for (const k of mg.order) hit(k);
        expect(s.b.state.phase).toBe('VULNERABLE');
        expect(s.b.beams).toEqual([]);
      }
    }
    const s = setup();
    lock(s, 3);
    const mg = mgOf(s.b);
    expect(mg).toMatchObject({ kind: 'LASER', double: true });
    run(s, 1500);
    expect(s.b.beams).toHaveLength(2);
  });

  it('el haz quema al que está dentro y no al que hace dash', () => {
    for (const dash of [false, true]) {
      const s = setup();
      lock(s, 2);
      run(s, 1400);
      const a = s.b.beams[0];
      s.p.body.x = s.b.body.x + Math.cos(a) * 150;
      s.p.body.y = s.b.body.y + Math.sin(a) * 150;
      expect(inBeam(s.b, s.p.body.x, s.p.body.y)).toBe(true);
      s.w.events.length = 0;
      if (dash) s.p.state.dashActiveMs = 100;
      stepBoss(s.w, s.p, s.w.stepMs);
      expect(s.w.events.some((e) => e.type === 'bossStrike')).toBe(true);
    }
  });

  it('los muros chocan con el jugador, paran las balas del jefe y se rompen a golpes', () => {
    const s = setup();
    const { w, p, b } = s;
    b.walls = [{ x: p.body.x - 60, y: p.body.y - 60, w: 120, h: 26, hp: 4, warnMs: 0, lifeMs: 9000 }];
    b.patternTimerMs = 99_999;
    for (let i = 0; i < 30; i++) walk(s, 0, -1);
    expect(p.body.y).toBeGreaterThan(b.walls[0].y + 26);
    // Las balas las mueve la simulación de enemigos: aquí una ya metida en el muro
    fireEnemyBullet(w, p.body.x, b.walls[0].y + 13, Math.PI / 2, { speed: 300, damage: 5, look: 'boss', radius: 8 });
    run(s, 100, () => (b.patternTimerMs = 99_999));
    expect(w.enemyBullets.filter((q) => q.look === 'boss')).toHaveLength(0);
    for (let i = 0; i < 4; i++) hitWalls(b, p.body.x, b.walls[0]?.y ?? 0, 20);
    expect(solidWalls(b)).toHaveLength(0);
  });

  it('usa los ataques de cada fase; en la 4 derriba los muros y enciende el magma', () => {
    const s = setup();
    const seen: Record<string, Set<string>> = {};
    for (const r of [1, 0.7, 0.45, 0.2]) {
      const set = (seen[r] = new Set<string>());
      s.b.state.triggeredThresholds = s.b.state.thresholds.map((t) => t >= r);
      s.b.state.hp = Math.round(s.b.state.maxHp * r);
      run(s, 18_000, () => {
        set.add(s.b.pattern);
        if (s.b.walls.length) set.add('muros');
        if (s.b.beams.length) set.add('haz');
        s.w.enemyBullets.length = 0;
        s.b.hazards = [];
      });
    }
    for (const p of ['HEAVY_FAN', 'STONE_WALLS', 'ROCKFALL', 'muros']) expect(seen[1]).toContain(p);
    expect(seen[0.7]).toContain('FIRE_COLUMN');
    expect(seen[0.45]).toContain('haz');
    expect(seen[0.2]).toContain('DASH');
    expect(s.b.walls).toHaveLength(0);
    expect(s.b.borderMs).toBe(0);
    s.w.events.length = 0;
    s.p.body.x = 200;
    stepBoss(s.w, s.p, s.w.stepMs);
    expect(s.w.events.some((e) => e.type === 'bossStrike')).toBe(true);
  });
});
