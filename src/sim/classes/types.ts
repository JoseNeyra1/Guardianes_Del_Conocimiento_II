import type { RunState } from '../../rules/runState';
import type { SkillId } from '../../data/skillCatalog';
import type { SimPlayer } from '../player/playerSim';
import type { SimWorld } from '../world';

/**
 * v0.11.3: lo que la lógica de una clase (caballero, pistolero) necesita de afuera.
 * El jefe y los acertijos siguen en Phaser hasta las fases 5 y 6: se ven a través de
 * `BossPort` y `puzzleHit`. En Node (tests, servidor) se pasan versiones simples.
 */
export interface BossPort {
  /** ¿Hay un jefe vivo al que se le pueda pegar? */
  alive(): boolean;
  /** ¿El círculo (x, y, r) toca el cuerpo del jefe? */
  overlaps(x: number, y: number, r: number): boolean;
  /** Daño directo (respeta los escudos y umbrales del jefe). */
  damage(amount: number): void;
  position(): { x: number; y: number } | null;
  hp(): { hp: number; maxHp: number } | null;
  /** v0.24.2: multiplicador del daño que recibe ahora (fase vulnerable, estados). 1 si no hay. */
  damageMult?(): number;
  destroyBulletsInCircle(x: number, y: number, r: number): number;
  /** Sello 5/5 del Amaru: el jugador lleva la piedra. */
  carryingStone(): boolean;
  throwStone(x: number, y: number, angle: number): void;
  /** Una bala del jugador: golpea tótems, sellos, orbes o al jefe. `hit` = la bala se detiene. */
  projectile(x: number, y: number, r: number, damage: number): { hit: boolean; damaged: boolean };
}

export interface ClassCtx {
  world: SimWorld;
  player: SimPlayer;
  run(): RunState;
  /** Ángulo de apuntado del comando actual. */
  aim(): number;
  /** Daño del ataque básico (estadísticas del jugador). */
  swordDamage(): number;
  /** El jefe, solo en su sala. */
  boss(): BossPort | null;
  /** Mecanismos de las salas de acertijo; true si el golpe chocó con uno. */
  puzzleHit(x: number, y: number, r: number): boolean;
}

export type SfxName =
  | 'swordSlash'
  | 'puzzleStepOk'
  | 'skillCast'
  | 'skillCharge'
  | 'noMana'
  | 'explosion'
  | 'coin'
  | 'gunShot'
  | 'reload'
  | 'lasso'
  | 'ricochet';

/**
 * Efectos cosméticos de las clases: el cliente los dibuja y los hace sonar. Datos planos
 * (viajarán por la red en la 0.12). Lo que dura (sierra, ondas, balas, monedas, cuerda,
 * cargas, marcas) no es un efecto: la vista lo dibuja leyendo el estado.
 */
export type ClassFx =
  | { k: 'sparks'; x: number; y: number; color: number; n: number }
  | { k: 'sfx'; name: SfxName }
  | { k: 'toast'; msg: string }
  | { k: 'shake'; ms: number; intensity: number }
  | { k: 'flash'; ms: number; r: number; g: number; b: number }
  /** Anillo que crece y se apaga. */
  | { k: 'ring'; x: number; y: number; radius: number; color: number; alpha: number; scale: number; ms: number }
  /** Línea que se apaga (trazadora del Dead Eye). */
  | { k: 'line'; x0: number; y0: number; x1: number; y1: number; width: number; color: number; ms: number }
  /** Estela del embiste (la vista decide cuántas). */
  | { k: 'ghost'; color: number }
  /** Estocada del Embiste Tier III (la vista le da un ángulo cercano al azar). */
  | { k: 'stab'; angle: number; range: number; halfArc: number }
  /** Corte del Juicio (ángulo al azar en la vista). */
  | { k: 'juicioSlash'; x: number; y: number; radius: number }
  | { k: 'muzzle'; x: number; y: number; color: number }
  /** Animación de ataque del sprite hacia `angle`. */
  | { k: 'playerSlash'; angle: number }
  /** v0.12.5: arco del tajo de espada alrededor del jugador (combo; el final es dorado). */
  | { k: 'swordArc'; angle: number; radius: number; arcHalf: number; finisher: boolean }
  /** v0.18.0: barrido del champi de derecha a izquierda; la cabeza del mazo (desde `sweetFrom`) brilla. */
  | { k: 'maceArc'; angle: number; radius: number; arcHalf: number; sweetFrom: number }
  /** v0.18.1: grietas del mazazo en línea desde (x, y); la cabeza del mazo empieza en `sweetFrom`. */
  | { k: 'slamCrack'; x: number; y: number; angle: number; length: number; width: number; sweetFrom: number }
  /** v0.18.3: el giro del champi alrededor de (x, y); el borde (desde `sweetFrom`) brilla. */
  | { k: 'maceSpin'; x: number; y: number; radius: number; sweetFrom: number }
  /** v0.18.4: la onda del Castigo, un trapecio desde (x, y) hacia `angle`. */
  | { k: 'castigoWave'; x: number; y: number; angle: number; length: number; nearWidth: number; farWidth: number }
  /** v0.18.5: la caída del Salto en (x, y): onda del radio de atracción y el punto dulce. */
  | { k: 'saltoImpact'; x: number; y: number; radius: number; sweetRadius: number }
  | { k: 'floatText'; x: number; y: number; text: string; color: string }
  | { k: 'skillCast'; id: SkillId; tier: number; level: number; charge?: number };

/** Movimiento que la clase impone este paso (lo consume `stepPlayer`). */
export type { PlayerMovement as ClassMovement } from '../player/playerSim';

export function emitFx(ctx: ClassCtx, fx: ClassFx): void {
  ctx.world.events.push({ type: 'classFx', by: ctx.player.id, fx });
}

export function dist(x1: number, y1: number, x2: number, y2: number): number {
  return Math.hypot(x2 - x1, y2 - y1);
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function wrapAngle(a: number): number {
  let r = (a + Math.PI) % (Math.PI * 2);
  if (r < 0) r += Math.PI * 2;
  return r - Math.PI;
}
