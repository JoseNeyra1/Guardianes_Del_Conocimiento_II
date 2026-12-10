import type { ClassId } from '../../data/classCatalog';
import type { MatchContent } from '../../data/codexContent';
import type { DungeonMap, MapSizePreset } from '../../rules/dungeonGenerator';
import type { HeroRun, PartyState } from '../../rules/runState';
import type { PlayerStats } from '../../rules/stats';
import type { SimPlayer } from '../player/playerSim';
import type { PlayerKitSim } from '../player/playerKit';
import type { PuzzleSim } from '../room/puzzle';
import type { SimWorld } from '../world';

// v0.14.8: los TIPOS de la partida (antes en `sim/match.ts`).

/**
 * v0.11.6: LA PARTIDA. Junta lo que antes vivía suelto en el navegador: el estado de la run
 * (antes el `runCtx` global), el mapa del piso, el mundo de la simulación y los jugadores.
 * El navegador la usa para la run, el piso y la entrada a las salas; en Node se juega entera
 * con `stepMatch` (los tests, y el servidor de la 0.12).
 *
 * v0.13.0 (cooperativo): la run se parte en la BOLSA DEL GRUPO (`party`: oro, consumibles,
 * mochila, hojas) y la run de cada héroe (`runs`: vida, maná, nivel, XP, clase, habilidades
 * y lo que lleva puesto). `run`, `stats` y `classId` son los del primer jugador.
 */
export interface SimMatch {
  seed: string;
  /**
   * v0.14.0: clase de quien entra sin elegir una (`addMatchPlayer` sin `classId`). No es el estado
   * de ningún héroe: la clase de cada uno está en su run (`classOf`).
   */
  defaultClassId: ClassId;
  sizePreset: MapSizePreset;
  floor: number;
  /** v0.13.0: lo que es del grupo (incluye el piso y si se venció al jefe final). */
  party: PartyState;
  /**
   * v0.13.0: la run de cada héroe (por id de jugador). v0.14.0: no hay run "del primer jugador":
   * se usa siempre `runOf` / `statsOf` / `classOf` con el jugador.
   */
  runs: Record<string, HeroRun>;
  dungeon: DungeonMap;
  world: SimWorld;
  players: SimPlayer[];
  /** v0.12.0: el acertijo de la sala activa (pedestales, pilar, cofre). */
  puzzle: PuzzleSim;
  /** Sala activa (null en el campamento entre pisos). */
  roomId: string | null;
  /** v0.12.5: el kit de clase de cada jugador (espada, escudo, habilidades, revólver). */
  kits: Record<string, PlayerKitSim>;
  /** v0.13.0: las estadísticas de cada héroe, recalculadas al empezar cada paso. */
  statsBy: Record<string, PlayerStats>;
  /** Trucos del panel de depuración (solo en la partida local). */
  cheats: { infiniteHp: boolean; infiniteMana: boolean };
  /**
   * v0.13.5: interruptor del daño entre jugadores. Existe pero está APAGADO y no tiene efecto:
   * los golpes, balas y habilidades de un jugador nunca alcanzan a otro (decisión del cooperativo).
   */
  pvp: false;
  /** v0.12.6: temas de la Crónica del jugador (los de su clase) y cuántas veces vio cada uno. */
  cronica: MatchCronica;
  /** v0.25.3: fichas de la clase del anfitrión (null: invitado o sin bloques activos → culturas de prueba). */
  content: MatchContent | null;
}

export interface MatchCronica {
  topics: readonly number[];
  seen: Readonly<Record<number, number>>;
}

export interface CreateMatchOpts {
  seed: string;
  classId: ClassId;
  floor?: number;
  sizePreset?: MapSizePreset;
  /** Temas de la Crónica (invitado: todos). */
  cronica?: MatchCronica;
  /** v0.25.3: contenido de la clase. */
  content?: MatchContent | null;
  /** v0.13.5: daño entre jugadores. Solo se acepta apagado. */
  pvp?: false;
}
