import { BALANCE } from '../../data/balanceConfig';
import type { ClassId } from '../../data/classCatalog';
import type { SkillId } from '../../data/skillCatalog';
import { gainManaOnSwordHit } from '../../rules/mana';
import type { RunState } from '../../rules/runState';
import type { PlayerStats } from '../../rules/stats';
import {
  bossAlive,
  bossCarryingStone,
  bossOverlaps,
  bossProjectile,
  bossSwordArc,
  bossThrowStone,
  damageBoss,
  resetBossSwing
} from '../boss/bossSim';
import { GunslingerSim } from '../classes/gunslinger';
import { KnightSim } from '../classes/knight';
import { emitFx, wrapAngle, type BossPort, type ClassCtx } from '../classes/types';
import { destroyEnemyBulletsInCircle } from '../enemySim';
import type { SimWorld } from '../world';
import type { PlayerMovement, SimPlayer } from './playerSim';
import { swordSwing } from './swordSwing';

/**
 * v0.12.5: EL KIT DE CLASE EN LA SIMULACIÓN. Lo que antes repartían `KnightKit`, `PlayerCombat`,
 * `PlayerShield` y `GunslingerKit` en el navegador (combo de espada, escudo, habilidades, revólver,
 * qorilazo) vive aquí, igual en el navegador y en el servidor. El navegador solo lo dibuja.
 */

/** Lo que el kit necesita de la partida (sin importar `match.ts`: evita el ciclo). */
export interface KitEnv {
  world(): SimWorld;
  run(): RunState;
  stats(): PlayerStats;
  /** Tipo de la sala activa (null en el campamento). */
  roomKind(): string | null;
  /** Golpe a los mecanismos del acertijo de la sala; true si chocó con uno. */
  puzzleSwordHit(x: number, y: number, r: number): boolean;
}

export interface PlayerKitSim {
  readonly classId: ClassId;
  /** Ángulo de apuntado del comando del paso (lo usan las habilidades). */
  aim: number;
  primary(angle: number): void;
  secondaryDown(): void;
  secondaryUp(): void;
  skillDown(id: SkillId): void;
  skillUp(id: SkillId): void;
  /** Lo que sigue apretado: suelta cargas y baja el escudo si la tecla ya no está. */
  reconcile(held: { secondary: boolean; skills: ReadonlySet<SkillId> }): void;
  step(dtMs: number): void;
  movement(): PlayerMovement;
  isInvulnerable(): boolean;
  /** Suelta todo lo que se mantiene (al abrir un panel). */
  cancelHeld(): void;
  /** Limpia proyectiles y efectos al cambiar de sala. */
  clear(): void;
  cooldownRemaining(id: SkillId): number;
  /** % de daño bloqueado según el origen del golpe (0 sin escudo o fuera del arco). */
  blockFor(srcX?: number, srcY?: number): { pct: number; perfect: boolean };
}

/** El jefe visto por las habilidades (solo en su sala). */
function bossPort(world: () => SimWorld): BossPort {
  return {
    alive: () => Boolean(bossAlive(world())),
    overlaps: (x, y, r) => bossOverlaps(world(), x, y, r),
    damage: (amount) => {
      damageBoss(world(), amount);
    },
    position: () => {
      const b = bossAlive(world());
      return b ? { x: b.body.x, y: b.body.y } : null;
    },
    hp: () => {
      const b = world().boss;
      return b ? { hp: b.state.hp, maxHp: b.state.maxHp } : null;
    },
    destroyBulletsInCircle: (x, y, r) => destroyEnemyBulletsInCircle(world(), x, y, r),
    carryingStone: () => bossCarryingStone(world()),
    throwStone: (x, y, a) => bossThrowStone(world(), x, y, a),
    projectile: (x, y, r, damage) => {
      const before = world().boss?.state.hp ?? 0;
      const hit = bossProjectile(world(), x, y, r, damage);
      return { hit, damaged: hit && (world().boss?.state.hp ?? 0) < before };
    }
  };
}

/** Contexto de las habilidades a partir de la partida (el mundo cambia al bajar de piso). */
export function kitClassCtx(env: KitEnv, player: SimPlayer, aim: () => number): ClassCtx {
  const boss = bossPort(() => env.world());
  return {
    get world() {
      return env.world();
    },
    player,
    run: () => env.run(),
    aim,
    swordDamage: () => env.stats().swordDamage,
    boss: () => (env.roomKind() === 'BOSS' ? boss : null),
    puzzleHit: (x, y, r) => env.roomKind() === 'PUZZLE' && env.puzzleSwordHit(x, y, r)
  };
}

/** Caballero: combo de espada, escudo (clic derecho) y Embiste · Sierra · Tajo · Juicio. */
export class KnightKitSim implements PlayerKitSim {
  readonly classId = 'caballero' as const;
  aim = 0;
  readonly sim: KnightSim;
  private readonly ctx: ClassCtx;

  constructor(
    private readonly env: KitEnv,
    private readonly player: SimPlayer
  ) {
    this.ctx = kitClassCtx(env, player, () => this.aim);
    this.sim = new KnightSim(this.ctx);
  }

  get shieldHeld(): boolean {
    return this.player.state.shieldHeld;
  }

  /** Tajo de espada (combo de 3); con la piedra del Amaru en la mano, la lanza. */
  primary(angle: number): void {
    const { env, player: p, ctx } = this;
    const boss = ctx.boss();
    if (boss?.carryingStone()) {
      boss.throwStone(p.body.x, p.body.y, angle);
      return;
    }
    if (p.state.attackCooldownMs > 0) return;
    // Sin arma (Sierra lanzada), con escudo levantado o durante una habilidad no hay ataque básico
    if (this.sim.isSwordAway() || this.shieldHeld || this.sim.isLockingMovement()) return;
    const world = env.world();
    const stats = env.stats();
    const swing = swordSwing(world, p, env.run(), angle, stats.swordDamage);
    if (!swing) return;
    emitFx(ctx, { k: 'playerSlash', angle });
    emitFx(ctx, { k: 'sfx', name: 'swordSlash' });
    emitFx(ctx, { k: 'swordArc', angle, radius: swing.radius, arcHalf: swing.arcHalf, finisher: swing.isFinisher });
    if (env.roomKind() === 'BOSS') resetBossSwing(world);

    // Atributo Tier III de la espada maestra: el golpe final lanza una onda corta
    if (swing.isFinisher && stats.attributes.includes('ONDA_FINAL')) {
      this.sim.spawnWave(p.body.x, p.body.y, angle, {
        damage: Math.round(stats.swordDamage * 0.8),
        range: 260,
        speed: 640,
        pierce: true,
        destroyBullets: false,
        stunMs: 0,
        scale: 0.7
      });
    }
    // Los enemigos ya recibieron el golpe en `swordSwing`: aquí sus chispas
    for (const e of swing.hits) emitFx(ctx, { k: 'sparks', x: e.body.x, y: e.body.y, color: 0xfef08a, n: 6 });
    if (env.roomKind() === 'PUZZLE') env.puzzleSwordHit(swing.hitX, swing.hitY, 46);
    if (env.roomKind() === 'BOSS') {
      const hpBefore = world.boss?.state.hp ?? 0;
      bossSwordArc(world, swing.hitX, swing.hitY, swing.radius * 0.75, swing.damage);
      if ((world.boss?.state.hp ?? 0) < hpBefore) gainManaOnSwordHit(env.run());
    }
  }

  secondaryDown(): void {
    const st = this.player.state;
    if (!this.env.stats().shield || st.shieldHeld || this.sim.isLockingMovement()) return;
    st.shieldHeld = true;
    st.shieldRaisedAt = this.env.world().timeMs;
  }

  secondaryUp(): void {
    this.player.state.shieldHeld = false;
  }

  skillDown(id: SkillId): void {
    if (id === 'tajo') this.secondaryUp();
    this.sim.tryCast(id);
  }

  skillUp(id: SkillId): void {
    if (id === 'tajo') this.sim.releaseTajo();
  }

  reconcile(held: { secondary: boolean; skills: ReadonlySet<SkillId> }): void {
    if (!held.skills.has('tajo') && this.sim.tajoCharging) this.sim.releaseTajo();
    if (this.shieldHeld && !held.secondary) this.secondaryUp();
  }

  step(dtMs: number): void {
    this.sim.step(dtMs);
  }

  movement(): PlayerMovement {
    return this.sim.movement(this.shieldHeld ? BALANCE.shield.moveSpeedFactor : 1);
  }

  isInvulnerable(): boolean {
    return this.sim.isInvulnerable();
  }

  cancelHeld(): void {
    this.secondaryUp();
  }

  clear(): void {
    this.sim.clear();
    this.secondaryUp();
  }

  cooldownRemaining(id: SkillId): number {
    return this.sim.cooldownRemaining(id);
  }

  /** ¿Sigue en la ventana del bloqueo perfecto? */
  isPerfectWindow(): boolean {
    return this.env.world().timeMs - this.player.state.shieldRaisedAt <= BALANCE.shield.perfectWindowMs;
  }

  blockFor(srcX?: number, srcY?: number): { pct: number; perfect: boolean } {
    const shield = this.env.stats().shield;
    if (!this.shieldHeld || !shield || srcX === undefined || srcY === undefined) return { pct: 0, perfect: false };
    const p = this.player.body;
    const toSrc = Math.atan2(srcY - p.y, srcX - p.x);
    const diff = Math.abs(wrapAngle(toSrc - this.aim));
    if (diff > ((shield.arcDeg / 2) * Math.PI) / 180) return { pct: 0, perfect: false };
    const perfect = this.isPerfectWindow();
    return { pct: perfect ? 100 : shield.blockPct, perfect };
  }
}

/** Pistolero: revólver, qorilazo y Full shot · Fanning · Coin shot · Dead Eye. */
export class GunslingerKitSim implements PlayerKitSim {
  readonly classId = 'pistolero' as const;
  aim = 0;
  readonly sim: GunslingerSim;

  constructor(env: KitEnv, player: SimPlayer) {
    this.sim = new GunslingerSim(kitClassCtx(env, player, () => this.aim));
  }

  primary(angle: number): void {
    this.sim.primary(angle);
  }

  secondaryDown(): void {
    this.sim.secondaryDown();
  }

  secondaryUp(): void {
    // El latigazo es instantáneo: no hay nada que soltar
  }

  skillDown(id: SkillId): void {
    this.sim.skillDown(id);
  }

  skillUp(id: SkillId): void {
    this.sim.skillUp(id);
  }

  reconcile(held: { secondary: boolean; skills: ReadonlySet<SkillId> }): void {
    this.sim.reconcileHeld(held.skills);
  }

  step(dtMs: number): void {
    this.sim.step(dtMs);
  }

  movement(): PlayerMovement {
    return this.sim.movement();
  }

  isInvulnerable(): boolean {
    return false;
  }

  cancelHeld(): void {
    this.sim.cancelHeld();
  }

  clear(): void {
    this.sim.clear();
  }

  cooldownRemaining(id: SkillId): number {
    return this.sim.cooldownRemaining(id);
  }

  blockFor(): { pct: number; perfect: boolean } {
    return { pct: 0, perfect: false };
  }
}

const KIT_FACTORIES: Record<ClassId, (env: KitEnv, p: SimPlayer) => PlayerKitSim> = {
  caballero: (env, p) => new KnightKitSim(env, p),
  pistolero: (env, p) => new GunslingerKitSim(env, p)
};

export function createPlayerKit(classId: ClassId, env: KitEnv, p: SimPlayer): PlayerKitSim {
  return KIT_FACTORIES[classId](env, p);
}
