import { describe, expect, it } from 'vitest';
import {
  FixedStepClock,
  SIM_STEP_MS_CLIENT,
  advanceTime,
  allocId,
  boundsFromBox,
  circleRectContact,
  createWorld,
  moveBody,
  pointInRects,
  separateCircles,
  setRoomGeometry,
  type SimBody
} from '../sim';

const geo = (solids = [{ x: 200, y: 0, w: 40, h: 400 }]) => ({ bounds: boundsFromBox(0, 0, 400, 400), solids });
const body = (x: number, y: number, vx = 0, vy = 0, r = 10): SimBody => ({ x, y, r, vx, vy });

describe('física propia (v0.11.0)', () => {
  it('se mueve según su velocidad', () => {
    const b = body(50, 50, 100, 0);
    moveBody(b, 1000, geo([]));
    expect(b.x).toBeCloseTo(150);
    expect(b.y).toBeCloseTo(50);
  });

  it('choca con un sólido y no lo atraviesa, aunque vaya muy rápido', () => {
    const b = body(100, 100, 5000, 0);
    const res = moveBody(b, 100, geo());
    expect(res.hitSolid).toBe(true);
    expect(b.x).toBeLessThanOrEqual(200 - 10 + 1e-6);
    expect(b.vx).toBe(0);
  });

  it('se desliza por la pared: conserva la velocidad paralela', () => {
    const b = body(185, 100, 200, 150);
    moveBody(b, 200, geo());
    expect(b.vy).toBe(150);
    expect(b.y).toBeGreaterThan(100);
    expect(b.x).toBeLessThanOrEqual(190 + 1e-6);
  });

  it('queda dentro de los bordes de la sala contando su radio', () => {
    const b = body(390, 390, 300, 300);
    const res = moveBody(b, 500, geo([]));
    expect(res.hitBounds).toBe(true);
    expect(b.x).toBe(390);
    expect(b.y).toBe(390);
  });

  it('un centro dentro del sólido sale por el borde más cercano', () => {
    const c = circleRectContact({ x: 205, y: 200, r: 10 }, { x: 200, y: 0, w: 40, h: 400 });
    expect(c).toEqual({ nx: -1, ny: 0, depth: 15 });
  });

  it('separa dos círculos superpuestos; el inmóvil no se mueve', () => {
    const a = body(100, 100);
    const b = body(110, 100);
    expect(separateCircles(a, b)).toBe(true);
    expect(b.x - a.x).toBeCloseTo(20);
    const boss: SimBody = { ...body(100, 100), immovable: true };
    const e = body(105, 100);
    separateCircles(boss, e);
    expect(boss.x).toBe(100);
    expect(e.x).toBeCloseTo(120);
    // encima uno del otro
    const p = body(50, 50);
    const q = body(50, 50);
    separateCircles(p, q);
    expect(q.x - p.x).toBeCloseTo(20);
  });

  it('pointInRects', () => {
    expect(pointInRects(210, 10, geo().solids)).toBe(true);
    expect(pointInRects(10, 10, geo().solids)).toBe(false);
  });
});

describe('reloj de paso fijo', () => {
  it('cuenta pasos fijos sin importar los FPS y guarda el resto', () => {
    const c = new FixedStepClock(10);
    expect(c.advance(25)).toBe(2);
    expect(c.alpha).toBeCloseTo(0.5);
    expect(c.advance(5)).toBe(1);
    expect(c.alpha).toBeCloseTo(0);
  });
  it('tras un tirón no intenta ponerse al día de golpe', () => {
    const c = new FixedStepClock(10, 5);
    expect(c.advance(10_000)).toBe(5);
    expect(c.alpha).toBe(0);
  });
});

describe('mundo', () => {
  it('ids numéricos y reloj propio', () => {
    const w = createWorld({ seed: 'abc' });
    expect([allocId(w), allocId(w), allocId(w)]).toEqual([1, 2, 3]);
    for (let i = 0; i < 60; i++) advanceTime(w);
    expect(w.tick).toBe(60);
    expect(w.timeMs).toBeCloseTo(60 * SIM_STEP_MS_CLIENT);
  });

  it('determinista: misma semilla, mismo azar; los flujos no se mezclan', () => {
    const a = createWorld({ seed: 'semilla' });
    const b = createWorld({ seed: 'semilla' });
    const seqA = [a.rng.combat.next(), a.rng.combat.next(), a.rng.drops.next()];
    // b usa el botín antes: el combate no cambia
    const dropB = b.rng.drops.next();
    const seqB = [b.rng.combat.next(), b.rng.combat.next(), dropB];
    expect(seqB).toEqual(seqA);
    expect(createWorld({ seed: 'otra' }).rng.combat.next()).not.toBe(seqA[0]);
  });

  it('la geometría es de cada mundo (no global)', () => {
    const a = createWorld({ seed: 'x' });
    const b = createWorld({ seed: 'y' });
    setRoomGeometry(a, boundsFromBox(0, 0, 100, 100), [{ x: 1, y: 1, w: 2, h: 2 }]);
    expect(b.room.solids).toHaveLength(0);
    expect(a.room.bounds.maxX).toBe(100);
  });

  it('una simulación completa da el mismo resultado dos veces', () => {
    const run = () => {
      const w = createWorld({ seed: 'repetible', bounds: boundsFromBox(0, 0, 400, 400), solids: [{ x: 150, y: 150, w: 64, h: 64 }] });
      const bodies: SimBody[] = Array.from({ length: 8 }, () => ({
        x: 20 + w.rng.combat.next() * 360,
        y: 20 + w.rng.combat.next() * 360,
        r: 12,
        vx: (w.rng.combat.next() - 0.5) * 400,
        vy: (w.rng.combat.next() - 0.5) * 400
      }));
      for (let t = 0; t < 300; t++) {
        for (const b of bodies) moveBody(b, w.stepMs, w.room);
        for (let i = 0; i < bodies.length; i++)
          for (let j = i + 1; j < bodies.length; j++) separateCircles(bodies[i], bodies[j]);
        advanceTime(w);
      }
      return bodies.map((b) => [b.x, b.y]);
    };
    expect(run()).toEqual(run());
  });
});
