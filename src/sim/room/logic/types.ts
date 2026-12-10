import type { GridPos } from '../../../data/roomTemplates';
import type { DungeonRoom } from '../../../rules/dungeonGenerator';
import type { SimMatch } from '../../match';
import type { Rect } from '../../physics';
import type { SimPlayer } from '../../player/playerSim';
import type { RoomUse, RoomUseCtx } from '../roomUse';

/** Rocas y pinchos de una sala. */
export interface RoomLayout {
  obstacles: readonly GridPos[];
  hazards: readonly GridPos[];
}

/**
 * v0.14.2: LO QUE HACE UN TIPO DE SALA en la simulación (el lado que manda). Antes cada regla era
 * un `room.kind === ...` suelto en `match.ts` y `roomUse.ts`; ahora cada tipo de sala tiene su
 * archivo en `room/logic/` y la partida solo pregunta a `SIM_ROOMS[room.kind]`.
 *
 * Todo es opcional salvo `inCombat`: una sala que no hace nada en un momento no lo declara.
 */
export interface SimRoomLogic {
  /** Rocas y pinchos de la sala (null: ninguno). */
  layout?(room: DungeonRoom): RoomLayout | null;
  /** Al entrar (con el terreno ya puesto): enemigos, jefe, acertijo y puertas. */
  enter(match: SimMatch, room: DungeonRoom): void;
  /** Cada paso, antes de las bombas (acertijo por jugador, jefe). */
  step?(match: SimMatch, room: DungeonRoom, dtMs: number): void;
  /** Cada paso, después de los enemigos (¿se limpió la sala?). */
  settle?(match: SimMatch, room: DungeonRoom): void;
  /** Sólidos que solo frenan a los jugadores (se agregan a `out`). */
  solids?(match: SimMatch, room: DungeonRoom, out: Rect[]): void;
  /** [E] de un jugador. null: nada al alcance (o solo cambió el estado, sin `roomUsed`). */
  interact?(ctx: RoomUseCtx, room: DungeonRoom, p: SimPlayer, facing: number): RoomUse | null;
  /** ¿La espada golpeó algo de la sala en (x, y) con radio r? */
  swordHit?(match: SimMatch, room: DungeonRoom, x: number, y: number, r: number, from?: { x: number; y: number }): boolean;
  /** ¿Hay combate? (sin regenerar maná) */
  inCombat(room: DungeonRoom): boolean;
}
