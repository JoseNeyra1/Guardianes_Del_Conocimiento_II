import { describe, expect, it } from 'vitest';
import { BALANCE } from '../data/balanceConfig';
import { CLASS_BY_ID } from '../data/classCatalog';
import { pagesOfSection } from '../data/codexPages';
import { STATUS } from '../data/statusCatalog';
import { SKILL_BY_ID, type SkillId } from '../data/skillCatalog';
import { maxManaOf } from '../rules/mana';
import { computeSkillStats } from '../rules/skills';
import { levelGrowthMultiplier } from '../rules/stats';
import { STATUS_TAG } from '../rules/status';
import { createRunState, type RunState } from '../rules/runState';
import {
  GunslingerSim,
  KnightSim,
  addMatchPlayer,
  advanceTime,
  applyMatchEvent,
  boundsFromBox,
  createMatch,
  createPlayer,
  createWorld,
  emptyCommand,
  runOf,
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

/** Moneda quieta en el aire con `ageMs` de edad (vida muy larga: casi no sube ni baja). */
function coinAt(id: number, x: number, y: number, ageMs: number): GunslingerSim['coins'][number] {
  return { id, startX: x, startY: y, dirX: 0, dirY: 0, dist: 0, ageMs, lifeMs: 100000, x, y, groundX: x, groundY: y, stopped: true };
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

  it('v0.24.0 qorilazo: tajo en cono (50° a cada lado); fuera del cono o del alcance no toca', () => {
    const r = rig('pistolero');
    const side = spawnEnemy(r.w, 300 + Math.cos(0.7) * 80, 400 + Math.sin(0.7) * 80, 'melee');
    const behind = spawnEnemy(r.w, 300 - 80, 400, 'melee');
    const far = spawnEnemy(r.w, 300 + GS.lasso.length + 60, 400, 'melee');
    const g = new GunslingerSim(r.ctx);
    g.secondaryDown();
    // A 40° del frente y cerca: empujado, sin aturdir (no es la punta)
    expect(side.body.vx).toBeGreaterThan(0);
    expect(behind.body.vx).toBe(0);
    expect(far.body.vx).toBe(0);
    run(r, g, 200);
    expect(side.status.has(STATUS_TAG.stunned)).toBe(false);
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

  it('Coin shot Tier III (cadena): la mitad salta primero a otra moneda; el multiplicador se acumula', () => {
    const r = rig('pistolero');
    // v0.24.2: el salto queda solo para la doble moneda (Tier III)
    r.run.pagesOwned = pagesOfSection(SKILL_BY_ID.coinshot.affinity).map((pg) => pg.id);
    const g = new GunslingerSim(r.ctx);
    // Dos monedas brillando (×glowMult) y un enemigo más allá
    const age = GS.coin.glowStartMs + 100;
    g.coins.push(coinAt(900, 400, 400, age), coinAt(901, 500, 400, age));
    const e = spawnEnemy(r.w, 700, 400, 'melee');
    e.hp = e.maxHp = 9999;
    g.primary(0);
    run(r, g, 100);
    expect(g.coins.map((c) => c.id)).toEqual([901]);
    const hopping = g.bullets.filter((b) => b.kind === 'half' && b.target !== null && typeof b.target === 'object');
    expect(hopping.map((b) => b.target)).toEqual([{ coin: 901 }]);
    run(r, g, 600);
    expect(g.coins).toHaveLength(0);
    expect(g.bullets).toHaveLength(0);
    // Una mitad de la primera moneda al enemigo y las dos de la segunda, con el salto
    const first = Math.round(10 * GS.coin.glowMult);
    const hop = Math.round(first * GS.coin.glowMult * GS.coin.chainMult);
    expect(e.hp).toBe(9999 - first - 2 * hop);
    expect(fxOf(r.w).some((f) => f.k === 'floatText' && f.text === `×${(GS.coin.glowMult * GS.coin.chainMult).toFixed(2)}`)).toBe(true);
  });

  it('Coin v0.24.2: sin Tier III no hay salto; la moneda se activa una sola vez', () => {
    const r = rig('pistolero');
    const g = new GunslingerSim(r.ctx);
    const age = GS.coin.glowStartMs + 100;
    g.coins.push(coinAt(900, 400, 400, age), coinAt(901, 500, 250, age));
    const e = spawnEnemy(r.w, 520, 420, 'melee');
    e.hp = e.maxHp = 9999;
    g.primary(0);
    run(r, g, 100);
    expect(g.coins.map((c) => c.id)).toEqual([901]);
    const halves = g.bullets.filter((b) => b.kind === 'half');
    expect(halves).toHaveLength(2);
    expect(halves.every((b) => typeof b.target !== 'object' || b.target === null)).toBe(true);
    expect(halves.every((b) => b.halfOf === undefined)).toBe(true);
  });

  it('Coin v0.24.2: las mitades heredan el Full shot: se incrustan y explotan con el multiplicador', () => {
    const r = rig('pistolero');
    const g = new GunslingerSim(r.ctx);
    const age = GS.coin.glowStartMs + 100;
    g.coins.push(coinAt(900, 420, 400, age));
    const e = spawnEnemy(r.w, 520, 400, 'melee');
    e.hp = e.maxHp = 9999;
    g.bullets.push({ id: 950, x: 300, y: 400, dirX: 1, dirY: 0, speed: GS.bulletSpeed * 0.8, traveled: 0, range: 560, damage: 40, kind: 'full', fullLevel: 1, target: null, bounces: 0, pierceLeft: 0, pierced: [] });
    run(r, g, 150);
    expect(g.coins).toHaveLength(0);
    const halves = g.bullets.filter((b) => b.kind === 'half');
    expect(halves).toHaveLength(2);
    expect(halves.every((b) => b.halfOf === 'full' && b.fullLevel === 1 && b.damage === Math.round(40 * GS.coin.glowMult))).toBe(true);
    // La bala original no explota en el acto (se partió la moneda)
    expect(fxOf(r.w).filter((f) => f.k === 'ring')).toHaveLength(0);
    run(r, g, 800);
    expect(fxOf(r.w).filter((f) => f.k === 'ring').length).toBeGreaterThanOrEqual(2);
    expect(e.hp).toBeLessThan(9999);
  });

  it('Coin v0.24.2: las mitades heredan el Fanning y rebotan', () => {
    const r = rig('pistolero');
    const g = new GunslingerSim(r.ctx);
    g.coins.push(coinAt(900, 400, 400, 0));
    g.bullets.push({ id: 951, x: 300, y: 400, dirX: 1, dirY: 0, speed: GS.bulletSpeed, traveled: 0, range: 600, damage: 20, kind: 'fan', fullLevel: 0, target: null, bounces: GS.fanning.maxBounces, pierceLeft: 0, pierced: [] });
    run(r, g, 100);
    const halves = g.bullets.filter((b) => b.kind === 'half');
    expect(halves).toHaveLength(2);
    expect(halves.every((b) => b.halfOf === 'fan' && b.bounces === GS.fanning.maxBounces)).toBe(true);
    // Sin enemigos: chocan con los muros y rebotan en vez de desaparecer
    run(r, g, 400);
    expect(fxOf(r.w).some((f) => f.k === 'sparks' && f.color === 0xfde68a)).toBe(true);
  });

  it('Full shot v0.24.1: cargar frena; al soltar la bala queda cargada y el próximo disparo explota en área', () => {
    const r = rig('pistolero', ['fullshot']);
    const near = spawnEnemy(r.w, 500, 400, 'melee');
    const side = spawnEnemy(r.w, 510, 440, 'melee');
    near.hp = near.maxHp = side.hp = side.maxHp = 9999;
    const g = new GunslingerSim(r.ctx);
    g.skillDown('fullshot');
    expect(g.fullCharging).toBe(true);
    expect(g.movement()).toEqual({ mode: 'libre', speedFactor: 0.65 });
    run(r, g, SKILL_BY_ID.fullshot.base.durationMs + 50);
    g.skillUp('fullshot');
    expect(g.fullLoaded).toBe(2);
    expect(g.bullets).toHaveLength(0);
    expect(g.gun.ammo).toBe(GS.magazine);
    // Q no se puede volver a cargar mientras hay una bala cargada
    g.skillDown('fullshot');
    expect(g.fullCharging).toBe(false);
    g.primary(0);
    expect(g.fullLoaded).toBe(0);
    expect(g.gun.ammo).toBe(GS.magazine - 1);
    expect(g.bullets[0].kind).toBe('full');
    run(r, g, 800);
    expect(near.hp).toBeLessThan(9999);
    expect(side.hp).toBeLessThan(9999);
    // Dos explosiones (carga 2) y Q espera 1 s
    expect(fxOf(r.w).filter((f) => f.k === 'ring').length).toBeGreaterThanOrEqual(2);
    expect(SKILL_BY_ID.fullshot.cooldownMs).toBe(1000);
  });

  it('Full shot v0.24.1: un toque carga 1 explosión; la bala se incrusta y explota a los 0,2 s siguiendo al enemigo', () => {
    const r = rig('pistolero', ['fullshot']);
    const e = spawnEnemy(r.w, 380, 400, 'melee');
    e.hp = e.maxHp = 9999;
    const g = new GunslingerSim(r.ctx);
    g.skillDown('fullshot');
    g.skillUp('fullshot');
    expect(g.fullLoaded).toBe(1);
    g.primary(0);
    // La bala llega en el primer paso; todavía no explota
    run(r, g, 100);
    expect(g.bullets).toHaveLength(0);
    expect(g.pending.some((a) => a.a === 'stuck')).toBe(true);
    expect(e.hp).toBe(9999);
    run(r, g, GS.fullShot.embedMs + 50);
    expect(e.hp).toBeLessThan(9999);
    expect(fxOf(r.w).filter((f) => f.k === 'ring')).toHaveLength(1);
  });

  it('Fanning: al apretar [R] vacía el tambor en abanico, una bala cada 28 ms', () => {
    const r = rig('pistolero', ['fanning']);
    const g = new GunslingerSim(r.ctx);
    g.skillDown('fanning');
    expect(g.gun.ammo).toBe(0);
    run(r, g, 50);
    const first = g.bullets.length;
    run(r, g, 200);
    expect(first).toBeLessThan(GS.magazine);
    expect(fxOf(r.w).filter((f) => f.k === 'sfx' && f.name === 'gunShot')).toHaveLength(GS.magazine);
  });

  it('Fanning v3: las balas rebotan en una roca y hieren a quien está detrás del jugador', () => {
    const r = rig('pistolero', ['fanning']);
    // Roca alta a 80 px a la derecha; el enemigo está a la izquierda del jugador
    r.w.room.solids = [{ x: 380, y: 300, w: 40, h: 200 }];
    const e = spawnEnemy(r.w, 230, 400, 'melee');
    e.hp = e.maxHp = 9999;
    const g = new GunslingerSim(r.ctx);
    r.aim.a = 0;
    g.skillDown('fanning');
    run(r, g, 150);
    const back = g.bullets.filter((b) => b.kind === 'fan' && b.dirX < 0);
    expect(back.length).toBeGreaterThan(0);
    for (const b of back) expect(b.bounces).toBe(GS.fanning.maxBounces - 1);
    run(r, g, 800);
    expect(e.hp).toBeLessThan(9999);
    expect(g.bullets).toHaveLength(0);
  });

  it('Fanning v0.24.1: entre dos rocas cada bala rebota sin límite hasta gastar su alcance (600 px, ×2)', () => {
    const r = rig('pistolero', ['fanning']);
    r.w.room.solids = [
      { x: 260, y: 300, w: 20, h: 200 },
      { x: 320, y: 300, w: 20, h: 200 }
    ];
    const g = new GunslingerSim(r.ctx);
    r.aim.a = 0;
    g.skillDown('fanning');
    expect(SKILL_BY_ID.fanning.base.range).toBe(600);
    run(r, g, 400);
    expect(g.bullets.length).toBeGreaterThan(0);
    run(r, g, 600);
    expect(g.bullets).toHaveLength(0);
    // Hueco de 40 px: muchos más rebotes que los 2 de antes
    const bounceSparks = fxOf(r.w).filter((f) => f.k === 'sparks' && f.color === 0xfde68a);
    expect(bounceSparks.length).toBeGreaterThan(GS.magazine * 5);
  });

  it('Fanning v3: la bala parte la moneda, rebota en ella y sigue sin gastar rebote', () => {
    const r = rig('pistolero', ['fanning']);
    const g = new GunslingerSim(r.ctx);
    // Moneda quieta delante del jugador y una bala del abanico hacia ella
    g.coins.push({ id: 900, startX: 400, startY: 400, dirX: 0, dirY: 0, dist: 0, ageMs: 0, lifeMs: 100000, x: 400, y: 400, groundX: 400, groundY: 400, stopped: true });
    g.bullets.push({ id: 901, x: 300, y: 400, dirX: 1, dirY: 0, speed: GS.bulletSpeed, traveled: 0, range: 300, damage: 20, kind: 'fan', fullLevel: 0, target: null, bounces: GS.fanning.maxBounces, pierceLeft: 0, pierced: [] });
    run(r, g, 100);
    expect(g.coins).toHaveLength(0);
    expect(g.bullets.filter((b) => b.kind === 'half')).toHaveLength(2);
    const fan = g.bullets.find((b) => b.kind === 'fan');
    expect(fan).toBeDefined();
    expect(fan!.dirX).toBeLessThan(0);
    expect(fan!.bounces).toBe(GS.fanning.maxBounces);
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

  it('Dead Eye v0.24.2: cuenta el vulnerable del objetivo (el número que muestra es el que hace)', () => {
    const r = rig('pistolero', ['deadeye']);
    const e = spawnEnemy(r.w, 500, 400, 'melee');
    e.hp = e.maxHp = 9999;
    e.status.add(STATUS.vulnerable, 10000);
    const g = new GunslingerSim(r.ctx);
    g.skillDown('deadeye');
    run(r, g, SKILL_BY_ID.deadeye.base.durationMs + 600);
    const shown = fxOf(r.w).flatMap((f) => (f.k === 'floatText' && f.text.startsWith('-') ? [Number(f.text.slice(1))] : []));
    const cap = computeSkillStats(r.run, 'deadeye').damage;
    expect(shown).toEqual([1, 2, 3].map(() => Math.round(cap * BALANCE.status.vulnerableDamageMult)));
    expect(9999 - e.hp).toBeGreaterThanOrEqual(shown.reduce((a, b) => a + b, 0));
    expect(9999 - e.hp).toBeLessThanOrEqual(shown.reduce((a, b) => a + b, 0) + 6);
    expect(shown).toHaveLength(3);
  });

  it('Dead Eye v0.24.2: los objetos del jugador suben el tope de cada tiro', () => {
    const r = rig('pistolero', ['deadeye']);
    const base = CLASS_BY_ID.pistolero.base.damage * levelGrowthMultiplier(r.run.level);
    r.ctx.swordDamage = () => base * 2;
    const e = spawnEnemy(r.w, 500, 400, 'melee');
    e.hp = e.maxHp = 9999;
    const g = new GunslingerSim(r.ctx);
    g.gun.ammo = 2;
    g.skillDown('deadeye');
    run(r, g, SKILL_BY_ID.deadeye.base.durationMs + 300);
    const cap = computeSkillStats(r.run, 'deadeye').damage;
    expect(e.hp).toBe(9999 - Math.round(cap * 2));
  });

  it('Dead Eye v0.24.2: con 3 balas solo dispara 1 tiro; sin objetivos no gasta nada', () => {
    const r = rig('pistolero', ['deadeye']);
    const e = spawnEnemy(r.w, 500, 400, 'melee');
    e.hp = e.maxHp = 9999;
    const g = new GunslingerSim(r.ctx);
    g.gun.ammo = 3;
    g.skillDown('deadeye');
    run(r, g, SKILL_BY_ID.deadeye.base.durationMs + 600);
    expect(fxOf(r.w).filter((f) => f.k === 'floatText' && f.text.startsWith('-'))).toHaveLength(1);
    expect(g.gun.ammo).toBe(1);

    const r2 = rig('pistolero', ['deadeye']);
    const g2 = new GunslingerSim(r2.ctx);
    g2.skillDown('deadeye');
    run(r2, g2, SKILL_BY_ID.deadeye.base.durationMs + 100);
    expect(g2.deadEyeChanneling).toBe(false);
    expect(g2.gun.ammo).toBe(GS.magazine);
  });

  it('Mostazero v3: fuera de combate el revólver se recarga solo, bala a bala, y disparar lo corta', () => {
    const r = rig('pistolero');
    const g = new GunslingerSim(r.ctx);
    const mostazero = () => fxOf(r.w).filter((f) => f.k === 'floatText' && f.text === 'Mostazero').length;
    for (let i = 0; i < 3; i++) {
      g.primary(0);
      run(r, g, 300);
    }
    expect(g.gun.ammo).toBe(GS.magazine - 3);
    // 2,9 s después del último tiro aún no entra nada; a los 3,2 s ya entró una bala
    run(r, g, 2600);
    expect(g.gun.ammo).toBe(3);
    run(r, g, 350);
    expect(g.gun.ammo).toBe(4);
    expect(mostazero()).toBe(1);
    // Disparar en medio de la recarga pasiva la corta y la espera empieza de nuevo
    g.primary(0);
    expect(g.gun.ammo).toBe(3);
    run(r, g, 2900);
    expect(g.gun.ammo).toBe(3);
    // Otra espera: llena el tambor y suena la recarga
    run(r, g, 100 + GS.mostazero.bulletMs * 3 + 50);
    expect(g.gun.ammo).toBe(GS.magazine);
    expect(mostazero()).toBe(2);
    expect(fxOf(r.w).some((f) => f.k === 'sfx' && f.name === 'reload')).toBe(true);
  });

  it('Mostazero v3: un golpe hostil la corta, aunque no quite vida', () => {
    const m = createMatch({ seed: 'mostazero', classId: 'pistolero' });
    const p = addMatchPlayer(m, 'g:a');
    const g = (m.kits['g:a'] as unknown as { sim: GunslingerSim }).sim;
    g.gun.ammo = 3;
    g.gun.idleMs = GS.mostazero.idleMs;
    g.gun.passiveMs = 100;
    g.gun.passiveBullets = 1;
    m.cheats.infiniteHp = true;
    const hp = runOf(m, p).hp;
    applyMatchEvent(m, { type: 'bulletHitPlayer', playerId: 'g:a', damage: 5, fromX: 0, fromY: 0 });
    expect(runOf(m, p).hp).toBe(hp);
    expect(g.gun.idleMs).toBe(0);
    expect(g.gun.passiveMs).toBe(0);
    expect(g.gun.passiveBullets).toBe(0);
  });

  it('limpiar la sala descarta lo pendiente (ni la segunda explosión ni los tiros)', () => {
    const r = rig('pistolero', ['fanning']);
    const g = new GunslingerSim(r.ctx);
    g.skillDown('fanning');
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
