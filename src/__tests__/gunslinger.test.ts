import { describe, expect, it } from 'vitest';
import { BALANCE } from '../data/balanceConfig';
import { CLASS_BY_ID } from '../data/classCatalog';
import { SKILL_BY_ID } from '../data/skillCatalog';
import {
  addCoinStreak,
  canFire,
  coinMultiplier,
  createGunState,
  deadEyeBudget,
  deadEyeSecured,
  deadEyeShotsAvailable,
  fanningAngles,
  fullShotLevel,
  isCoinGlowing,
  isLassoTip,
  lassoPushSpeed,
  pickDeadEyeTargets,
  planDeadEye,
  readyCoins,
  resetIdle,
  spendAmmo,
  tickGun,
  reloadRatio,
  tickMostazero
} from '../rules/gunslinger';
import { SeededRng } from '../rules/prng';

const G = BALANCE.gunslinger;

describe('revólver', () => {
  it('6 balas, cadencia 25% más lenta que la espada y recarga automática al vaciar', () => {
    expect(G.magazine).toBe(6);
    expect(G.fireCooldownMs).toBe(Math.round(215 * 1.25));
    const g = createGunState();
    for (let i = 0; i < 6; i++) {
      expect(canFire(g)).toBe(true);
      spendAmmo(g, 1);
      g.fireCooldownMs = 0;
    }
    expect(g.ammo).toBe(0);
    expect(canFire(g)).toBe(false);
    // v0.24.0: bala por bala, 1 cada 0,2 s (6 = 1,2 s)
    expect(G.reloadBulletMs).toBe(200);
    expect(tickGun(g, 199)).toBe(false);
    expect(g.ammo).toBe(0);
    expect(tickGun(g, 1)).toBe(false);
    expect(g.ammo).toBe(1);
    expect(tickGun(g, 200 * 4)).toBe(false);
    expect(g.ammo).toBe(5);
    expect(tickGun(g, 200)).toBe(true);
    expect(g.ammo).toBe(6);
    expect(g.reloadMs).toBe(0);
  });

  it('v0.24.0: disparar mientras recarga la corta y se quedan las balas que entraron', () => {
    const g = createGunState();
    spendAmmo(g, 6);
    g.fireCooldownMs = 0;
    tickGun(g, 200 * 3);
    expect(g.ammo).toBe(3);
    expect(canFire(g)).toBe(true);
    spendAmmo(g, 1);
    expect(g.ammo).toBe(2);
    expect(g.reloadMs).toBe(0);
    tickGun(g, 5000);
    expect(g.ammo).toBe(2);
    // Al vaciar otra vez vuelve a empezar
    spendAmmo(g, 2);
    expect(g.reloadMs).toBe(200);
    expect(reloadRatio(g)).toBe(0);
    tickGun(g, 300);
    expect(reloadRatio(g)).toBeCloseTo(1.5 / 6);
  });
});

describe('qorilazo', () => {
  it('empuja menos a los enemigos con más vida y nada a los jefes', () => {
    expect(lassoPushSpeed(30)).toBe(G.lasso.push);
    expect(lassoPushSpeed(120)).toBeLessThan(lassoPushSpeed(60));
    expect(lassoPushSpeed(10000)).toBe(Math.round(G.lasso.push * G.lasso.minPushFactor));
    expect(lassoPushSpeed(30, true)).toBe(0);
  });
  it('la punta es el último tramo del látigo', () => {
    expect(isLassoTip(G.lasso.length)).toBe(true);
    expect(isLassoTip(G.lasso.length * 0.4)).toBe(false);
  });
});

describe('Full shot', () => {
  it('soltar antes de la carga 1 no dispara', () => {
    const full = SKILL_BY_ID.fullshot.base.durationMs;
    expect(fullShotLevel(full * 0.3, full)).toBe(0);
    expect(fullShotLevel(full * 0.6, full)).toBe(1);
    expect(fullShotLevel(full, full)).toBe(2);
  });
});

describe('Coin shot', () => {
  const life = SKILL_BY_ID.coinshot.base.durationMs;
  it('sube, brilla con el máximo y luego baja', () => {
    expect(coinMultiplier(0, life)).toBe(1);
    expect(coinMultiplier(G.coin.glowStartMs / 2, life)).toBeCloseTo(1.25);
    expect(coinMultiplier(G.coin.glowStartMs + 10, life)).toBe(G.coin.glowMult);
    expect(isCoinGlowing(G.coin.glowStartMs + G.coin.glowMs / 2)).toBe(true);
    expect(isCoinGlowing(G.coin.glowStartMs - 1)).toBe(false);
    const late = coinMultiplier(life - 10, life);
    expect(late).toBeLessThan(G.coin.riseMult);
    expect(late).toBeGreaterThanOrEqual(1);
  });
  it('cada moneda tiene su propio tiempo de espera', () => {
    expect(readyCoins([0, 100, -5, 3000])).toBe(2);
  });
});

describe('Fanning', () => {
  it('v3: el cono queda al 35 % y cada bala sale al azar dentro, igual con la misma semilla', () => {
    expect(G.fanning.halfAngleDeg).toBeCloseTo(22 * 0.35);
    const rng = new SeededRng('abanico');
    const a = fanningAngles(6, 1, 0.4, () => rng.next());
    expect(a).toHaveLength(6);
    for (const x of a) expect(Math.abs(x - 1)).toBeLessThanOrEqual(0.4);
    expect(new Set(a).size).toBe(6);
    const again = new SeededRng('abanico');
    expect(fanningAngles(6, 1, 0.4, () => again.next())).toEqual(a);
    expect(fanningAngles(1, 1, 0.4, () => 0.5)).toEqual([1]);
    expect(fanningAngles(1, 1, 0.4, () => 0)[0]).toBeCloseTo(0.6);
    expect(fanningAngles(0, 1, 0.4, () => 0.5)).toEqual([]);
  });
});

describe('Mostazero (pasiva)', () => {
  const M = G.mostazero;
  it('tras 3 s sin disparar entra 1 bala cada 0,2 s hasta llenar el tambor (v0.24.0: 185 → 200)', () => {
    expect(M.idleMs).toBe(3000);
    expect(M.bulletMs).toBe(G.reloadBulletMs);
    const g = createGunState();
    spendAmmo(g, 3);
    expect(tickMostazero(g, M.idleMs - 1)).toBe(0);
    expect(tickMostazero(g, 1)).toBe(0);
    expect(g.ammo).toBe(3);
    expect(tickMostazero(g, M.bulletMs - 1)).toBe(0);
    expect(tickMostazero(g, 1)).toBe(1);
    expect(g.ammo).toBe(4);
    expect(g.passiveBullets).toBe(1);
    expect(tickMostazero(g, M.bulletMs * 5)).toBe(2);
    expect(g.ammo).toBe(G.magazine);
    expect(tickMostazero(g, 5000)).toBe(0);
  });
  it('v3: disparar o recibir un golpe la corta y la espera empieza de nuevo', () => {
    const g = createGunState();
    spendAmmo(g, 4);
    expect(tickMostazero(g, M.idleMs + M.bulletMs)).toBe(1);
    expect(g.ammo).toBe(3);
    // Se puede disparar mientras recarga, pero el disparo la corta
    spendAmmo(g, 1);
    expect(g.idleMs).toBe(0);
    expect(tickMostazero(g, M.idleMs - 1)).toBe(0);
    expect(g.ammo).toBe(2);
    // Un golpe también
    resetIdle(g);
    expect(tickMostazero(g, M.idleMs - 1)).toBe(0);
    expect(tickMostazero(g, M.bulletMs + 1)).toBe(1);
    expect(g.ammo).toBe(3);
  });
  it('v3: no corre durante la recarga normal', () => {
    const g = createGunState();
    spendAmmo(g, G.magazine);
    expect(g.reloadMs).toBeGreaterThan(0);
    expect(tickMostazero(g, M.idleMs + 1000)).toBe(0);
    expect(g.ammo).toBe(0);
  });
});

describe('Dead Eye', () => {
  const targets = [
    { id: 1, hp: 40, maxHp: 40, isBoss: false },
    { id: 2, hp: 90, maxHp: 90, isBoss: false },
    { id: 3, hp: 10, maxHp: 30, isBoss: false },
    { id: 4, hp: 60, maxHp: 60, isBoss: false }
  ];
  it('elige hasta 3 objetivos de más a menos vida', () => {
    expect(pickDeadEyeTargets(targets).map((t) => t.id)).toEqual([2, 4, 1]);
  });
  it('el daño asegurado sube hasta la vida del más fuerte', () => {
    const picked = pickDeadEyeTargets(targets);
    expect(deadEyeSecured(0, 2000, picked)).toBe(0);
    expect(deadEyeSecured(1000, 2000, picked)).toBe(45);
    expect(deadEyeSecured(5000, 2000, picked)).toBe(90);
  });
  it('cada tiro va al que más vida tiene y los tiros sobrantes no se gastan', () => {
    const shots = planDeadEye([{ id: 1, hp: 30, maxHp: 30, isBoss: false }], 3, 100, 150);
    expect(shots).toEqual([{ id: 1, damage: 30 }]);
    const two = planDeadEye(pickDeadEyeTargets(targets), 3, 90, 150);
    expect(two.map((s) => s.id)).toEqual([2, 4, 1]);
    expect(two[0].damage).toBe(90);
  });
  it('a un jefe nunca le quita más que una fracción de su vida máxima por tiro', () => {
    const shots = planDeadEye([{ id: 9, hp: 1000, maxHp: 1000, isBoss: true }], 3, 1000, 150);
    expect(shots).toHaveLength(3);
    for (const s of shots) expect(s.damage).toBeLessThanOrEqual(150);
    const weak = planDeadEye([{ id: 9, hp: 500, maxHp: 500, isBoss: true }], 1, 500, 150);
    expect(weak[0].damage).toBe(500 * G.deadEye.bossCapPct);
  });
  it('2 balas por tiro y 1/3 del maná máximo por tiro', () => {
    const maxMana = CLASS_BY_ID.pistolero.base.maxMana;
    const cost = maxMana / 3;
    expect(deadEyeShotsAvailable(6, maxMana, cost)).toBe(3);
    expect(deadEyeShotsAvailable(3, maxMana, cost)).toBe(1);
    expect(deadEyeShotsAvailable(6, cost * 2, cost)).toBe(2);
    expect(deadEyeShotsAvailable(1, maxMana, cost)).toBe(0);
  });
  it('v3: con racha de monedas cada tiro gasta 1 bala y con 3 se suma un tiro gratis', () => {
    const maxMana = CLASS_BY_ID.pistolero.base.maxMana;
    const cost = maxMana / 3;
    // Sin racha: 2 balas por tiro (la impar no entra)
    expect(deadEyeBudget(3, maxMana, cost, 0)).toEqual({ paid: 1, free: 0, bulletsPerShot: 2 });
    // Racha 1 o 2: 1 bala por tiro (las impares sirven); siguen el tope de 3 tiros y el maná
    expect(deadEyeBudget(3, maxMana, cost, 1)).toEqual({ paid: 3, free: 0, bulletsPerShot: 1 });
    expect(deadEyeBudget(1, maxMana, cost, 2)).toEqual({ paid: 1, free: 0, bulletsPerShot: 1 });
    expect(deadEyeBudget(6, maxMana, cost, 2).paid).toBe(3);
    expect(deadEyeBudget(6, cost * 2, cost, 2).paid).toBe(2);
    // Racha 3: un tiro más gratis (máximo 4)
    expect(deadEyeShotsAvailable(6, maxMana, cost, 3)).toBe(4);
    expect(deadEyeBudget(1, maxMana, cost, 3)).toEqual({ paid: 1, free: 1, bulletsPerShot: 1 });
    // Sin balas o sin maná no hay ni el tiro gratis
    expect(deadEyeShotsAvailable(0, maxMana, cost, 3)).toBe(0);
    expect(deadEyeShotsAvailable(6, cost / 2, cost, 3)).toBe(0);
  });
  it('v3: la racha sube de 1 en 1 hasta 3', () => {
    expect(G.deadEye.streakMax).toBe(3);
    expect(addCoinStreak(0)).toBe(1);
    expect(addCoinStreak(2)).toBe(3);
    expect(addCoinStreak(3)).toBe(3);
    expect(addCoinStreak(1, 5)).toBe(3);
  });
});
