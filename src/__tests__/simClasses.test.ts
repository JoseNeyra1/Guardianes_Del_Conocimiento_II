import { describe, expect, it } from 'vitest';
import { BALANCE } from '../data/balanceConfig';
import { SKILL_BY_ID, type SkillId } from '../data/skillCatalog';
import { maxManaOf } from '../rules/mana';
import { STATUS_TAG } from '../rules/status';
import { createRunState, type RunState } from '../rules/runState';
import {
  GunslingerSim,
  KnightSim,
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

/** v0.11.3: las habilidades del caballero y del pistolero corren en Node, sin Phaser. */
const ROOM = boundsFromBox(184, 176, 832, 448);
const GS = BALANCE.gunslinger;

interface Rig {
  w: SimWorld;
  p: SimPlayer;
  run: RunState;
  ctx: ClassCtx;
  aim: { a: number };
}

function rig(classId: 'caballero' | 'pistolero', skills: SkillId[] = [], seed = 'clases'): Rig {
  const w = createWorld({ seed, bounds: ROOM, solids: [] });
  setPlayerBounds(w, ROOM);
  const p = createPlayer(w, 'local', 300, 400);
  const run = createRunState(classId);
  run.skillsUnlocked = skills;
  run.mana = maxManaOf(run);
  const aim = { a: 0 };
  const ctx: ClassCtx = {
    world: w,
    player: p,
    run: () => run,
    aim: () => aim.a,
    swordDamage: () => 10,
    boss: () => null,
    puzzleHit: () => false
  };
  return { w, p, run, ctx, aim };
}

function fxOf(w: SimWorld): ClassFx[] {
  return w.events.flatMap((e) => (e.type === 'classFx' ? [e.fx] : []));
}

/** Avanza `ms` en pasos fijos: la clase, el jugador (con el movimiento que pide la clase) y el reloj. */
function run(r: Rig, sim: KnightSim | GunslingerSim, ms: number): void {
  const steps = Math.round(ms / r.w.stepMs);
  for (let i = 0; i < steps; i++) {
    sim.step(r.w.stepMs);
    const movement = sim instanceof KnightSim ? sim.movement(1) : sim.movement();
    stepPlayer(r.w, r.p, emptyCommand(i + 1), r.w.stepMs, { moveSpeed: 200, movement });
    advanceTime(r.w);
  }
}

describe('caballero en la simulación', () => {
  it('una habilidad bloqueada solo avisa', () => {
    const r = rig('caballero');
    const k = new KnightSim(r.ctx);
    k.tryCast('embiste');
    expect(k.embisteMs).toBe(0);
    expect(fxOf(r.w).some((f) => f.k === 'toast')).toBe(true);
  });

  it('Embiste: empuja al jugador, golpea al enemigo del camino y entra en enfriamiento', () => {
    const r = rig('caballero', ['embiste']);
    const e = spawnEnemy(r.w, 420, 400, 'melee');
    const hp = e.hp;
    const k = new KnightSim(r.ctx);
    k.tryCast('embiste');
    expect(k.movement(1).mode).toBe('forzado');
    expect(fxOf(r.w).some((f) => f.k === 'skillCast' && f.id === 'embiste')).toBe(true);
    run(r, k, 600);
    expect(r.p.body.x).toBeGreaterThan(400);
    expect(e.hp).toBeLessThan(hp);
    expect(k.movement(1)).toEqual({ mode: 'libre', speedFactor: 1 });
    expect(k.cooldownRemaining('embiste')).toBeGreaterThan(0);
  });

  it('Sierra: sale, gira dañando y vuelve a la mano', () => {
    const r = rig('caballero', ['sierra']);
    const e = spawnEnemy(r.w, 460, 400, 'melee');
    e.hp = e.maxHp = 9999;
    const k = new KnightSim(r.ctx);
    k.tryCast('sierra');
    expect(k.isSwordAway()).toBe(true);
    run(r, k, 400);
    expect(k.saw?.state).toBe('SPIN');
    expect(e.hp).toBeLessThan(9999);
    run(r, k, 8000);
    expect(k.saw).toBeNull();
    expect(k.isSwordAway()).toBe(false);
  });

  it('Tajo: cargar bloquea el paso; al soltar sale una onda que daña y aturde', () => {
    const r = rig('caballero', ['tajo']);
    const e = spawnEnemy(r.w, 480, 400, 'melee');
    e.hp = e.maxHp = 9999;
    const k = new KnightSim(r.ctx);
    k.tryCast('tajo');
    expect(k.tajoCharging).toBe(true);
    expect(k.movement(1).mode).toBe('bloqueado');
    run(r, k, 900);
    const mana = r.run.mana;
    k.releaseTajo();
    expect(r.run.mana).toBeLessThan(mana);
    expect(k.waves).toHaveLength(1);
    run(r, k, 400);
    expect(e.hp).toBeLessThan(9999);
  });

  it('Juicio: necesita el maná lleno, da inmunidad y termina con la detonación', () => {
    const r = rig('caballero', ['juicio']);
    const e = spawnEnemy(r.w, 330, 400, 'melee');
    e.hp = e.maxHp = 9999;
    const k = new KnightSim(r.ctx);
    r.run.mana = 1;
    k.tryCast('juicio');
    expect(k.juicioMs).toBe(0);
    r.run.mana = maxManaOf(r.run);
    k.tryCast('juicio');
    expect(r.run.mana).toBe(0);
    expect(k.isInvulnerable()).toBe(true);
    run(r, k, SKILL_BY_ID.juicio.base.durationMs + 200);
    expect(k.isInvulnerable()).toBe(false);
    expect(fxOf(r.w).some((f) => f.k === 'ring')).toBe(true);
    expect(e.hp).toBeLessThan(9999);
  });

  it('limpiar la sala corta todo', () => {
    const r = rig('caballero', ['sierra', 'tajo']);
    const k = new KnightSim(r.ctx);
    k.tryCast('sierra');
    k.spawnWave(300, 400, 0, { damage: 1, range: 400, speed: 500, pierce: true, destroyBullets: false, stunMs: 0 });
    k.clear();
    expect(k.saw).toBeNull();
    expect(k.waves).toHaveLength(0);
  });
});

describe('pistolero en la simulación', () => {
  it('el revólver dispara una bala que hiere y da maná', () => {
    const r = rig('pistolero');
    const e = spawnEnemy(r.w, 500, 400, 'melee');
    e.hp = e.maxHp = 9999;
    r.run.mana = 0;
    const g = new GunslingerSim(r.ctx);
    g.primary(0);
    expect(g.gun.ammo).toBe(GS.magazine - 1);
    expect(g.bullets).toHaveLength(1);
    run(r, g, 500);
    expect(g.bullets).toHaveLength(0);
    expect(e.hp).toBe(9999 - 10);
    expect(r.run.mana).toBeGreaterThan(0);
  });

  it('las balas se detienen en las rocas', () => {
    const r = rig('pistolero');
    r.w.room.solids = [{ x: 380, y: 360, w: 30, h: 80 }];
    const e = spawnEnemy(r.w, 500, 400, 'melee');
    const hp = e.hp;
    const g = new GunslingerSim(r.ctx);
    g.primary(0);
    run(r, g, 500);
    expect(g.bullets).toHaveLength(0);
    expect(e.hp).toBe(hp);
  });

  it('qorilazo: empuja y la punta aturde 170 ms después', () => {
    const r = rig('pistolero');
    const tipDist = GS.lasso.length - 4;
    const e = spawnEnemy(r.w, 300 + tipDist, 400, 'melee');
    const g = new GunslingerSim(r.ctx);
    g.secondaryDown();
    expect(e.body.vx).not.toBe(0);
    expect(g.lassoMs).toBeGreaterThan(0);
    expect(e.status.has(STATUS_TAG.stunned)).toBe(false);
    run(r, g, 200);
    expect(e.status.has(STATUS_TAG.stunned)).toBe(true);
  });

  it('Coin shot: una bala parte la moneda y las mitades buscan al enemigo', () => {
    const r = rig('pistolero', ['coinshot']);
    const g = new GunslingerSim(r.ctx);
    r.aim.a = 0;
    g.skillDown('coinshot');
    expect(g.coins).toHaveLength(1);
    const c = g.coins[0];
    const e = spawnEnemy(r.w, 420, 330, 'melee');
    e.hp = e.maxHp = 9999;
    // La moneda está en el aire: un disparo directo hacia ella
    run(r, g, 300);
    const a = Math.atan2(c.y - r.p.body.y, c.x - r.p.body.x);
    g.primary(a);
    run(r, g, 120);
    expect(g.coins).toHaveLength(0);
    expect(fxOf(r.w).some((f) => f.k === 'floatText')).toBe(true);
    run(r, g, 600);
    expect(e.hp).toBeLessThan(9999);
  });

  it('Full shot: cargar frena, soltar explota en área', () => {
    const r = rig('pistolero', ['fullshot']);
    const near = spawnEnemy(r.w, 500, 400, 'melee');
    const side = spawnEnemy(r.w, 510, 440, 'melee');
    near.hp = near.maxHp = side.hp = side.maxHp = 9999;
    const g = new GunslingerSim(r.ctx);
    g.skillDown('fullshot');
    expect(g.fullCharging).toBe(true);
    expect(g.movement()).toEqual({ mode: 'libre', speedFactor: 0.65 });
    run(r, g, SKILL_BY_ID.fullshot.base.durationMs);
    g.skillUp('fullshot');
    run(r, g, 800);
    expect(near.hp).toBeLessThan(9999);
    expect(side.hp).toBeLessThan(9999);
    expect(fxOf(r.w).filter((f) => f.k === 'ring').length).toBeGreaterThanOrEqual(1);
  });

  it('Fanning: vacía el tambor en abanico, una bala cada 28 ms', () => {
    const r = rig('pistolero', ['fanning']);
    const g = new GunslingerSim(r.ctx);
    g.skillDown('fanning');
    expect(g.fanAiming).toBe(true);
    g.skillUp('fanning');
    expect(g.gun.ammo).toBe(0);
    run(r, g, 50);
    const first = g.bullets.length;
    run(r, g, 200);
    expect(first).toBeLessThan(GS.magazine);
    expect(fxOf(r.w).filter((f) => f.k === 'sfx' && f.name === 'gunShot')).toHaveLength(GS.magazine);
  });

  it('Dead Eye: marca, canaliza y dispara al soltar [X] otra vez', () => {
    const r = rig('pistolero', ['deadeye']);
    const e = spawnEnemy(r.w, 420, 400, 'melee');
    const hp = e.hp;
    const g = new GunslingerSim(r.ctx);
    g.skillDown('deadeye');
    expect(g.deadEyeChanneling).toBe(true);
    run(r, g, SKILL_BY_ID.deadeye.base.durationMs / 2);
    expect(g.marked.map((m) => m.enemyId)).toEqual([e.id]);
    g.skillDown('deadeye');
    expect(g.deadEyeChanneling).toBe(false);
    run(r, g, 500);
    expect(e.hp < hp || e.dead).toBe(true);
  });

  it('limpiar la sala descarta lo pendiente (ni la segunda explosión ni los tiros)', () => {
    const r = rig('pistolero', ['fanning']);
    const g = new GunslingerSim(r.ctx);
    g.skillDown('fanning');
    g.skillUp('fanning');
    g.clear();
    run(r, g, 300);
    expect(g.bullets).toHaveLength(0);
  });
});

describe('determinismo de las clases', () => {
  it('misma semilla y mismas acciones: mismo resultado', () => {
    const play = () => {
      const r = rig('pistolero', ['coinshot'], 'mismo');
      const g = new GunslingerSim(r.ctx);
      // Moneda sin enemigos cerca: las mitades salen en un ángulo al azar del flujo de combate
      g.skillDown('coinshot');
      run(r, g, 300);
      const c = g.coins[0];
      g.primary(Math.atan2(c.y - r.p.body.y, c.x - r.p.body.x));
      run(r, g, 150);
      return g.bullets.map((b) => [Math.round(b.x), Math.round(b.y)]);
    };
    const a = play();
    expect(a.length).toBeGreaterThan(0);
    expect(play()).toEqual(a);
  });
});
