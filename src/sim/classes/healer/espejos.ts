import { SKILL_BY_ID } from '../../../data/skillCatalog';
import { addMana, trySpendMana } from '../../../rules/mana';
import { computeSkillStats } from '../../../rules/skills';
import { damageEnemy } from '../../enemySim';
import { outOfPlay } from '../../player/playerSim';
import { allocId } from '../../world';
import { emitFx, wrapAngle } from '../types';
import { HL, type HealerBolt, type MirrorFlow, type SimMirror } from './common';
import type { HealerKitSim } from './kit';
import { failCast, isUnlocked } from './shared';
import { healPlayer, stanceColor } from './staff';

const M = HL.espejos;
const S = HL.staff;
const T3 = HL.espejos.tier3;

/** Cifras de los espejos según el tier (el Tier III usa las del II y cambia lo que hacen). */
export function espejosTier(tier: number): (typeof M.tiers)[number] {
  return M.tiers[Math.min(tier, 2) - 1];
}

/**
 * Curandero · [F] ESPEJOS DE AGUA (v0.23.1). Dos cargas que se recargan cada 3 s.
 *  - Tocar F pone un espejo a 60 px, mirando hacia el cursor (su cara de adelante). Con dos
 *    espejos ya puestos, el nuevo reemplaza al más viejo.
 *  - Mantener F (0,35 s) gira 180° los espejos activos: cambia hacia dónde sale lo que los cruza.
 *  - Solo afectan a los proyectiles del curandero. Un proyectil que cruza un espejo (por
 *    cualquiera de sus caras) sale por la de adelante: en abanico de 3 al 70 % o, si otro espejo
 *    está alineado con él (a menos de 400 px y con menos de 30° entre sus ejes), como un rayo de
 *    600 px que atraviesa todo y hace el doble (daño en Condena, curación en Gracia).
 * v0.23.3 Tier III: en vez del abanico o el rayo, deja 1 s un cono (1 espejo) o un haz (2 alineados)
 * que pega cada 0,25 s (`MirrorFlow`, `stepFlows`).
 */
export function espejosDown(kit: HealerKitSim): void {
  if (!isUnlocked(kit, 'espejos')) return;
  kit.sim.mirrorHoldMs = 0;
  kit.sim.mirrorHolding = true;
}

/** Al soltar F antes de girar: pone un espejo. */
export function espejosUp(kit: HealerKitSim): void {
  const k = kit.sim;
  if (!k.mirrorHolding) return;
  k.mirrorHolding = false;
  placeMirror(kit);
}

export function stepMirrors(kit: HealerKitSim, dt: number): void {
  const k = kit.sim;
  for (let i = 0; i < k.mirrorCharges.length; i++) if (k.mirrorCharges[i] > 0) k.mirrorCharges[i] = Math.max(0, k.mirrorCharges[i] - dt);
  if (k.mirrorHolding) {
    k.mirrorHoldMs += dt;
    if (k.mirrorHoldMs >= M.holdMs) {
      k.mirrorHolding = false;
      rotateMirrors(kit);
    }
  }
  stepFlows(kit, dt);
  if (k.mirrors.length === 0) return;
  for (const m of k.mirrors) m.ms -= dt;
  if (k.mirrors.some((m) => m.ms <= 0)) k.mirrors = k.mirrors.filter((m) => m.ms > 0);
}

function placeMirror(kit: HealerKitSim): void {
  const k = kit.sim;
  const slot = k.mirrorCharges.findIndex((c) => c <= 0);
  if (slot < 0) return;
  const run = kit.ctx.run();
  const st = computeSkillStats(run, 'espejos');
  if (!trySpendMana(run, st.manaCost)) return failCast(kit, 'mana', 'espejos');
  const p = kit.player.body;
  const angle = kit.aim;
  const t = espejosTier(st.tier);
  k.mirrorCharges[slot] = SKILL_BY_ID.espejos.cooldownMs;
  const m: SimMirror = {
    id: allocId(kit.ctx.world),
    x: p.x + Math.cos(angle) * M.offset,
    y: p.y + Math.sin(angle) * M.offset,
    angle,
    ms: t.durationMs,
    tier: st.tier
  };
  k.mirrors.push(m);
  if (k.mirrors.length > M.charges) k.mirrors.splice(0, k.mirrors.length - M.charges);
  emitFx(kit.ctx, { k: 'skillCast', id: 'espejos', tier: st.tier, level: run.level });
  emitFx(kit.ctx, { k: 'sparks', x: m.x, y: m.y, color: 0x67e8f9, n: 6 });
}

function rotateMirrors(kit: HealerKitSim): void {
  const k = kit.sim;
  if (k.mirrors.length === 0) return;
  for (const m of k.mirrors) {
    m.angle = wrapAngle(m.angle + Math.PI);
    emitFx(kit.ctx, { k: 'ring', x: m.x, y: m.y, radius: M.halfLength, color: 0x67e8f9, alpha: 0.7, scale: 1.6, ms: 250 });
  }
  emitFx(kit.ctx, { k: 'sfx', name: 'skillCharge' });
}

/** ¿Están alineados? A menos de `alignDist` px y con menos de `alignDeg` entre sus ejes (cualquier sentido). */
export function mirrorsAligned(a: SimMirror, b: SimMirror): boolean {
  if (Math.hypot(a.x - b.x, a.y - b.y) > M.alignDist) return false;
  const diff = Math.abs(wrapAngle(a.angle - b.angle));
  const axis = Math.min(diff, Math.PI - diff);
  return axis <= (M.alignDeg * Math.PI) / 180;
}

/** El espejo que cruza el proyectil (los que salieron de un espejo ya no los cruzan). */
export function mirrorAt(kit: HealerKitSim, b: HealerBolt): SimMirror | null {
  if (b.mirrored) return null;
  for (const m of kit.sim.mirrors) if (Math.hypot(b.x - m.x, b.y - m.y) <= M.hitRadius) return m;
  return null;
}

/**
 * Un proyectil cruzó el espejo `m`: sale por su cara de adelante, en abanico o como rayo si hay
 * otro espejo alineado. Devuelve los proyectiles nuevos del abanico (el rayo es instantáneo).
 */
export function crossMirror(kit: HealerKitSim, b: HealerBolt, m: SimMirror): HealerBolt[] {
  const t = espejosTier(m.tier);
  const other = kit.sim.mirrors.find((o) => o !== m && mirrorsAligned(m, o));
  emitFx(kit.ctx, { k: 'sparks', x: m.x, y: m.y, color: 0x67e8f9, n: 5 });
  if (m.tier >= 3) {
    startFlow(kit, m, b, other ? 'haz' : 'cono', t.beamRange);
    return [];
  }
  if (other) {
    fireBeam(kit, m, b, t.beamRange);
    return [];
  }
  const out: HealerBolt[] = [];
  const half = (M.fanCount - 1) / 2;
  for (let i = 0; i < M.fanCount; i++) {
    const a = m.angle + (i - half) * M.fanSpread;
    out.push({
      id: allocId(kit.ctx.world),
      x: m.x + Math.cos(m.angle) * (M.hitRadius + 2),
      y: m.y + Math.sin(m.angle) * (M.hitRadius + 2),
      dirX: Math.cos(a),
      dirY: Math.sin(a),
      traveled: b.traveled,
      stance: b.stance,
      damage: Math.max(1, Math.round(b.damage * t.fanMult)),
      power: b.power * t.fanMult,
      mirrored: true
    });
  }
  return out;
}

/** Distancia de (px, py) al segmento (x0, y0)–(x1, y1). */
function segDist(px: number, py: number, x0: number, y0: number, x1: number, y1: number): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len2 = dx * dx + dy * dy;
  const u = len2 > 0 ? Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / len2)) : 0;
  return Math.hypot(px - (x0 + dx * u), py - (y0 + dy * u));
}

/** Rayo de los espejos alineados: atraviesa todo, el doble de daño (Condena) o de curación (Gracia). */
function fireBeam(kit: HealerKitSim, m: SimMirror, b: HealerBolt, range: number): void {
  const { ctx } = kit;
  const world = ctx.world;
  const bounds = world.room.bounds;
  const x0 = m.x;
  const y0 = m.y;
  const cx = Math.cos(m.angle);
  const cy = Math.sin(m.angle);
  const len = clipRay(bounds, x0, y0, m.angle, range);
  const x1 = x0 + cx * len;
  const y1 = y0 + cy * len;
  const color = stanceColor(b.stance);
  emitFx(ctx, { k: 'line', x0, y0, x1, y1, width: 8, color, ms: 260 });
  emitFx(ctx, { k: 'sfx', name: 'ricochet' });
  if (b.stance === 'condena') {
    const damage = Math.round(b.damage * M.beamMult);
    for (const e of world.enemies) {
      if (e.dead || segDist(e.body.x, e.body.y, x0, y0, x1, y1) > e.body.r + M.beamWidth) continue;
      damageEnemy(world, e, damage, x0, y0, S.knockback);
      addMana(ctx.run(), S.manaPerCondenaHit);
      emitFx(ctx, { k: 'sparks', x: e.body.x, y: e.body.y, color, n: 5 });
    }
    const boss = ctx.boss();
    if (boss?.alive()) {
      for (let d = 0; d <= len; d += 12) {
        if (!boss.overlaps(x0 + cx * d, y0 + cy * d, M.beamWidth)) continue;
        boss.damage(damage);
        addMana(ctx.run(), S.manaPerCondenaHit);
        break;
      }
    }
    return;
  }
  const heal = Math.round(S.graciaHeal * b.power * M.beamMult);
  let healed = false;
  for (const q of world.players) {
    if (q.id === kit.player.id || outOfPlay(q)) continue;
    if (segDist(q.body.x, q.body.y, x0, y0, x1, y1) > q.body.r + M.beamWidth) continue;
    if (healPlayer(kit, q, heal) > 0) {
      healed = true;
      addMana(ctx.run(), S.manaPerGraciaHeal);
    }
  }
  if (healed) healPlayer(kit, kit.player, S.selfHeal);
}

/** Largo de un rayo desde (x0, y0) hasta `range`, cortado en el borde de la sala. */
function clipRay(bounds: { minX: number; maxX: number; minY: number; maxY: number }, x0: number, y0: number, angle: number, range: number): number {
  let len = range;
  const cx = Math.cos(angle);
  const cy = Math.sin(angle);
  if (cx > 1e-6) len = Math.min(len, (bounds.maxX - x0) / cx);
  if (cx < -1e-6) len = Math.min(len, (bounds.minX - x0) / cx);
  if (cy > 1e-6) len = Math.min(len, (bounds.maxY - y0) / cy);
  if (cy < -1e-6) len = Math.min(len, (bounds.minY - y0) / cy);
  return Math.max(0, len);
}

/** v0.23.3 Tier III: el espejo deja 1 s un cono o un haz (uno nuevo del mismo espejo lo renueva). */
function startFlow(kit: HealerKitSim, m: SimMirror, b: HealerBolt, kind: MirrorFlow['kind'], beamRange: number): void {
  const k = kit.sim;
  const range = kind === 'cono' ? T3.coneRange : clipRay(kit.ctx.world.room.bounds, m.x, m.y, m.angle, beamRange);
  const flow: MirrorFlow = { id: allocId(kit.ctx.world), mirrorId: m.id, kind, stance: b.stance, x: m.x, y: m.y, angle: m.angle, range, ms: T3.flowMs, tickMs: T3.tickMs, healAcc: 0 };
  k.flows = k.flows.filter((f) => f.mirrorId !== m.id).concat(flow);
  emitFx(kit.ctx, { k: 'sfx', name: kind === 'haz' ? 'ricochet' : 'skillCharge' });
}

/** ¿(px, py) está dentro del cono o el haz? */
export function inFlow(f: MirrorFlow, px: number, py: number, r: number): boolean {
  const dx = px - f.x;
  const dy = py - f.y;
  if (f.kind === 'haz') {
    const x1 = f.x + Math.cos(f.angle) * f.range;
    const y1 = f.y + Math.sin(f.angle) * f.range;
    return segDist(px, py, f.x, f.y, x1, y1) <= r + M.beamWidth;
  }
  const d = Math.hypot(dx, dy);
  if (d > f.range + r) return false;
  if (d <= r) return true;
  return Math.abs(wrapAngle(Math.atan2(dy, dx) - f.angle)) <= (T3.coneHalfDeg * Math.PI) / 180 + Math.asin(Math.min(1, r / d));
}

/** Cada 0,25 s el cono (4 de daño o 1,5 de cura) o el haz (12 o 4) pega a lo que tiene dentro. */
function stepFlows(kit: HealerKitSim, dt: number): void {
  const k = kit.sim;
  if (k.flows.length === 0) return;
  const { ctx } = kit;
  const world = ctx.world;
  for (const f of k.flows) {
    f.ms -= dt;
    f.tickMs += dt;
    // Mientras dura: 4 golpes en 1 s (el primero al aparecer)
    while (f.tickMs >= T3.tickMs && f.ms > 1e-6) {
      f.tickMs -= T3.tickMs;
      if (f.stance === 'condena') {
        const damage = f.kind === 'haz' ? T3.beamDamage : T3.coneDamage;
        for (const e of world.enemies) {
          if (e.dead || !inFlow(f, e.body.x, e.body.y, e.body.r)) continue;
          damageEnemy(world, e, damage, f.x, f.y, 0);
        }
        const boss = ctx.boss();
        if (boss?.alive()) {
          const steps = f.kind === 'haz' ? Math.ceil(f.range / 12) : 0;
          let hit = f.kind === 'cono' && boss.overlaps(f.x + Math.cos(f.angle) * f.range * 0.5, f.y + Math.sin(f.angle) * f.range * 0.5, f.range * 0.5);
          for (let i = 0; !hit && i <= steps; i++) hit = boss.overlaps(f.x + Math.cos(f.angle) * i * 12, f.y + Math.sin(f.angle) * i * 12, M.beamWidth);
          if (hit) boss.damage(damage);
        }
        continue;
      }
      f.healAcc += f.kind === 'haz' ? T3.beamHeal : T3.coneHeal;
      const heal = Math.floor(f.healAcc);
      if (heal <= 0) continue;
      f.healAcc -= heal;
      for (const q of world.players) {
        if (q.id === kit.player.id || outOfPlay(q) || !inFlow(f, q.body.x, q.body.y, q.body.r)) continue;
        healPlayer(kit, q, heal);
      }
    }
  }
  if (k.flows.some((f) => f.ms <= 0)) k.flows = k.flows.filter((f) => f.ms > 0);
}
