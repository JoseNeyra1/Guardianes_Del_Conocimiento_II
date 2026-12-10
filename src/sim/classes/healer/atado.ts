import { SKILL_BY_ID } from '../../../data/skillCatalog';
import { STATUS } from '../../../data/statusCatalog';
import { trySpendMana } from '../../../rules/mana';
import { computeSkillStats } from '../../../rules/skills';
import type { SimEnemy } from '../../enemies/types';
import { outOfPlay, type SimPlayer } from '../../player/playerSim';
import { allocId } from '../../world';
import { clamp, dist, emitFx } from '../types';
import { HL, type HealerLink } from './common';
import type { HealerKitSim } from './kit';
import { failCast, isUnlocked } from './shared';
import { healPlayer } from './staff';

const A = HL.atado;

/** Cifras del atado según el tier (el Tier III usa las del II y suma el doble vínculo). */
export function atadoTier(tier: number): (typeof A.tiers)[number] {
  return A.tiers[Math.min(tier, 2) - 1];
}

/**
 * Curandero · [R] ATADO DE CERA (v0.23.2). Se lanza sobre el aliado o el enemigo más cercano al
 * punto apuntado (hasta 420 px). 10 de maná al lanzarlo y 6 por segundo mientras dura.
 *  - Aliado: lo cura 5/s (7/s en Tier II).
 *  - Enemigo: recibe +20 % de daño (+25 % en Tier II) y suelta 1 orbe por cada 10 de vida que
 *    pierde. Cada orbe cura 4, dura 6 s y lo recoge el primer jugador que pasa a menos de 40 px.
 * Lanzarlo sobre otro objetivo mueve el vínculo; lanzarlo al vacío lo cancela. Se corta si el
 * objetivo se aleja a más de 520 px, muere o cae, o si se acaba el maná. Los jefes no se atan.
 * v0.23.3 Tier III, doble atado: hasta 2 vínculos, puestos de uno en uno (con 2, el nuevo mueve el
 * más viejo), y cada uno cuesta 2,7 de maná/s. Al vacío se cancelan todos.
 */
export function castAtado(kit: HealerKitSim): void {
  if (!isUnlocked(kit, 'atado')) return;
  const k = kit.sim;
  if ((k.cooldowns.atado ?? 0) > 0) return;
  const target = pickTarget(kit);
  if (!target) {
    if (k.links.length > 0) {
      k.links = [];
      emitFx(kit.ctx, { k: 'sfx', name: 'skillCharge' });
    }
    return;
  }
  const run = kit.ctx.run();
  const st = computeSkillStats(run, 'atado');
  const id = target.kind === 'ally' ? target.player.id : target.enemy.id;
  // Ya atado: no se gasta nada
  if (k.links.some((l) => l.kind === target.kind && l.id === id)) return;
  if (!trySpendMana(run, st.manaCost)) return failCast(kit, 'mana', 'atado');
  const link: HealerLink =
    target.kind === 'ally'
      ? { kind: 'ally', id: target.player.id, healAcc: 0, lastHp: 0, lostAcc: 0, tier: st.tier }
      : { kind: 'enemy', id: target.enemy.id, healAcc: 0, lastHp: target.enemy.hp, lostAcc: 0, tier: st.tier };
  const max = st.hasTier3 ? A.tier3.maxLinks : 1;
  k.links = k.links.concat(link).slice(-max);
  k.cooldowns.atado = SKILL_BY_ID.atado.cooldownMs;
  const pos = target.kind === 'ally' ? target.player.body : target.enemy.body;
  emitFx(kit.ctx, { k: 'skillCast', id: 'atado', tier: st.tier, level: run.level });
  emitFx(kit.ctx, { k: 'line', x0: kit.player.body.x, y0: kit.player.body.y, x1: pos.x, y1: pos.y, width: 4, color: 0xfde68a, ms: 220 });
}

type Target = { kind: 'ally'; player: SimPlayer } | { kind: 'enemy'; enemy: SimEnemy };

/** El aliado o enemigo más cercano al punto apuntado (a menos de `pickRadius` de él). */
function pickTarget(kit: HealerKitSim): Target | null {
  const p = kit.player.body;
  const d = clamp(kit.aimDist ?? A.range, 0, A.range);
  const ax = p.x + Math.cos(kit.aim) * d;
  const ay = p.y + Math.sin(kit.aim) * d;
  let best: Target | null = null;
  let bestD = Infinity;
  for (const e of kit.ctx.world.enemies) {
    if (e.dead) continue;
    const de = dist(ax, ay, e.body.x, e.body.y);
    if (de > A.pickRadius + e.body.r || de >= bestD || dist(p.x, p.y, e.body.x, e.body.y) > A.range + e.body.r) continue;
    best = { kind: 'enemy', enemy: e };
    bestD = de;
  }
  for (const q of kit.ctx.world.players) {
    if (q.id === kit.player.id || outOfPlay(q)) continue;
    const dq = dist(ax, ay, q.body.x, q.body.y);
    if (dq > A.pickRadius + q.body.r || dq >= bestD || dist(p.x, p.y, q.body.x, q.body.y) > A.range + q.body.r) continue;
    best = { kind: 'ally', player: q };
    bestD = dq;
  }
  return best;
}

/** Dónde está el objetivo del vínculo (null si ya no está: muerto, caído o fuera). */
export function linkTargetPos(kit: HealerKitSim, l: HealerLink): { x: number; y: number } | null {
  if (l.kind === 'ally') {
    const q = kit.ctx.world.players.find((x) => x.id === l.id);
    return q && !outOfPlay(q) ? q.body : null;
  }
  const e = kit.ctx.world.enemies.find((x) => x.id === l.id);
  return e && !e.dead ? e.body : null;
}

export function stepAtado(kit: HealerKitSim, dt: number): void {
  const k = kit.sim;
  stepOrbs(kit, dt);
  if (k.links.length === 0) return;
  const run = kit.ctx.run();
  const p = kit.player.body;
  const world = kit.ctx.world;
  // El costo por segundo de todos los vínculos; sin maná se cortan todos
  const perLink = k.links.some((l) => l.tier >= 3) ? A.tier3.manaPerSecPerLink : A.manaPerSec;
  if (!trySpendMana(run, (perLink * k.links.length * dt) / 1000)) {
    breakAll(kit, '💧 Sin maná: el atado se corta.');
    return;
  }
  const kept: HealerLink[] = [];
  for (const l of k.links) {
    const t = atadoTier(l.tier);
    if (l.kind === 'enemy') {
      const e = world.enemies.find((x) => x.id === l.id);
      // La vida que perdió (también el golpe que lo mató) suelta orbes
      const hpNow = e ? Math.max(0, e.hp) : 0;
      if (e) {
        l.lostAcc += Math.max(0, l.lastHp - hpNow);
        l.lastHp = hpNow;
        while (l.lostAcc >= A.orbEveryHp) {
          l.lostAcc -= A.orbEveryHp;
          dropOrb(kit, e.body.x, e.body.y);
        }
      }
      if (!e || e.dead || dist(p.x, p.y, e.body.x, e.body.y) > A.breakRange) continue;
      const status = l.tier >= 2 ? STATUS.atadoFuerte : STATUS.atado;
      e.status.add(status, status.durationMs);
      kept.push(l);
      continue;
    }
    const q = world.players.find((x) => x.id === l.id);
    if (!q || outOfPlay(q) || dist(p.x, p.y, q.body.x, q.body.y) > A.breakRange) continue;
    l.healAcc += (t.healPerSec * dt) / 1000;
    if (l.healAcc >= 1) {
      const n = Math.floor(l.healAcc);
      l.healAcc -= n;
      healPlayer(kit, q, n);
    }
    kept.push(l);
  }
  k.links = kept;
}

function breakAll(kit: HealerKitSim, msg: string): void {
  kit.sim.links = [];
  emitFx(kit.ctx, { k: 'toast', msg });
}

function dropOrb(kit: HealerKitSim, x: number, y: number): void {
  const w = kit.ctx.world;
  // Cae un poco al azar alrededor del enemigo (el azar de la partida: igual en servidor y copia)
  const a = w.rng.combat.next() * Math.PI * 2;
  const r = 14 + w.rng.combat.next() * 22;
  const b = w.room.bounds;
  kit.sim.orbs.push({
    id: allocId(w),
    x: clamp(x + Math.cos(a) * r, b.minX + 8, b.maxX - 8),
    y: clamp(y + Math.sin(a) * r, b.minY + 8, b.maxY - 8),
    ms: A.orbMs
  });
}

/** Los orbes: los recoge el primer jugador en juego que pasa cerca; se apagan a los 6 s. */
function stepOrbs(kit: HealerKitSim, dt: number): void {
  const k = kit.sim;
  if (k.orbs.length === 0) return;
  const players = kit.ctx.world.players;
  k.orbs = k.orbs.filter((o) => {
    o.ms -= dt;
    if (o.ms <= 0) return false;
    const q = players.find((x) => !outOfPlay(x) && dist(x.body.x, x.body.y, o.x, o.y) <= A.orbPickup + x.body.r);
    if (!q) return true;
    healPlayer(kit, q, A.orbHeal);
    emitFx(kit.ctx, { k: 'sparks', x: o.x, y: o.y, color: 0x4ade80, n: 5 });
    return false;
  });
}
