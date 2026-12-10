import type { ClassId } from '../../data/classCatalog';
import type { SkillId } from '../../data/skillCatalog';
import type { PlayerShield } from '../player/PlayerShield';
import type { PlayerState } from '../player/PlayerState';
import type { PlayerHost } from '../player/types';
import type { PlayerKitSim } from '../../sim/player/playerKit';

/**
 * v0.9.0: KIT DE CLASE. Todo lo que cambia entre clases (ataque principal, acción secundaria,
 * habilidades y lo que se ve en el HUD) pasa por aquí.
 * v0.12.5: la lógica es del kit de la partida (`sim/player/playerKit.ts`), que recibe los
 * comandos en cada paso; este kit es su VISTA: dibuja proyectiles, cargas y marcas y arma el HUD.
 */

/** Lo que el kit recibe de la escena, además del `PlayerHost` de siempre. */
export interface ClassKitHost extends PlayerHost {
  state: PlayerState;
  shield: PlayerShield;
  /** El kit de la partida para este jugador (lo que se dibuja). */
  simKit: PlayerKitSim;
}

/** Movimiento que el kit impone este paso (v0.11.3: lo calcula la simulación). */
export type { PlayerMovement as KitMovement } from '../../sim/player/playerSim';

export interface ClassKitHud {
  /** Barra de carga bajo una ranura (0..3); ratio 0..1. */
  charge: { slot: number; ratio: number } | null;
  /** Munición (solo clases con arma de fuego). */
  ammo: { current: number; max: number; reloadRatio: number } | null;
  /** Texto pequeño extra por ranura (p. ej. monedas listas). */
  slotBadges: (string | null)[];
  /** v0.23.0: visor de cargas del curandero: su postura y sus últimos disparos (el más nuevo al final). */
  charges?: HudCharges | null;
}

export interface HudCharges {
  stance: 'gracia' | 'condena';
  slots: ('gracia' | 'condena')[];
  max: number;
}

export interface ClassKit {
  readonly classId: ClassId;
  /** Dibuja lo que dura (proyectiles, cargas, marcas) tras los pasos del frame. */
  render(delta: number): void;
  /** Borra el dibujo al cambiar de sala (la partida ya limpió la simulación). */
  clear(): void;
  cooldownRemaining(id: SkillId): number;
  hud(): ClassKitHud;
  /** ¿Se dibuja el arma equipada (espada LPC) sobre el sprite? */
  showsEquippedSword(): boolean;
}
