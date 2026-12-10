import { addMana } from '../../../rules/mana';
import { damageEnemy } from '../../enemySim';
import type { SimEnemy } from '../../enemies/types';
import { pointInRects } from '../../physics';
import { outOfPlay, type SimPlayer } from '../../player/playerSim';
import { allocId } from '../../world';
import { dist, emitFx } from '../types';
import { BOLT_STEP, HL, type HealerBolt, type Stance } from './common';
import type { HealerKitSim } from './kit';
import { crossMirror, mirrorAt } from './espejos';
import { chargeUrn, urnAt } from './urna';

const S = HL.staff;

/**
 * Curandero · Clic / J: BÁCULO DUAL (v0.23.0). Un proyectil cada 330 ms con la postura actual:
 *  - Condena ☾: daña al primer enemigo que toca (y al jefe y sus mecanismos). Los aliados no la frenan.
 *  - Gracia ☀: atraviesa a los enemigos y cura al primer aliado herido que toca; el curandero
 *    también se cura un poco. Los aliados con la vida llena no la frenan.
 * Cada disparo guarda su símbolo en las cargas (las últimas 3, para la definitiva).
 * Los dos golpean los mecanismos de las salas de acertijo.
 */
export function staffPrimary(kit: HealerKitSim, angle: number): void {
  const { ctx, player: p, sim } = kit;
  const boss = ctx.boss();
  // Sello 5/5 del Amaru: con la piedra en la mano, el clic la lanza
  if (boss?.carryingStone()) {
    boss.throwStone(p.body.x, p.body.y, angle);
    return;
  }
  if (sim.fireCooldownMs > 0) return;
  sim.fireCooldownMs = S.fireCooldownMs;
  p.state.facingAngle = angle;
  sim.pushCharge(sim.stance);
  emitFx(ctx, { k: 'playerSlash', angle });
  emitFx(ctx, { k: 'sfx', name: 'skillCast' });
  const tipX = p.body.x + Math.cos(angle) * 26;
  const tipY = p.body.y + Math.sin(angle) * 22;
  emitFx(ctx, { k: 'muzzle', x: tipX, y: tipY, color: stanceColor(sim.stance) });
  sim.bolts.push({
    id: allocId(ctx.world),
    x: p.body.x,
    y: p.body.y,
    dirX: Math.cos(angle),
    dirY: Math.sin(angle),
    traveled: 0,
    stance: sim.stance,
    damage: ctx.swordDamage(),
    power: 1,
    mirrored: false
  });
}

export function stanceColor(stance: Stance): number {
  return stance === 'gracia' ? 0xfde047 : 0xa78bfa;
}

/** El aliado (no el curandero) en juego y herido que toca el círculo (x, y, r). */
function allyAt(kit: HealerKitSim, x: number, y: number, r: number): SimPlayer | null {
  for (const q of kit.ctx.world.players) {
    if (q.id === kit.player.id || outOfPlay(q)) continue;
    if (dist(x, y, q.body.x, q.body.y) > q.body.r + r) continue;
    if (kit.env.missingHp?.(q.id) === 0) continue;
    return q;
  }
  return null;
}

/** Cura `amount` a un jugador (sin pasar su máximo) y lo muestra sobre él; devuelve lo curado. */
export function healPlayer(kit: HealerKitSim, target: SimPlayer, amount: number): number {
  const healed = kit.env.healPlayer?.(target.id, amount) ?? 0;
  if (healed > 0) {
    emitFx(kit.ctx, { k: 'floatText', x: target.body.x, y: target.body.y - 34, text: `+${healed}`, color: '#4ade80' });
  }
  return healed;
}

export function stepBolts(kit: HealerKitSim, dt: number): void {
  const sim = kit.sim;
  if (sim.bolts.length === 0) return;
  const { ctx } = kit;
  const world = ctx.world;
  const boss = ctx.boss();
  const bounds = world.room.bounds;
  const survivors: HealerBolt[] = [];
  const spawned: HealerBolt[] = [];

  for (const b of sim.bolts) {
    let alive = true;
    let remaining = (S.boltSpeed * dt) / 1000;
    while (alive && remaining > 0) {
      const step = Math.min(BOLT_STEP, remaining);
      remaining -= step;
      b.x += b.dirX * step;
      b.y += b.dirY * step;
      b.traveled += step;

      const outside = b.x < bounds.minX || b.x > bounds.maxX || b.y < bounds.minY || b.y > bounds.maxY;
      if (b.traveled >= S.range || outside || pointInRects(b.x, b.y, world.room.solids)) {
        emitFx(ctx, { k: 'sparks', x: b.x, y: b.y, color: stanceColor(b.stance), n: 3 });
        alive = false;
        break;
      }

      // v0.23.3: la urna en Tier III absorbe el disparo (lo carga o la hace explotar)
      const urn = urnAt(kit, b);
      if (urn) {
        chargeUrn(kit, urn, b.stance);
        alive = false;
        break;
      }

      // v0.23.1: un espejo de agua lo desvía (abanico o rayo)
      const mirror = mirrorAt(kit, b);
      if (mirror) {
        spawned.push(...crossMirror(kit, b, mirror));
        alive = false;
        break;
      }

      if (b.stance === 'gracia') {
        const ally = allyAt(kit, b.x, b.y, S.boltRadius);
        if (ally) {
          emitFx(ctx, { k: 'sparks', x: b.x, y: b.y, color: 0xfde047, n: 6 });
          if (healPlayer(kit, ally, Math.max(1, Math.round(S.graciaHeal * b.power))) > 0) {
            addMana(ctx.run(), S.manaPerGraciaHeal);
            healPlayer(kit, kit.player, S.selfHeal);
          }
          alive = false;
          break;
        }
      } else {
        let hit: SimEnemy | null = null;
        for (const e of world.enemies) {
          if (e.dead) continue;
          const r = e.body.r + S.boltRadius;
          if (Math.abs(e.body.x - b.x) > r || Math.abs(e.body.y - b.y) > r) continue;
          if (dist(b.x, b.y, e.body.x, e.body.y) <= r) {
            hit = e;
            break;
          }
        }
        if (hit) {
          emitFx(ctx, { k: 'sparks', x: b.x, y: b.y, color: 0xa78bfa, n: 5 });
          damageEnemy(world, hit, b.damage, b.x - b.dirX * 30, b.y - b.dirY * 30, S.knockback);
          addMana(ctx.run(), S.manaPerCondenaHit);
          alive = false;
          break;
        }
        if (boss) {
          const res = boss.projectile(b.x, b.y, S.boltRadius, b.damage);
          if (res.hit) {
            if (res.damaged) addMana(ctx.run(), S.manaPerCondenaHit);
            emitFx(ctx, { k: 'sparks', x: b.x, y: b.y, color: 0xa78bfa, n: 5 });
            alive = false;
            break;
          }
        }
      }

      // Mecanismos de las salas de acertijo (con las dos posturas)
      if (ctx.puzzleHit(b.x, b.y, 4)) {
        emitFx(ctx, { k: 'sparks', x: b.x, y: b.y, color: stanceColor(b.stance), n: 4 });
        alive = false;
        break;
      }
    }
    if (alive) survivors.push(b);
  }
  sim.bolts = spawned.length > 0 ? survivors.concat(spawned) : survivors;
}
