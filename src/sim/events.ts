import type { EnemyKind } from '../data/roomTemplates';
import type { PickupKind } from './pickups';
import type { ClassFx } from './classes/types';
import type { RoomFx } from './room/puzzle';
import type { BossFx } from './boss/types';
import type { RoomUse } from './room/roomUse';
import type { Direction } from '../rules/dungeonGenerator';
import type { XpGrantResult } from '../rules/progression';
import type { ActionFail } from './run/actions';

/**
 * v0.11.1: EVENTOS DE JUEGO que emite la simulación. Son datos planos (viajarán por la red en
 * la 0.12): el cliente los convierte en sonido, partículas, destellos y sacudidas de cámara.
 */
/** v0.25.0: de dónde vino un golpe al jugador (la telemetría registra la causa de cada caída). */
export type HitCause = 'jefe' | 'sello' | 'enemigo' | 'trampa';

export type SimEvent =
  | { type: 'enemySpawned'; id: number }
  | { type: 'enemyHit'; id: number }
  | { type: 'enemyKilled'; id: number; kind: EnemyKind; x: number; y: number }
  /** Golpe de contacto de un enemigo al jugador (el jugador decide si bloquea). */
  /** v0.18.2: `playerId` = el golpe es para ese jugador (enemigo provocado). */
  | { type: 'enemyStrike'; id: number; damage: number; fromX: number; fromY: number; playerId?: string }
  /** Una bala enemiga alcanzó al jugador. `from` es un punto detrás de la bala (arco del escudo). */
  | { type: 'bulletHitPlayer'; playerId: string; damage: number; fromX: number; fromY: number }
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
  /**
   * v0.11.5: el jefe (tajo, embestida, zona de peligro, minijuego) golpea al jugador.
   * v0.13.4: `playerId` dice a quién (tajos, embestidas y zonas alcanzan a todos los que están
   * dentro); sin él, al más cercano al jefe (castigos del minijuego).
   */
  | { type: 'bossStrike'; damage: number; fromX: number; fromY: number; playerId?: string; seal?: boolean }
  /**
   * v0.25.0: terminó un sello del jefe (su minijuego): `ok` si se superó (queda vulnerable o cae).
   * `seal` es el número de sello (1 = el primer umbral) de `of`; `threshold`, el % de vida del umbral.
   */
  | { type: 'bossSeal'; boss: string; seal: number; of: number; threshold: number; minigame: string; ok: boolean }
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
  /** v0.12.6: hojas de la Crónica que se ganan al llegar al campamento de un piso (temas). */
  | { type: 'cronicaPages'; topics: number[] }
  /**
   * Cayó en combate. Solo: renace en la sala de inicio con la vida llena. v0.13.2 en
   * cooperativo: queda caído (mira) hasta que el grupo pasa a otra sala.
   */
  | { type: 'playerDowned'; playerId: string }
  /** v0.13.2: un caído revivió al pasar el grupo a otra sala (con `hp` de vida). */
  | { type: 'playerRevived'; playerId: string; hp: number }
  /** v0.13.5: un jugador se fue de la partida (su héroe sale; la vista lo borra). */
  | { type: 'playerLeft'; playerId: string }
  /** v0.13.2: cayeron todos: run nueva desde 0 (otra semilla, piso 1). */
  | { type: 'partyWiped'; seed: string }
  /** La run terminó (por ahora solo con la victoria sobre el jefe final). */
  | { type: 'runOver'; victory: boolean }
  /**
   * v0.12.5 (un solo paso de partida): un golpe le llegó al jugador (ya resuelto: escudo,
   * defensa, inmunidades). `taken` 0 con `blockedPct` > 0 = lo bloqueó.
   */
  | { type: 'playerHit'; playerId: string; taken: number; blockedPct: number; perfect: boolean; downed: boolean; cause: HitCause }
  /** XP de una baja (ya sumada a la run), para el número flotante y la subida de nivel. `kind` null: XP de depuración. */
  | { type: 'xpGained'; playerId: string; kind: EnemyKind | null; amount: number; grant: XpGrantResult; x: number; y: number }
  /** La sala del jefe quedó limpia: su XP y si era el jefe final. */
  | { type: 'bossCleared'; roomId: string; xp: number; grants: Record<string, XpGrantResult>; final: boolean }
  /** Poción [1] o bomba [2]: si se pudo y, si no, por qué. */
  | { type: 'consumableUsed'; playerId: string; kind: 'potion' | 'bomb'; ok: boolean; reason: ActionFail | null; heal: number }
  /** [E] en el campamento: tienda o forja (el cliente abre su panel) o el portal. */
  | { type: 'campUsed'; playerId: string; spot: 'shop' | 'forge' | 'portal' };

export function emit(events: SimEvent[], ev: SimEvent): void {
  events.push(ev);
}
