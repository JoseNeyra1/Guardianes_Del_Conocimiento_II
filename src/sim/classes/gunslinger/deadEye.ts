import { CLASS_BY_ID } from '../../../data/classCatalog';
import { damageMultOf, deadEyeBudget, deadEyeSecured, pickDeadEyeTargets, planDeadEye, spendAmmo, type DeadEyeBudget, type DeadEyeShot } from '../../../rules/gunslinger';
import type { DamageModifier } from '../../../rules/damage';
import { statusDamageModifiers } from '../../../rules/status';
import { levelGrowthMultiplier } from '../../../rules/stats';
import { trySpendMana } from '../../../rules/mana';
import { computeSkillStats } from '../../../rules/skills';
import { damageEnemy } from '../../enemySim';
import { dist } from '../types';
import { castDone, enemyById, failMana, fx, later, preCheck, scaledCost, targetPos } from './shared';
import { type MarkedTarget } from './common';
import type { GunslingerSim } from './index';

/**
 * Pistolero · X DEAD EYE: canaliza, marca hasta 3 objetivos y dispara de 1 a 3 tiros de 2 balas.
 * v0.24.2: el plan cuenta TODOS los multiplicadores: los del objetivo (vulnerable, atado del
 * curandero, fase vulnerable del jefe...) y los objetos del jugador (lo que suman a su daño). Sin
 * el tope del 20 % contra jefes (su umbral lo frena, como a cualquier daño) y sin racha de monedas.
 */

export function deadEyeCost(k: GunslingerSim): number {
  return scaledCost(k, 'deadeye', 1 / 3);
}

/** Tiros que se pueden pagar con las balas y el maná de ahora. */
function budgetOf(k: GunslingerSim): DeadEyeBudget {
  return deadEyeBudget(k.gun.ammo, k.ctx.run().mana, deadEyeCost(k));
}

/**
 * v0.24.2: lo que los objetos (y bendiciones) suman al daño del jugador, como multiplicador: su daño
 * de ahora dividido por el de su clase y nivel sin nada.
 */
export function itemDamageMult(k: GunslingerSim): number {
  const run = k.ctx.run();
  const base = CLASS_BY_ID[run.classId].base.damage * levelGrowthMultiplier(run.level);
  return base > 0 ? Math.max(1, k.ctx.swordDamage() / base) : 1;
}

export function startDeadEye(k: GunslingerSim): void {
  if (k.fullCharging) return;
  if (!preCheck(k, 'deadeye')) return;
  const budget = budgetOf(k);
  if (budget.paid <= 0) {
    const n = budget.bulletsPerShot;
    if (k.gun.ammo < n) fx(k, { k: 'toast', msg: `🔫 Dead Eye necesita ${n} balas por tiro.` });
    else failMana(k, 'deadeye');
    return;
  }
  k.deadEyeChanneling = true;
  k.deadEyeMs = 0;
  k.marked = [];
  fx(k, { k: 'sfx', name: 'skillCharge' });
  fx(k, { k: 'toast', msg: '🎯 Dead Eye: el daño asegurado sube… pulsa [X] otra vez para disparar.' });
}

/** Objetivos en alcance: enemigos y el jefe (si se le puede pegar). */
export function deadEyeCandidates(k: GunslingerSim, range: number): MarkedTarget[] {
  const p = k.ctx.player.body;
  const out: MarkedTarget[] = [];
  for (const e of k.ctx.world.enemies) {
    if (e.dead || e.hp <= 0) continue;
    if (dist(p.x, p.y, e.body.x, e.body.y) > range) continue;
    const mods: DamageModifier[] = [];
    statusDamageModifiers(e.status, mods);
    out.push({ id: e.id, hp: e.hp, maxHp: e.maxHp, isBoss: false, enemyId: e.id, mult: damageMultOf(mods) });
  }
  const boss = k.ctx.boss();
  const pos = boss?.position();
  const hp = boss?.hp();
  if (boss && boss.alive() && pos && hp && dist(p.x, p.y, pos.x, pos.y) <= range) {
    out.push({ id: -1, hp: hp.hp, maxHp: hp.maxHp, isBoss: true, enemyId: null, mult: boss.damageMult?.() ?? 1 });
  }
  return out;
}

/** Plan de tiros con `targets` (la vista lo usa para mostrar el daño sobre cada marca). */
export function deadEyePlan(k: GunslingerSim, targets: readonly MarkedTarget[] = k.marked): DeadEyeShot[] {
  const st = computeSkillStats(k.ctx.run(), 'deadeye');
  const budget = budgetOf(k);
  const secured = deadEyeSecured(k.deadEyeMs, st.durationMs, targets);
  return planDeadEye(targets, budget.paid, secured, st.damage * itemDamageMult(k));
}

export function fireDeadEye(k: GunslingerSim): void {
  k.deadEyeChanneling = false;
  const targets = k.marked;
  k.marked = [];
  const budget = budgetOf(k);
  const shots = deadEyePlan(k, targets);
  if (shots.length === 0) {
    fx(k, { k: 'toast', msg: '🎯 Dead Eye: sin objetivos o sin daño asegurado.' });
    return;
  }
  // Los tiros que sobran no se gastan
  const paid = Math.min(shots.length, budget.paid);
  trySpendMana(k.ctx.run(), deadEyeCost(k) * paid);
  spendAmmo(k.gun, paid * budget.bulletsPerShot);
  shots.forEach((shot, i) => {
    const t = targets.find((x) => x.id === shot.id);
    if (t) later(k, i * 120, { a: 'deadeye', enemyId: t.enemyId, damage: shot.raw, shown: shot.damage });
  });
  fx(k, { k: 'flash', ms: 120, r: 255, g: 240, b: 200 });
  castDone(k, 'deadeye', shots.length);
}

/**
 * Un tiro del Dead Eye. `damage` va al pipeline de daño (que aplica los multiplicadores del
 * objetivo); `shown` es lo que se planeó que hiciera.
 */
export function deadEyeShot(k: GunslingerSim, enemyId: number | null, damage: number, shown = damage): void {
  const p = k.ctx.player;
  const pos = targetPos(k, enemyId === null ? 'boss' : enemyId);
  if (!pos) return;
  const angle = Math.atan2(pos.y - p.body.y, pos.x - p.body.x);
  p.state.facingAngle = angle;
  fx(k, { k: 'playerSlash', angle });
  fx(k, { k: 'sfx', name: 'gunShot' });
  fx(k, { k: 'line', x0: p.body.x, y0: p.body.y, x1: pos.x, y1: pos.y, width: 3, color: 0xfef3c7, ms: 160 });
  if (enemyId !== null) {
    const e = enemyById(k, enemyId);
    fx(k, { k: 'sparks', x: pos.x, y: pos.y, color: 0xef4444, n: 8 });
    if (e) damageEnemy(k.ctx.world, e, damage, p.body.x, p.body.y, 220);
  } else {
    k.ctx.boss()?.damage(damage);
  }
  fx(k, { k: 'floatText', x: pos.x, y: pos.y - 26, text: `-${shown}`, color: '#f87171' });
}

export function stepDeadEye(k: GunslingerSim, dt: number): void {
  if (!k.deadEyeChanneling) return;
  const st = computeSkillStats(k.ctx.run(), 'deadeye');
  k.deadEyeMs = Math.min(st.durationMs, k.deadEyeMs + dt);
  k.marked = pickDeadEyeTargets(deadEyeCandidates(k, st.range));
  if (k.deadEyeMs >= st.durationMs) fireDeadEye(k);
}
