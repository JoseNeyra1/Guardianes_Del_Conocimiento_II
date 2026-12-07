import { describe, expect, it } from 'vitest';
import {
  finalOrbsPillarsMinigame,
  finalPolarityMinigame,
  finalQuadrantsMinigame,
  finalStoneMinigame,
  finalTotemsMinigame
} from '../sim/boss/minigames';
import type { MinigameHost } from '../sim/boss/types';

function fakeHost() {
  const calls = { bullets: [] as number[][], marks: [] as number[][], spiral: 0 };
  const host = {
    bossBody: { x: 600, y: 200 },
    random: () => 0.5,
    fx: () => {},
    fireBullet: (x: number, y: number, a: number, speed: number) => calls.bullets.push([x, y, a, speed]),
    spawnImpactMarks: (px: number, py: number, count: number, delayMs?: number) =>
      calls.marks.push([px, py, count, delayMs ?? 950]),
    advanceSpiral: (step: number) => (calls.spiral += step)
  } as unknown as MinigameHost;
  return { host, calls };
}

describe('minijuegos del jefe como registro (v0.8.10)', () => {
  it('Piedra del Amaru: en SUPERVIVENCIA, 2 marcas + 10 balas cada 1.1 s; si no, espera 2 s', () => {
    const { host, calls } = fakeHost();
    const surviving = { kind: 'FINAL_STONE', stage: 'SURVIVE' } as never;
    expect(finalStoneMinigame.pressure!(surviving, host, 10, 20)).toBe(1100);
    expect(calls.marks).toEqual([[10, 20, 2, 800]]);
    expect(calls.bullets).toHaveLength(10);
    expect(calls.bullets.every((b) => b[3] === 190)).toBe(true);
    expect(calls.spiral).toBeCloseTo(0.4);

    const other = fakeHost();
    expect(finalStoneMinigame.pressure!({ kind: 'FINAL_STONE', stage: 'CARRY' } as never, other.host, 0, 0)).toBe(2000);
    expect(other.calls.bullets).toHaveLength(0);
  });

  it('Tótems y Polaridad: una marca sobre el jugador cada 2.6 s', () => {
    for (const def of [finalTotemsMinigame, finalPolarityMinigame]) {
      const { host, calls } = fakeHost();
      expect(def.pressure!({} as never, host, 5, 6)).toBe(2600);
      expect(calls.marks).toEqual([[5, 6, 1, 1100]]);
    }
  });

  it('Cuadrantes y Orbes-pilares: 6 balas lentas desde el jefe cada 2.2 s', () => {
    for (const def of [finalQuadrantsMinigame, finalOrbsPillarsMinigame]) {
      const { host, calls } = fakeHost();
      expect(def.pressure!({} as never, host, 0, 0)).toBe(2200);
      expect(calls.bullets).toHaveLength(6);
      expect(calls.bullets.every((b) => b[0] === 600 && b[1] === 200 && b[3] === 150)).toBe(true);
    }
  });

  it('todos los minijuegos del Amaru están marcados como finales', () => {
    for (const def of [finalStoneMinigame, finalTotemsMinigame, finalPolarityMinigame, finalQuadrantsMinigame, finalOrbsPillarsMinigame]) {
      expect(def.final).toBe(true);
    }
  });
});
