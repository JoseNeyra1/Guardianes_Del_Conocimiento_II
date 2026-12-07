import type { ClassId } from '../../data/classCatalog';
import type { SkillId } from '../../data/skillCatalog';
import type { PlayerCombat } from '../player/PlayerCombat';
import type { PlayerShield } from '../player/PlayerShield';
import type { PlayerState } from '../player/PlayerState';
import type { PlayerHost } from '../player/types';
import type { SkillSystem } from '../SkillSystem';
import type { ClassCtx } from '../../sim/classes/types';

/**
 * v0.9.0: KIT DE CLASE. Todo lo que cambia entre clases (ataque principal, acción secundaria,
 * habilidades y lo que se ve en el HUD) pasa por aquí; PlayScene solo reenvía la entrada.
 * El dash, las pociones, las bombas y el daño recibido son comunes a todas las clases.
 */

/** Lo que el kit recibe de la escena, además del `PlayerHost` de siempre. */
export interface ClassKitHost extends PlayerHost {
  state: PlayerState;
  combat: PlayerCombat;
  shield: PlayerShield;
  skillSystem: SkillSystem;
  /** v0.11.3: contexto de la lógica de la clase en la simulación. */
  classCtx: ClassCtx;
  /** ¿Ese punto choca con una roca o un muro de la sala? */
  isBlocked(x: number, y: number): boolean;
}

/** Movimiento que el kit impone este paso (v0.11.3: lo calcula la simulación). */
export type { PlayerMovement as KitMovement } from '../../sim/player/playerSim';
import type { PlayerMovement as KitMovement } from '../../sim/player/playerSim';

export interface ClassKitHud {
  /** Barra de carga bajo una ranura (0..3); ratio 0..1. */
  charge: { slot: number; ratio: number } | null;
  /** Munición (solo clases con arma de fuego). */
  ammo: { current: number; max: number; reloadRatio: number } | null;
  /** Texto pequeño extra por ranura (p. ej. monedas listas). */
  slotBadges: (string | null)[];
}

export interface ClassKit {
  readonly classId: ClassId;
  /** Ataque principal (clic izquierdo / J). */
  primary(angle: number): void;
  /** Acción secundaria (clic derecho): pulsar y soltar. */
  secondaryDown(): void;
  secondaryUp(): void;
  /** Tecla de habilidad pulsada / soltada. */
  skillDown(id: SkillId): void;
  skillUp(id: SkillId): void;
  /**
   * Una vez por frame, antes de los pasos. `held` dice qué sigue apretado (para soltar cargas si
   * la tecla se soltó con un modal abierto).
   */
  update(held: { secondary: boolean; skills: ReadonlySet<SkillId> }): void;
  /** v0.11.3: un paso fijo de la simulación de la clase. */
  step(dtMs: number): void;
  /** v0.11.3: dibuja lo que dura (proyectiles, cargas, marcas) tras los pasos del frame. */
  render(delta: number): void;
  movement(): KitMovement;
  /** Suelta todo lo que se mantiene (al abrir un modal). */
  cancelHeld(): void;
  /** Limpia proyectiles y efectos al cambiar de sala. */
  clear(): void;
  cooldownRemaining(id: SkillId): number;
  hud(): ClassKitHud;
  /** ¿Se dibuja el arma equipada (espada LPC) sobre el sprite? */
  showsEquippedSword(): boolean;
}
