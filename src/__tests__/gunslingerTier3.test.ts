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

/** v0.24.3: Tier III del pistolero (sobrecarga del Full shot, Fanning ×3 perforante, monedas en cadena). */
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

describe('Tier III del pistolero (v0.24.3)', () => {
  it('con las hojas de su sección cada habilidad llega a Tier III', () => {
    const r = rig(['fullshot', 'fanning', 'coinshot'], true);
    for (const id of ['fullshot', 'fanning', 'coinshot'] as const) expect(computeSkillStats(r.run, id).hasTier3).toBe(true);
  });

  function lineOfThree(r: Rig) {
    const es = [450, 560, 670].map((x) => spawnEnemy(r.w, x, 400, 'melee'));
    for (const e of es) e.hp = e.maxHp = 9999;
    return es;
  }

  /** Carga Q hasta el final (×2). */
  function loadFull(r: Rig, g: GunslingerSim): void {
    g.skillDown('fullshot');
    step(r, g, SKILL_BY_ID.fullshot.base.durationMs + 50);
    g.skillUp('fullshot');
  }

  it('Full shot sobrecarga: la carga completa deja 3 balas cargadas ×2; Q espera tras la última', () => {
    const r = rig(['fullshot'], true);
    const g = new GunslingerSim(r.ctx);
    loadFull(r, g);
    expect(g.fullLoaded).toBe(2);
    expect(g.fullCharges).toBe(GS.fullShot.tier3Charges);
    for (let i = 0; i < GS.fullShot.tier3Charges; i++) {
      g.primary(0);
      expect(g.bullets.at(-1)?.kind).toBe('full');
      expect(g.bullets.at(-1)?.fullLevel).toBe(2);
      if (i < GS.fullShot.tier3Charges - 1) expect(g.cooldowns.get('fullshot') ?? 0).toBe(0);
      step(r, g, 300);
    }
    expect(g.fullLoaded).toBe(0);
    expect(g.fullCharges).toBe(0);
    expect(g.gun.ammo).toBe(GS.magazine - GS.fullShot.tier3Charges);
    expect(g.cooldowns.get('fullshot') ?? 0).toBeGreaterThan(0);
  });

  it('sin Tier III (o con un toque) queda una sola bala cargada', () => {
    const r = rig(['fullshot'], false);
    const g = new GunslingerSim(r.ctx);
    loadFull(r, g);
    expect(g.fullCharges).toBe(1);
    const r2 = rig(['fullshot'], true);
    const g2 = new GunslingerSim(r2.ctx);
    g2.skillDown('fullshot');
    step(r2, g2, 50);
    g2.skillUp('fullshot');
    expect(g2.fullLoaded).toBe(1);
    expect(g2.fullCharges).toBe(1);
  });

  it('Full shot sobrecarga + Fanning: el abanico gasta las cargas y sus balas llevan marca', () => {
    const r = rig(['fullshot', 'fanning'], true);
    const g = new GunslingerSim(r.ctx);
    loadFull(r, g);
    g.skillDown('fanning');
    expect(g.fullLoaded).toBe(0);
    expect(g.fullCharges).toBe(0);
    expect(g.cooldowns.get('fullshot') ?? 0).toBeGreaterThan(0);
    step(r, g, 200);
    const fan = g.bullets.filter((b) => b.kind === 'fan');
    expect(fan.length).toBeGreaterThan(0);
    expect(fan.every((b) => b.markDamage === computeSkillStats(r.run, 'fullshot').damage)).toBe(true);
  });

  it('con una carga simple (un toque) el Fanning no gasta la bala ni deja marcas', () => {
    const r = rig(['fullshot', 'fanning'], true);
    const g = new GunslingerSim(r.ctx);
    g.skillDown('fullshot');
    step(r, g, 50);
    g.skillUp('fullshot');
    g.skillDown('fanning');
    expect(g.fullLoaded).toBe(1);
    step(r, g, 200);
    expect(g.bullets.some((b) => b.markDamage)).toBe(false);
  });

  it('Fanning Tier III: alcance ×3 (900 px) y balas perforantes', () => {
    const r = rig(['fanning'], true);
    const g = new GunslingerSim(r.ctx);
    g.skillDown('fanning');
    step(r, g, 200);
    const fan = g.bullets.filter((b) => b.kind === 'fan');
    expect(fan.length).toBeGreaterThan(0);
    for (const b of fan) {
      expect(b.range).toBe(Math.round(computeSkillStats(r.run, 'fanning').range * GS.fanning.tier3RangeMult));
      expect(b.pierceLeft).toBeGreaterThan(0);
      expect(b.markDamage).toBeUndefined();
    }
    const r2 = rig(['fanning'], false);
    const g2 = new GunslingerSim(r2.ctx);
    g2.skillDown('fanning');
    step(r2, g2, 200);
    for (const b of g2.bullets) {
      expect(b.range).toBe(computeSkillStats(r2.run, 'fanning').range);
      expect(b.pierceLeft).toBe(0);
    }
  });

  function fanBullet(r: Rig, g: GunslingerSim, pierce: number, markDamage?: number): void {
    g.bullets.push({ id: 901, x: 300, y: 400, dirX: 1, dirY: 0, speed: GS.bulletSpeed, traveled: 0, range: 900, damage: 20, kind: 'fan', fullLevel: 0, target: null, bounces: GS.fanning.maxBounces, pierceLeft: pierce, pierced: [], ...(markDamage ? { markDamage } : {}) });
  }

  it('la bala perforante atraviesa a los 3 enemigos (una vez cada uno); sin perforar se queda en el primero', () => {
    const r = rig([], false);
    const es = lineOfThree(r);
    const g = new GunslingerSim(r.ctx);
    fanBullet(r, g, GS.fanning.tier3Pierce);
    step(r, g, 600);
    for (const e of es) expect(e.hp).toBe(9999 - 20);

    const r2 = rig([], false);
    const es2 = lineOfThree(r2);
    const g2 = new GunslingerSim(r2.ctx);
    fanBullet(r2, g2, 0);
    step(r2, g2, 300);
    expect(es2.map((e) => e.hp)).toEqual([9999 - 20, 9999, 9999]);
  });

  it('la bala con marca deja en cada enemigo que toca una explosión a los 0,2 s', () => {
    const r = rig([], false);
    const es = lineOfThree(r);
    const g = new GunslingerSim(r.ctx);
    fanBullet(r, g, GS.fanning.tier3Pierce, 30);
    step(r, g, 150);
    expect(fxOf(r.w).filter((f) => f.k === 'ring')).toHaveLength(0);
    step(r, g, 700);
    expect(fxOf(r.w).filter((f) => f.k === 'ring')).toHaveLength(3);
    for (const e of es) expect(e.hp).toBeLessThanOrEqual(9999 - 20 - 30);
  });

  it('Coin shot cadena: un solo lanzamiento; las 2 mitades van primero a otras monedas', () => {
    const r = rig(['coinshot'], true);
    const g = new GunslingerSim(r.ctx);
    g.skillDown('coinshot');
    expect(g.coins).toHaveLength(1);
    g.coins = [];
    const coin = (id: number, x: number, y: number) => ({ id, startX: x, startY: y, dirX: 0, dirY: 0, dist: 0, ageMs: 0, lifeMs: 100000, x, y, groundX: x, groundY: y, stopped: true });
    g.coins.push(coin(900, 400, 400), coin(901, 520, 330), coin(902, 520, 470));
    const e = spawnEnemy(r.w, 650, 400, 'melee');
    e.hp = e.maxHp = 9999;
    g.primary(0);
    step(r, g, 100);
    const halves = g.bullets.filter((b) => b.kind === 'half');
    expect(halves.map((b) => b.target).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))).toEqual([{ coin: 901 }, { coin: 902 }]);
    step(r, g, 900);
    expect(g.coins).toHaveLength(0);
    // El multiplicador se acumula: las 4 mitades de la segunda tanda llevan al menos ×1,25
    const hop = Math.round(10 * GS.coin.chainMult);
    expect(9999 - e.hp).toBeGreaterThanOrEqual(4 * hop);
  });

  it('los textos de Tier III describen el nuevo comportamiento (Dead Eye sigue sin Tier III)', () => {
    expect(SKILL_BY_ID.fullshot.tier3Text).toMatch(/3 balas cargadas/);
    expect(SKILL_BY_ID.fanning.tier3Text).toMatch(/×3/);
    expect(SKILL_BY_ID.coinshot.tier3Text).toMatch(/otras monedas/);
    expect(SKILL_BY_ID.deadeye.tier3Text).toMatch(/Sin Tier III/);
  });
});
