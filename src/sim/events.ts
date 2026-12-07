import type { EnemyKind } from '../data/roomTemplates';
import type { PickupKind } from './pickups';
import type { ClassFx } from './classes/types';
import type { RoomFx } from './room/puzzle';
import type { BossFx } from './boss/types';
import type { RoomUse } from './room/roomUse';
import type { Direction } from '../rules/dungeonGenerator';

/**
 * v0.11.1: EVENTOS DE JUEGO que emite la simulación. Son datos planos (viajarán por la red en
 * la 0.12): el cliente los convierte en sonido, partículas, destellos y sacudidas de cámara.
 */
export type SimEvent =
  | { type: 'enemySpawned'; id: number }
  | { type: 'enemyHit'; id: number }
  | { type: 'enemyKilled'; id: number; kind: EnemyKind; x: number; y: number }
  /** Golpe de contacto de un enemigo al jugador (el jugador decide si bloquea). */
  | { type: 'enemyStrike'; id: number; damage: number; fromX: number; fromY: number }
  /** Una bala enemiga alcanzó al jugador. `from` es un punto detrás de la bala (arco del escudo). */
  | { type: 'bulletHitPlayer'; damage: number; fromX: number; fromY: number }
  /** Señales cosméticas: aullido del lobo, graznido del cuervo, lobo estrellado. */
  | { type: 'enemyCue'; id: number; cue: 'howl' | 'caw' | 'crash' }
  /** v0.11.2: el jugador empezó un dash (sonido, chispas y estela). */
  | { type: 'playerDashed'; id: string; x: number; y: number }
  /** v0.11.2: un jugador recogió oro o maná. */
  | { type: 'pickupCollected'; id: number; playerId: string; kind: PickupKind; amount: number; x: number; y: number }
  /** v0.11.3: efecto cosmético de una habilidad o arma de clase. */
  | { type: 'classFx'; by: string; fx: ClassFx }
  /** v0.11.4: el jugador pisa pinchos (el daño lo decide quien recibe el golpe). */
  | { type: 'hazardTouched'; playerId: string; damage: number }
  /** v0.11.4: un arbusto soltó una criaturilla. */
  | { type: 'bushSpawned'; bushId: string }
  /** v0.11.4: una sala de combate quedó limpia (se abren las puertas). */
  | { type: 'roomCleared'; roomId: string; kind: string }
  /** v0.11.4: sonido, aviso o sacudida de un mecanismo de sala (acertijos). */
  | { type: 'roomFx'; fx: RoomFx }
  /** v0.11.5: efecto cosmético del jefe (sonido, aviso, sacudida, número de daño, tajo...). */
  | { type: 'bossFx'; fx: BossFx }
  /** v0.11.5: el jefe (tajo, embestida, zona de peligro, minijuego) golpea al jugador. */
  | { type: 'bossStrike'; damage: number; fromX: number; fromY: number }
  /** v0.11.5: el jefe cayó. */
  | { type: 'bossDefeated' }
  /** v0.12.0: un jugador usó algo de la sala con [E] (cofre, santuario, atril, acertijo, trampilla). */
  | { type: 'roomUsed'; playerId: string; use: RoomUse }
  /** v0.12.1: bomba en el suelo y su explosión. */
  | { type: 'bombDropped'; id: number; by: string; x: number; y: number }
  | { type: 'bombExploded'; id: number; by: string; x: number; y: number; r: number }
  /** Una explosión derribó el muro agrietado hacia una sala secreta. */
  | { type: 'secretRevealed'; targetRoomId: string }
  /** v0.12.4 (flujo de la run): entró a una sala (`from`: lado por el que llegó; null en la entrada). */
  | { type: 'roomEntered'; roomId: string; from: Direction | null }
  /** Llegó al campamento de un piso (inicio de la run o tras la trampilla). */
  | { type: 'campEntered'; floor: number }
  /** Cayó en combate: renace en la sala de inicio con la vida llena. */
  | { type: 'playerDowned'; playerId: string }
  /** La run terminó (por ahora solo con la victoria sobre el jefe final). */
  | { type: 'runOver'; victory: boolean };

export function emit(events: SimEvent[], ev: SimEvent): void {
  events.push(ev);
}
