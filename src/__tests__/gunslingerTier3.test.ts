import { describe, expect, it } from 'vitest';
import { BALANCE } from '../data/balanceConfig';
import { pagesOfSection } from '../data/codexPages';
import { SKILL_BY_ID, type SkillId } from '../data/skillCatalog';
import { maxManaOf } from '../rules/mana';
import { createRunState, type RunState } from '../rules/runState';
import { computeSkillStats } from '../rules/skills';
import {
  GunslingerSim,
  advanceTime,
  boundsFromBox,
  createPlayer,
  createWorld,
  emptyCommand,
  setPlayerBounds,
  spawnEnemy,
  stepPlayer,
  type ClassCtx,
  type ClassFx,
  type SimPlayer,
  type SimWorld
} from '../sim';

/** v0.20.0: Tier III del pistolero (Full shot perforante, rebote cazador del Fanning, doble moneda). */
const ROOM = boundsFromBox(184, 176, 832, 448);
const GS = BALANCE.gunslinger;

interface Rig {
  w: SimWorld;
  p: SimPlayer;
  run: RunState;
  ctx: ClassCtx;
  aim: { a: number };
}

function rig(skills: SkillId[], tier3: boolean): Rig {
  const w = createWorld({ seed: 'tier3', bounds: ROOM, solids: [] });
  setPlayerBounds(w, ROOM);
  const p = createPlayer(w, 'local', 300, 400);
  const run = createRunState('pistolero');
  run.skillsUnlocked = skills;
  if (tier3) run.pagesOwned = skills.flatMap((id) => pagesOfSection(SKILL_BY_ID[id].affinity).map((pg) => pg.id));
  run.mana = maxManaOf(run);
  const aim = { a: 0 };
  const ctx: ClassCtx = { world: w, player: p, run: () => run, aim: () => aim.a, swordDamage: () => 10, boss: () => null, puzzleHit: () => false };
  return { w, p, run, ctx, aim };
}

const fxOf = (w: SimWorld): ClassFx[] => w.events.flatMap((e) => (e.type === 'classFx' ? [e.fx] : []));

function step(r: Rig, g: GunslingerSim, ms: number): void {
  const n = Math.round(ms / r.w.stepMs);
  for (let i = 0; i < n; i++) {
    g.step(r.w.stepMs);
    stepPlayer(r.w, r.p, emptyCommand(i + 1), r.w.stepMs, { moveSpeed: 200, movement: g.movement() });
    advanceTime(r.w);
  }
}

describe('Tier III del pistolero (v0.20.0)', () => {
  it('con las hojas de su sección cada habilidad llega a Tier III', () => {
    const r = rig(['fullshot', 'fanning', 'coinshot'], true);
    for (const id of ['fullshot', 'fanning', 'coinshot'] as const) expect(computeSkillStats(r.run, id).hasTier3).toBe(true);
  });

  function lineOfThree(r: Rig) {
    const es = [450, 560, 670].map((x) => spawnEnemy(r.w, x, 400, 'melee'));
    for (const e of es) e.hp = e.maxHp = 9999;
    return es;
  }

  function fullShot(r: Rig): GunslingerSim {
    const g = new GunslingerSim(r.ctx);
    g.skillDown('fullshot');
    // Carga 1 (una explosión por punto)
    step(r, g, SKILL_BY_ID.fullshot.base.durationMs * GS.fullShot.charge1Fraction + r.w.stepMs * 2);
    g.skillUp('fullshot');
    // v0.24.1: la carga queda en la bala; el próximo disparo sale como Full shot
    g.primary(0);
    step(r, g, 900);
    return g;
  }

  it('Full shot perforante: atraviesa 2 enemigos y explota en los 3', () => {
    const r = rig(['fullshot'], true);
    const es = lineOfThree(r);
    fullShot(r);
    for (const e of es) expect(e.hp).toBeLessThan(9999);
    expect(fxOf(r.w).filter((f) => f.k === 'ring')).toHaveLength(GS.fullShot.tier3Pierce + 1);
  });

  it('sin Tier III el Full shot explota en el primero y se acaba', () => {
    const r = rig(['fullshot'], false);
    const es = lineOfThree(r);
    fullShot(r);
    expect(es[0].hp).toBeLessThan(9999);
    expect(es[1].hp).toBe(9999);
    expect(es[2].hp).toBe(9999);
  });

  function bouncingBullet(r: Rig, seek: boolean): GunslingerSim {
    const g = new GunslingerSim(r.ctx);
    // Roca a la derecha: la bala vuelve hacia la izquierda; el enemigo está atrás y un poco abajo
    r.w.room.solids = [{ x: 380, y: 300, w: 40, h: 200 }];
    g.bullets.push({ id: 901, x: 300, y: 400, dirX: 1, dirY: 0, speed: GS.bulletSpeed, traveled: 0, range: 500, damage: 20, kind: 'fan', fullLevel: 0, target: null, bounces: 2, pierceLeft: 0, pierced: [], seek });
    return g;
  }

  it('Fanning rebote cazador: al rebotar va hacia el enemigo que tiene delante', () => {
    const r = rig(['fanning'], true);
    const e = spawnEnemy(r.w, 200, 445, 'melee');
    e.hp = e.maxHp = 9999;
    step(r, bouncingBullet(r, true), 500);
    expect(e.hp).toBeLessThan(9999);

    const r2 = rig(['fanning'], false);
    const e2 = spawnEnemy(r2.w, 200, 445, 'melee');
    e2.hp = e2.maxHp = 9999;
    step(r2, bouncingBullet(r2, false), 500);
    expect(e2.hp).toBe(9999);
  });

  it('Fanning Tier III: las balas salen con un rebote más y buscando', () => {
    const r = rig(['fanning'], true);
    const g = new GunslingerSim(r.ctx);
    g.skillDown('fanning');
    step(r, g, 50);
    const fan = g.bullets.filter((b) => b.kind === 'fan');
    expect(fan.length).toBeGreaterThan(0);
    for (const b of fan) {
      expect(b.bounces).toBe(GS.fanning.maxBounces + GS.fanning.tier3ExtraBounces);
      expect(b.seek).toBe(true);
    }
  });

  it('Coin shot doble moneda: 2 monedas en V con un solo lanzamiento', () => {
    const r = rig(['coinshot'], true);
    const g = new GunslingerSim(r.ctx);
    g.skillDown('coinshot');
    expect(g.coins).toHaveLength(2);
    expect(g.coinCooldowns.filter((c) => c > 0)).toHaveLength(1);
    const [a, b] = g.coins;
    expect(Math.atan2(a.dirY, a.dirX)).toBeCloseTo(-(GS.coin.tier3SpreadDeg * Math.PI) / 360);
    expect(Math.atan2(b.dirY, b.dirX)).toBeCloseTo((GS.coin.tier3SpreadDeg * Math.PI) / 360);

    const r2 = rig(['coinshot'], false);
    const g2 = new GunslingerSim(r2.ctx);
    g2.skillDown('coinshot');
    expect(g2.coins).toHaveLength(1);
  });

  it('los textos de Tier III describen el nuevo comportamiento (Dead Eye sigue sin Tier III)', () => {
    expect(SKILL_BY_ID.fullshot.tier3Text).toMatch(/atraviesa/);
    expect(SKILL_BY_ID.fanning.tier3Text).toMatch(/rebota/);
    expect(SKILL_BY_ID.coinshot.tier3Text).toMatch(/2 monedas/);
    expect(SKILL_BY_ID.deadeye.tier3Text).toMatch(/Sin Tier III/);
  });
});
