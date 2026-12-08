import { deadEyeBudget, deadEyeSecured, isReloading, pickDeadEyeTargets, planDeadEye, spendAmmo, type DeadEyeBudget, type DeadEyeShot } from '../../../rules/gunslinger';
import { trySpendMana } from '../../../rules/mana';
import { computeSkillStats } from '../../../rules/skills';
import { damageEnemy } from '../../enemySim';
import { dist } from '../types';
import { castDone, enemyById, failMana, fx, later, preCheck, scaledCost, targetPos } from './shared';
import { type MarkedTarget } from './common';
import type { GunslingerSim } from './index';

/**
 * Pistolero · X DEAD EYE: canaliza, marca hasta 3 objetivos y dispara de 1 a 3 tiros de 2 balas.
 * v0.16.2 (pistolero v3, A4): con racha de monedas acertadas cada tiro gasta 1 bala y, con la
 * racha completa, se suma un tiro gratis al final (máximo 4). Al disparar, la racha se gasta.
 */

export function deadEyeCost(k: GunslingerSim): number {
  return scaledCost(k, 'deadeye', 1 / 3);
}

/** Tiros pagados y gratis con las balas, el maná y la racha de ahora. */
function budgetOf(k: GunslingerSim): DeadEyeBudget {
  const ammo = isReloading(k.gun) ? 0 : k.gun.ammo;
  return deadEyeBudget(ammo, k.ctx.run().mana, deadEyeCost(k), k.coinStreak);
}

export function startDeadEye(k: GunslingerSim): void {
  if (k.fullCharging) return;
  if (!preCheck(k, 'deadeye')) return;
  const budget = budgetOf(k);
  if (budget.paid + budget.free <= 0) {
    const ammo = isReloading(k.gun) ? 0 : k.gun.ammo;
    const n = budget.bulletsPerShot;
    if (ammo < n) fx(k, { k: 'toast', msg: n > 1 ? `🔫 Dead Eye necesita ${n} balas por tiro.` : '🔫 Dead Eye necesita una bala.' });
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
    out.push({ id: e.id, hp: e.hp, maxHp: e.maxHp, isBoss: false, enemyId: e.id });
  }
  const boss = k.ctx.boss();
  const pos = boss?.position();
  const hp = boss?.hp();
  if (boss && boss.alive() && pos && hp && dist(p.x, p.y, pos.x, pos.y) <= range) {
    out.push({ id: -1, hp: hp.hp, maxHp: hp.maxHp, isBoss: true, enemyId: null });
  }
  return out;
}

/** Plan de tiros con `targets` (la vista lo usa para mostrar el daño sobre cada marca). */
export function deadEyePlan(k: GunslingerSim, targets: readonly MarkedTarget[] = k.marked): DeadEyeShot[] {
  const st = computeSkillStats(k.ctx.run(), 'deadeye');
  const budget = budgetOf(k);
  const secured = deadEyeSecured(k.deadEyeMs, st.durationMs, targets);
  return planDeadEye(targets, budget.paid + budget.free, secured, st.damage);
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
  // Primero van los tiros pagados y el gratis de la racha al final; los que sobran no se gastan
  const paid = Math.min(shots.length, budget.paid);
  trySpendMana(k.ctx.run(), deadEyeCost(k) * paid);
  spendAmmo(k.gun, paid * budget.bulletsPerShot);
  // v0.16.2 (A4): al disparar, la racha de monedas se gasta
  k.coinStreak = 0;
  shots.forEach((shot, i) => {
    const t = targets.find((x) => x.id === shot.id);
    if (t) later(k, i * 120, { a: 'deadeye', enemyId: t.enemyId, damage: shot.damage, free: i >= paid });
  });
  fx(k, { k: 'flash', ms: 120, r: 255, g: 240, b: 200 });
  castDone(k, 'deadeye', shots.length);
}

/** Un tiro del Dead Eye. `free`: el tiro gratis de la racha de monedas (en dorado). */
export function deadEyeShot(k: GunslingerSim, enemyId: number | null, damage: number, free = false): void {
  const p = k.ctx.player;
  const pos = targetPos(k, enemyId === null ? 'boss' : enemyId);
  if (!pos) return;
  const angle = Math.atan2(pos.y - p.body.y, pos.x - p.body.x);
  p.state.facingAngle = angle;
  fx(k, { k: 'playerSlash', angle });
  fx(k, { k: 'sfx', name: 'gunShot' });
  fx(k, { k: 'line', x0: p.body.x, y0: p.body.y, x1: pos.x, y1: pos.y, width: 3, color: free ? 0xfde047 : 0xfef3c7, ms: 160 });
  if (enemyId !== null) {
    const e = enemyById(k, enemyId);
    fx(k, { k: 'sparks', x: pos.x, y: pos.y, color: 0xef4444, n: 8 });
    if (e) damageEnemy(k.ctx.world, e, damage, p.body.x, p.body.y, 220);
  } else {
    k.ctx.boss()?.damage(damage);
  }
  fx(k, { k: 'floatText', x: pos.x, y: pos.y - 26, text: `-${damage}`, color: free ? '#fde047' : '#f87171' });
}

export function stepDeadEye(k: GunslingerSim, dt: number): void {
  if (!k.deadEyeChanneling) return;
  const st = computeSkillStats(k.ctx.run(), 'deadeye');
  k.deadEyeMs = Math.min(st.durationMs, k.deadEyeMs + dt);
  k.marked = pickDeadEyeTargets(deadEyeCandidates(k, st.range));
  if (k.deadEyeMs >= st.durationMs) fireDeadEye(k);
}
