import { BALANCE } from '../../../data/balanceConfig';
import { SKILL_BY_ID } from '../../../data/skillCatalog';
import { STATUS } from '../../../data/statusCatalog';
import { trySpendMana } from '../../../rules/mana';
import { computeSkillStats } from '../../../rules/skills';
import { bossAlive, cutBossThreads, damageBoss, makeBossVulnerable, pullBoss, stunBoss } from '../../boss/bossSim';
import { damageEnemy, pullEnemyTowards, stunEnemy } from '../../enemySim';
import { circleRectContact } from '../../physics';
import type { PlayerMovement } from '../../player/playerSim';
import type { SimWorld } from '../../world';
import { clamp, emitFx } from '../types';
import type { WarriorKitSim } from './kit';
import type { WarriorSim } from './index';
import { failCast, furyMult, noteWarriorHit, preCheck } from './shared';

const J = BALANCE.warrior.salto;

/**
 * Guerrero · [X] SALTO DEL INTI (definitiva): salta hacia el cursor (hasta su alcance),
 * invulnerable en el aire y por encima de las rocas. Si el punto cae en una roca o fuera de la
 * sala, aterriza en lo libre más cercano, en la misma línea. Al caer:
 *  - rompe las rocas de justo debajo (el punto dulce);
 *  - los de justo debajo no se mueven: más daño, stun largo y vulnerable lo que dure;
 *  - el resto del radio es atraído hacia él: daño, stun corto y vulnerable lo que dure;
 *  - los jefes también (el final recibe la atracción y el daño, pero no se aturde).
 * El daño es el mismo para cada uno (no crece con la cantidad). No deja furia.
 */

/** ¿Está en el aire? */
export function isJumping(k: WarriorSim): boolean {
  return k.saltoAir;
}

/** ¿Un círculo en (x, y) de radio `r` cabe en la sala sin tocar sólidos? */
function fits(world: SimWorld, x: number, y: number, r: number): boolean {
  const b = world.room.bounds;
  if (x - r < b.minX || x + r > b.maxX || y - r < b.minY || y + r > b.maxY) return false;
  const c = { x, y, r };
  return !world.room.solids.some((s) => circleRectContact(c, s)) && !world.room.playerSolids.some((s) => circleRectContact(c, s));
}

/**
 * Punto de caída: hacia `angle`, a la distancia del cursor (entre el mínimo y el alcance). Si no
 * cabe, retrocede por la misma línea hasta lo libre más cercano (sin cruzar a otro lado de un muro).
 */
export function saltoLanding(world: SimWorld, x: number, y: number, r: number, angle: number, dist: number): { x: number; y: number } {
  const cx = Math.cos(angle);
  const cy = Math.sin(angle);
  for (let d = dist; d > 0; d -= 8) {
    const tx = x + cx * d;
    const ty = y + cy * d;
    if (fits(world, tx, ty, r)) return { x: tx, y: ty };
  }
  return { x, y };
}

export function castSalto(kit: WarriorKitSim): void {
  if (!preCheck(kit, 'salto')) return;
  if (kit.ctx.boss()?.carryingStone()) return;
  const run = kit.ctx.run();
  const st = computeSkillStats(run, 'salto');
  if (!trySpendMana(run, st.manaCost)) return failCast(kit, 'mana', 'salto');
  const k = kit.sim;
  const p = kit.player;
  const dist = clamp(kit.aimDist ?? st.range, J.minRange, st.range);
  const to = saltoLanding(kit.env.world(), p.body.x, p.body.y, p.body.r, kit.aim, dist);
  k.saltoAir = true;
  k.saltoMs = J.airMs;
  k.saltoStepMs = 0;
  k.saltoFromX = p.body.x;
  k.saltoFromY = p.body.y;
  k.saltoToX = to.x;
  k.saltoToY = to.y;
  k.saltoDamage = Math.round(st.damage * furyMult(kit));
  k.saltoStunMs = st.durationMs;
  k.saltoTier3 = st.hasTier3;
  k.cooldowns.salto = SKILL_BY_ID.salto.cooldownMs;
  emitFx(kit.ctx, { k: 'skillCast', id: 'salto', tier: st.tier, level: run.level });
  emitFx(kit.ctx, { k: 'sfx', name: 'skillCast' });
}

/** En el aire: avanza hacia el punto de caída de modo que llega justo al acabarse el tiempo. */
export function saltoMovement(kit: WarriorKitSim): PlayerMovement {
  const k = kit.sim;
  const left = (k.saltoMs + k.saltoStepMs) / 1000;
  if (left <= 0) return { mode: 'aire', vx: 0, vy: 0 };
  const b = kit.player.body;
  return { mode: 'aire', vx: (k.saltoToX - b.x) / left, vy: (k.saltoToY - b.y) / left };
}

function land(kit: WarriorKitSim): void {
  const { env, ctx, player: p } = kit;
  const k = kit.sim;
  const world = env.world();
  k.saltoAir = false;
  p.body.x = k.saltoToX;
  p.body.y = k.saltoToY;
  const { x, y } = p.body;
  const base = k.saltoDamage;
  const sweetDamage = Math.round(base * J.sweetDamageMult);

  emitFx(ctx, { k: 'saltoImpact', x, y, radius: J.landRadius, sweetRadius: J.sweetRadius });
  emitFx(ctx, { k: 'sfx', name: 'explosion' });
  emitFx(ctx, { k: 'shake', ms: 220, intensity: 0.012 });

  for (const rock of env.breakRocks?.(x, y, J.sweetRadius) ?? []) {
    emitFx(ctx, { k: 'sparks', x: rock.x, y: rock.y, color: 0x78716c, n: 14 });
  }

  for (const e of world.enemies) {
    if (e.dead) continue;
    const d = Math.hypot(e.body.x - x, e.body.y - y);
    if (d > J.landRadius + e.body.r) continue;
    const sweet = d <= J.sweetRadius + e.body.r;
    noteWarriorHit(kit, e.id);
    if (damageEnemy(world, e, sweet ? sweetDamage : base, x, y, 0)) continue;
    const stunMs = sweet ? k.saltoStunMs : J.pullStunMs;
    stunEnemy(e, stunMs);
    e.status.add(STATUS.vulnerable, stunMs);
    if (!sweet && d > J.pullStopDist) {
      // Atracción: llega cerca del punto de caída mientras dura el empujón (120 ms)
      pullEnemyTowards(e, x, y, (d - J.pullStopDist) / 0.12);
    }
    emitFx(ctx, { k: 'sparks', x: e.body.x, y: e.body.y, color: sweet ? 0xfacc15 : 0xfb923c, n: sweet ? 12 : 7 });
  }

  cutBossThreads(world, x, y, J.landRadius);
  const b = ctx.boss() ? bossAlive(world) : null;
  if (b) {
    const d = Math.hypot(b.body.x - x, b.body.y - y);
    if (d <= J.landRadius + b.body.r) {
      const sweet = d <= J.sweetRadius + b.body.r;
      const stunMs = sweet ? k.saltoStunMs : J.pullStunMs;
      damageBoss(world, sweet ? sweetDamage : base);
      if (!sweet) pullBoss(world, x, y, b.body.r + p.body.r + 8, J.bossPullMax, J.bossPullMs);
      stunBoss(world, stunMs);
      makeBossVulnerable(world, stunMs);
    }
  }
  if (env.roomKind() === 'PUZZLE') env.puzzleSwordHit(x, y, J.sweetRadius);
  // v0.20.2 Tier III (tierra rota): deja grietas que frenan a los enemigos que las pisan
  if (k.saltoTier3) {
    k.cracks.push({ x, y, r: J.tier3CrackRadius, ms: J.tier3CrackMs });
    emitFx(ctx, { k: 'floatText', x, y: y - 50, text: 'Tierra rota', color: '#d6a35c' });
  }
}

/** v0.20.2: las grietas se gastan; los enemigos que están encima quedan lentos (un poco después también). */
export function stepCracks(kit: WarriorKitSim, dt: number): void {
  const k = kit.sim;
  if (k.cracks.length === 0) return;
  const world = kit.env.world();
  for (const c of k.cracks) {
    c.ms -= dt;
    for (const e of world.enemies) {
      if (e.dead || Math.hypot(e.body.x - c.x, e.body.y - c.y) > c.r) continue;
      e.status.add(STATUS.lento, STATUS.lento.durationMs);
    }
  }
  if (k.cracks.some((c) => c.ms <= 0)) k.cracks = k.cracks.filter((c) => c.ms > 0);
}

export function stepSalto(kit: WarriorKitSim, dt: number): void {
  const k = kit.sim;
  if (!k.saltoAir) return;
  if (k.saltoMs <= 0) {
    land(kit);
    return;
  }
  k.saltoStepMs = dt;
  k.saltoMs = Math.max(0, k.saltoMs - dt);
}
