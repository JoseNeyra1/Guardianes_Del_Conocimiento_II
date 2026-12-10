import { BALANCE } from '../data/balanceConfig';
import type { EnemyKind } from '../data/roomTemplates';
import { STATUS } from '../data/statusCatalog';
import { applyHit, type Damageable } from '../rules/applyHit';
import { STATUS_TAG, StatusSet, statusDamageModifiers } from '../rules/status';
import { ENEMY_BEHAVIORS, enemyBoundsOf } from './enemies';
import type { EnemyProjectileOpts, EnemyStepCtx, SimEnemy, SimEnemyBullet } from './enemies/types';
import { emit } from './events';
import { moveBody, separateCircles, type Bounds, type SimGeometry } from './physics';
import { allocId, type SimWorld } from './world';

/**
 * v0.11.1: ENEMIGOS EN LA SIMULACIÓN. Aparición, IA, movimiento con la física propia, daño,
 * aturdido, empujes, muerte y balas enemigas. Todo vive en el `SimWorld`; lo cosmético sale
 * como eventos (`world.events`) y la vista (`EnemySystem`) lo dibuja.
 */

/** Tope de balas enemigas vivas a la vez (como el grupo de Phaser de antes). */
export const MAX_ENEMY_BULLETS = 160;
export const ENEMY_BULLET_RADIUS = 7;
const DEFAULT_BULLET_SPEED = 255;
const SLOWED = BALANCE.status.slowedSpeedMult;

/** v0.20.2 / v0.23.1: el lento más fuerte que tenga el enemigo (1 = ninguno). */
function slowMultOf(e: SimEnemy): number {
  let m = 1;
  if (e.status.has(STATUS_TAG.slowed)) m = Math.min(m, SLOWED);
  if (e.status.has(STATUS_TAG.slowedUrna)) m = Math.min(m, BALANCE.status.urnaSlowSpeedMult);
  if (e.status.has(STATUS_TAG.slowedUrnaStrong)) m = Math.min(m, BALANCE.status.urnaSlowStrongSpeedMult);
  return m;
}
/** Margen de la caja de la sala para el cuerpo (antes `setBoundsRectangle` con 6 px). */
const BODY_BOUNDS_INSET = 6;
/** Las balas mueren al salir de la sala más allá del grosor de los muros. */
const BULLET_BOUNDS_OUTSET = 64;

/** A quién persiguen y a quién le pegan las balas (v0.13.0: cada jugador del grupo). */
export interface EnemyTarget {
  /** El jugador (las balas dicen a quién alcanzaron). */
  id: string;
  x: number;
  y: number;
  /** Radio del cuerpo del jugador para las balas. */
  hitR: number;
  /** En dash: las balas lo atraviesan. */
  dodging: boolean;
}

// ---------------------------------------------------------------- aparición

export function spawnEnemy(world: SimWorld, x: number, y: number, kind: EnemyKind): SimEnemy {
  const beh = ENEMY_BEHAVIORS[kind];
  const eb = enemyBoundsOf(world.room.bounds);
  const sx = Math.min(eb.maxX, Math.max(eb.minX, x));
  const sy = Math.min(eb.maxY, Math.max(eb.minY, y));
  const maxHp = BALANCE.enemies[kind].hp;
  const enemy: SimEnemy = {
    id: allocId(world),
    kind,
    body: { x: sx, y: sy, r: beh.bodyRadius, vx: 0, vy: 0 },
    prevX: sx,
    prevY: sy,
    hp: maxHp,
    maxHp,
    attackCooldownMs: world.rng.combat.int(600, 1200),
    windupMs: 0,
    lungeDirX: 0,
    lungeDirY: 0,
    lungeActiveMs: 0,
    status: new StatusSet(),
    hitThisSwing: false,
    chargeHitDone: false,
    tauntedBy: '',
    dead: false,
    pose: 'walk',
    facingLeft: false
  };
  if (beh.createBrain) enemy.brain = beh.createBrain(world.enemies, world.rng.combat);
  world.enemies.push(enemy);
  emit(world.events, { type: 'enemySpawned', id: enemy.id });
  return enemy;
}

// ---------------------------------------------------------------- balas

export function fireEnemyBullet(world: SimWorld, x: number, y: number, angle: number, opts: EnemyProjectileOpts = {}): SimEnemyBullet | null {
  if (world.enemyBullets.length >= MAX_ENEMY_BULLETS) return null;
  const speed = opts.speed ?? DEFAULT_BULLET_SPEED;
  const b: SimEnemyBullet = {
    id: allocId(world),
    body: { x, y, r: opts.radius ?? ENEMY_BULLET_RADIUS, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed },
    prevX: x,
    prevY: y,
    damage: opts.damage ?? BALANCE.enemies.ranged.bulletDamage,
    look: opts.look ?? 'enemy',
    tint: opts.tint
  };
  world.enemyBullets.push(b);
  return b;
}

/** Destruye balas enemigas dentro de un círculo (Tajo, bombas, qorilazo). Devuelve cuántas. */
export function destroyEnemyBulletsInCircle(world: SimWorld, x: number, y: number, r: number): number {
  const before = world.enemyBullets.length;
  const r2 = r * r;
  world.enemyBullets = world.enemyBullets.filter((b) => {
    const dx = b.body.x - x;
    const dy = b.body.y - y;
    return dx * dx + dy * dy > r2;
  });
  return before - world.enemyBullets.length;
}

// ---------------------------------------------------------------- daño y control

const damageable: Damageable<{ world: SimWorld; enemy: SimEnemy }> = {
  team: 'hostil',
  modifiers: ({ enemy }, _intent, out) => {
    statusDamageModifiers(enemy.status, out);
    ENEMY_BEHAVIORS[enemy.kind].damageModifiers?.(enemy, out);
  },
  receive: ({ world, enemy }, result, intent) =>
    receiveHit(world, enemy, result.finalAmount, intent.fromX ?? enemy.body.x, intent.fromY ?? enemy.body.y, intent.knockback ?? 0)
};
// Un solo sujeto reutilizado: no se reserva memoria por golpe
const subject = { world: null as unknown as SimWorld, enemy: null as unknown as SimEnemy };

/** Golpe del jugador a un enemigo (espada, habilidades, bombas). Devuelve true si lo mató. */
export function damageEnemy(world: SimWorld, enemy: SimEnemy, damage: number, fromX: number, fromY: number, knockback = 290): boolean {
  if (enemy.dead) return false;
  subject.world = world;
  subject.enemy = enemy;
  applyHit(damageable, subject, { amount: damage, sourceTeam: 'jugador', fromX, fromY, knockback });
  return enemy.dead;
}

function receiveHit(world: SimWorld, enemy: SimEnemy, amount: number, fromX: number, fromY: number, knockback: number): void {
  enemy.hp -= amount;
  emit(world.events, { type: 'enemyHit', id: enemy.id });
  if (knockback > 0 && !ENEMY_BEHAVIORS[enemy.kind].ignoresKnockback?.(enemy)) {
    const angle = Math.atan2(enemy.body.y - fromY, enemy.body.x - fromX);
    enemy.body.vx = Math.cos(angle) * knockback;
    enemy.body.vy = Math.sin(angle) * knockback;
    enemy.status.add(STATUS.empujado, 150);
    enemy.windupMs = 0;
  }
  if (enemy.hp <= 0) killEnemy(world, enemy);
}

/** Aturde (sin moverse ni atacar) durante `ms`. Interrumpe embestidas y telegrafías. */
export function stunEnemy(enemy: SimEnemy, ms: number): void {
  enemy.status.add(STATUS.aturdido, ms);
  enemy.windupMs = 0;
  enemy.lungeActiveMs = 0;
  ENEMY_BEHAVIORS[enemy.kind].onStunned?.(enemy);
  enemy.body.vx = 0;
  enemy.body.vy = 0;
}

/** Empuja/atrae al enemigo hacia un punto (velocidad instantánea). `speed` < 0 lo aleja. */
export function pullEnemyTowards(enemy: SimEnemy, x: number, y: number, speed: number): void {
  const a = Math.atan2(y - enemy.body.y, x - enemy.body.x);
  enemy.body.vx = Math.cos(a) * speed;
  enemy.body.vy = Math.sin(a) * speed;
  enemy.status.add(STATUS.empujado, 120);
}

export function setEnemyVelocity(enemy: SimEnemy, vx: number, vy: number): void {
  enemy.body.vx = vx;
  enemy.body.vy = vy;
}

export function killEnemy(world: SimWorld, enemy: SimEnemy): void {
  if (enemy.dead) return;
  enemy.dead = true;
  // Copia nueva a propósito: quien recorre el arreglo anterior no ve el cambio a mitad del bucle.
  world.enemies = world.enemies.filter((e) => e !== enemy);
  emit(world.events, { type: 'enemyKilled', id: enemy.id, kind: enemy.kind, x: enemy.body.x, y: enemy.body.y });
}

/** Retira enemigos y balas sin eventos (al salir de la sala). */
export function clearEnemies(world: SimWorld): void {
  for (const e of world.enemies) e.dead = true;
  world.enemies = [];
  world.enemyBullets = [];
}

// ---------------------------------------------------------------- paso

const enemyBounds: Bounds = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
const bodyGeo: SimGeometry = { bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0 }, solids: [] };
const bulletGeo: SimGeometry = { bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0 }, solids: [] };
const seenKinds = new Set<EnemyKind>();

function makeCtx(): EnemyStepCtx & { world: SimWorld; forcedTarget: string } {
  const ctx = {
    world: null as unknown as SimWorld,
    dist: 0,
    angleToPlayer: 0,
    dtMs: 0,
    playerX: 0,
    playerY: 0,
    bounds: enemyBounds,
    rng: null as unknown as EnemyStepCtx['rng'],
    /** v0.18.2: provocado, el golpe es para quien lo provocó (si no, para el más cercano). */
    forcedTarget: '',
    strike(e: SimEnemy, damage: number) {
      emit(ctx.world.events, { type: 'enemyStrike', id: e.id, damage, fromX: e.body.x, fromY: e.body.y, playerId: ctx.forcedTarget || undefined });
    },
    fire(e: SimEnemy, angle: number, opts?: EnemyProjectileOpts) {
      fireEnemyBullet(ctx.world, e.body.x, e.body.y, angle, opts);
    },
    cue(e: SimEnemy, cue: 'howl' | 'caw' | 'crash') {
      emit(ctx.world.events, { type: 'enemyCue', id: e.id, cue });
    }
  };
  return ctx;
}
const ctx = makeCtx();

/** El jugador más cercano al punto (v0.13.0: cada enemigo persigue al suyo). */
function nearestTarget(targets: readonly EnemyTarget[], x: number, y: number): EnemyTarget {
  let best = targets[0];
  let bestD = Infinity;
  for (const t of targets) {
    const d = (t.x - x) * (t.x - x) + (t.y - y) * (t.y - y);
    if (d < bestD) {
      bestD = d;
      best = t;
    }
  }
  return best;
}

/**
 * v0.18.2: provoca a un enemigo `ms`: persigue y golpea a `playerId` (también los de distancia).
 */
export function tauntEnemy(enemy: SimEnemy, playerId: string, ms: number): void {
  enemy.status.add(STATUS.provocado, ms);
  enemy.tauntedBy = playerId;
}

/** El objetivo del enemigo: quien lo provocó (si sigue en pie) o el jugador más cercano. */
function targetOf(e: SimEnemy, targets: readonly EnemyTarget[]): EnemyTarget {
  if (e.tauntedBy && e.status.has(STATUS_TAG.taunted)) {
    for (const t of targets) if (t.id === e.tauntedBy) return t;
  }
  return nearestTarget(targets, e.body.x, e.body.y);
}

/** Sin nadie a quien perseguir (todos caídos): miran al centro de la sala. */
const NOBODY: EnemyTarget = { id: '', x: 0, y: 0, hitR: 0, dodging: true };

/**
 * Avanza enemigos y balas enemigas un paso de `dtMs`. v0.13.0: con varios jugadores, cada
 * enemigo persigue y golpea al más cercano, y las balas alcanzan a cualquiera.
 */
export function stepEnemies(world: SimWorld, targets: readonly EnemyTarget[], dtMs: number): void {
  const room = world.room.bounds;
  enemyBoundsOf(room, enemyBounds);
  bodyGeo.bounds.minX = room.minX + BODY_BOUNDS_INSET;
  bodyGeo.bounds.minY = room.minY + BODY_BOUNDS_INSET;
  bodyGeo.bounds.maxX = room.maxX - BODY_BOUNDS_INSET;
  bodyGeo.bounds.maxY = room.maxY - BODY_BOUNDS_INSET;
  bodyGeo.solids = world.room.solids;

  ctx.world = world;
  ctx.dtMs = dtMs;
  ctx.rng = world.rng.combat;
  if (targets.length === 0) {
    NOBODY.x = (room.minX + room.maxX) / 2;
    NOBODY.y = (room.minY + room.maxY) / 2;
  }

  // killEnemy() reemplaza world.enemies: `list` no cambia bajo el bucle.
  const list = world.enemies;
  const count = list.length;

  // Preparación por tipo, una vez por paso (p. ej. la manada de lobos)
  seenKinds.clear();
  for (let i = 0; i < count; i++) {
    const kind = list[i].kind;
    if (seenKinds.has(kind)) continue;
    seenKinds.add(kind);
    ENEMY_BEHAVIORS[kind].prepareStep?.(list);
  }

  for (let i = 0; i < count; i++) {
    const e = list[i];
    if (e.dead) continue;
    const beh = ENEMY_BEHAVIORS[e.kind];
    const body = e.body;
    e.prevX = body.x;
    e.prevY = body.y;
    const target = targets.length > 0 ? targetOf(e, targets) : NOBODY;
    ctx.forcedTarget = target.id !== '' && target.id === e.tauntedBy && e.status.has(STATUS_TAG.taunted) ? target.id : '';
    ctx.playerX = target.x;
    ctx.playerY = target.y;
    const dx = target.x - body.x;
    const dy = target.y - body.y;

    // Se mira el estado ANTES de avanzar el tiempo
    const stunned = e.status.has(STATUS_TAG.stunned);
    const pushed = e.status.has(STATUS_TAG.knockback);
    if (e.status.size > 0) e.status.tick(dtMs);
    if (stunned) {
      if (!pushed) {
        body.vx = 0;
        body.vy = 0;
      }
    } else if (!pushed) {
      ctx.dist = Math.sqrt(dx * dx + dy * dy);
      ctx.angleToPlayer = Math.atan2(dy, dx);
      beh.update(e, ctx);
    }
    if (!beh.locksFacing?.(e)) e.facingLeft = target.x < body.x;

    // v0.20.2: lento (grietas del Salto Tier III): avanza al 60 % sin tocar la velocidad que eligió
    const slow = !stunned && e.status.size > 0 ? slowMultOf(e) : 1;
    if (slow !== 1) {
      body.vx *= slow;
      body.vy *= slow;
    }
    const res = moveBody(body, dtMs, bodyGeo);
    if (slow !== 1) {
      body.vx /= slow;
      body.vy /= slow;
    }

    // Garantía dura de confinamiento dentro de las 4 paredes del cuarto
    let hitWall = false;
    if (body.x < enemyBounds.minX) {
      body.x = enemyBounds.minX;
      if (body.vx < 0) body.vx = 0;
      hitWall = true;
    } else if (body.x > enemyBounds.maxX) {
      body.x = enemyBounds.maxX;
      if (body.vx > 0) body.vx = 0;
      hitWall = true;
    }
    if (body.y < enemyBounds.minY) {
      body.y = enemyBounds.minY;
      if (body.vy < 0) body.vy = 0;
      hitWall = true;
    } else if (body.y > enemyBounds.maxY) {
      body.y = enemyBounds.maxY;
      if (body.vy > 0) body.vy = 0;
      hitWall = true;
    }
    // Reacción propia al chocar (el lobo que se estrella embistiendo queda aturdido)
    if (beh.onCollision?.(e, hitWall || res.hitSolid || res.hitBounds)) ctx.cue(e, 'crash');
  }

  // Los enemigos no se enciman entre ellos
  const alive = world.enemies;
  for (let i = 0; i < alive.length; i++) {
    for (let j = i + 1; j < alive.length; j++) separateCircles(alive[i].body, alive[j].body);
  }

  stepEnemyBullets(world, targets, dtMs);
}

function stepEnemyBullets(world: SimWorld, targets: readonly EnemyTarget[], dtMs: number): void {
  const bullets = world.enemyBullets;
  if (bullets.length === 0) return;
  const room = world.room.bounds;
  bulletGeo.bounds.minX = room.minX - BULLET_BOUNDS_OUTSET;
  bulletGeo.bounds.minY = room.minY - BULLET_BOUNDS_OUTSET;
  bulletGeo.bounds.maxX = room.maxX + BULLET_BOUNDS_OUTSET;
  bulletGeo.bounds.maxY = room.maxY + BULLET_BOUNDS_OUTSET;
  bulletGeo.solids = world.room.solids;

  let w = 0;
  for (let i = 0; i < bullets.length; i++) {
    const b = bullets[i];
    b.prevX = b.body.x;
    b.prevY = b.body.y;
    // Origen aproximado del disparo (para el arco del escudo): detrás de la bala según su velocidad
    const vx = b.body.vx;
    const vy = b.body.vy;
    const res = moveBody(b.body, dtMs, bulletGeo);
    if (res.hitSolid || res.hitBounds) continue;
    let hit = false;
    for (const target of targets) {
      if (target.dodging) continue;
      const dx = b.body.x - target.x;
      const dy = b.body.y - target.y;
      const rr = b.body.r + target.hitR;
      if (dx * dx + dy * dy <= rr * rr) {
        emit(world.events, { type: 'bulletHitPlayer', playerId: target.id, damage: b.damage, fromX: b.body.x - vx, fromY: b.body.y - vy });
        hit = true;
        break;
      }
    }
    if (!hit) bullets[w++] = b;
  }
  bullets.length = w;
}
