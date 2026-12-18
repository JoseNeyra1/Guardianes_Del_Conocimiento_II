import type { ClassId } from '../../data/classCatalog';
import type { SkillId } from '../../data/skillCatalog';
import type { RunState } from '../../rules/runState';
import type { PlayerStats } from '../../rules/stats';
import { bossAlive, bossCarryingStone, bossOverlaps, bossProjectile, bossThrowStone, damageBoss, bossDamageMult } from '../boss/bossSim';
import type { BossPort, ClassCtx } from '../classes/types';
import { destroyEnemyBulletsInCircle } from '../enemySim';
import type { SimWorld } from '../world';
import type { PlayerMovement, SimPlayer } from './playerSim';

/**
 * v0.12.5: EL KIT DE CLASE EN LA SIMULACIÓN. Lo que antes repartían `KnightKit`, `PlayerCombat`,
 * `PlayerShield` y `GunslingerKit` en el navegador (combo de espada, escudo, habilidades, revólver,
 * qorilazo) vive aquí, igual en el navegador y en el servidor. El navegador solo lo dibuja.
 *
 * v0.14.5: aquí queda lo común a todas las clases (`KitEnv`, `PlayerKitSim`, el contexto de las
 * habilidades). Cada kit vive en la carpeta de su clase (`classes/knight/kit.ts`,
 * `classes/gunslinger/kit.ts`) y se crea por el registro `SIM_CLASSES` (`classes/registry.ts`).
 */

/**
 * v0.19.0: lo que le hace a la clase un golpe que le quita vida. 'interrumpido': cortó lo que cargaba
 * o canalizaba; 'armadura': lo aguantó con armadura de casteo; null: no hacía nada que se corte.
 */
export type HitInterrupt = 'interrumpido' | 'armadura' | null;

/** Lo que el kit necesita de la partida (sin importar `match.ts`: evita el ciclo). */
export interface KitEnv {
  world(): SimWorld;
  run(): RunState;
  stats(): PlayerStats;
  /** Tipo de la sala activa (null en el campamento). */
  roomKind(): string | null;
  /** Golpe a los mecanismos del acertijo de la sala; true si chocó con uno. */
  puzzleSwordHit(x: number, y: number, r: number): boolean;
  /** v0.18.5: rompe las rocas de la sala cerca de (x, y); devuelve los centros de las que rompió. */
  breakRocks?(x: number, y: number, r: number): { x: number; y: number }[];
  /** v0.23.0: cura a un jugador de la partida (sin pasar su máximo; nada si está caído); devuelve lo curado. */
  healPlayer?(id: string, amount: number): number;
  /** v0.23.0: la vida que le falta a un jugador (0 con la vida llena o si no está). */
  missingHp?(id: string): number;
  /** v0.23.1: da maná a un jugador de la partida (sin pasar su máximo; nada si está caído); devuelve lo dado. */
  giveMana?(id: string, amount: number): number;
}

export interface PlayerKitSim {
  readonly classId: ClassId;
  /** Estado de la clase (lo que dibuja la vista). Viaja según la declaración `net` de su clase. */
  readonly sim: object;
  /** Ángulo de apuntado del comando del paso (lo usan las habilidades). */
  aim: number;
  /** v0.18.5: distancia al cursor del comando del paso (sin ella: el alcance máximo). */
  aimDist?: number;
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
  /**
   * v0.16.3: le llegó un golpe hostil, aunque no le quite vida (inmune o con vida infinita): sigue
   * en combate. El pistolero corta su recarga pasiva (Mostazero).
   */
  onHostileHit?(): void;
  /**
   * v0.19.0: un golpe le quitó vida (y no lo dejó caído). Corta cargas y canalizaciones, salvo que
   * la clase tenga armadura de casteo en ese momento.
   */
  onDamaged?(): HitInterrupt;
}

/** El jefe visto por las habilidades (solo en su sala). */
function bossPort(world: () => SimWorld, playerId: () => string): BossPort {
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
    damageMult: () => bossDamageMult(world()),
    destroyBulletsInCircle: (x, y, r) => destroyEnemyBulletsInCircle(world(), x, y, r),
    carryingStone: () => bossCarryingStone(world(), playerId()),
    throwStone: (x, y, a) => bossThrowStone(world(), playerId(), x, y, a),
    projectile: (x, y, r, damage) => {
      const before = world().boss?.state.hp ?? 0;
      const hit = bossProjectile(world(), x, y, r, damage);
      return { hit, damaged: hit && (world().boss?.state.hp ?? 0) < before };
    }
  };
}

/** Contexto de las habilidades a partir de la partida (el mundo cambia al bajar de piso). */
export function kitClassCtx(env: KitEnv, player: SimPlayer, aim: () => number): ClassCtx {
  const boss = bossPort(() => env.world(), () => player.id);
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
