import type { DungeonRoom } from '../../rules/dungeonGenerator';
import { clearBoss } from '../boss/bossSim';
import { clearBombs } from '../bombs';
import { clearEnemies } from '../enemySim';
import { clearPickups } from '../pickups';
import type { SimPlayer } from '../player/playerSim';
import { setBushes } from '../room/bushes';
import type { RoomUse } from '../room/roomUse';
import { SIM_ROOMS, useRoom, type RoomLayout } from '../room/logic';
import { addTerrainLayout, applyTerrain, buildRoomTerrain, rockKey, setTerrainRocks, standingRocks, syncTerrainSolids } from '../room/terrain';
import { TILE_SIZE, tileToWorld } from '../room/layout';
import type { SimMatch } from './types';
import { runOf, clearKits } from './players';

// v0.14.8: la sala activa: entrar, sólidos, [E] y si hay combate (cada tipo de sala, en `SIM_ROOMS`).

export function currentRoom(match: SimMatch): DungeonRoom | null {
  return match.roomId ? (match.dungeon.rooms[match.roomId] ?? null) : null;
}

/** Rocas y pinchos de una sala según su tipo (v0.14.2: lo dice su lógica en `SIM_ROOMS`). */
export function roomLayout(room: DungeonRoom): RoomLayout | null {
  return SIM_ROOMS[room.kind].layout?.(room) ?? null;
}

/**
 * Entra a una sala: limpia la anterior y arma su terreno, sus arbustos, sus enemigos, el jefe y
 * las puertas cerradas. Lo que se dibuja lo pone la vista leyendo el mundo.
 */
export function enterMatchRoom(match: SimMatch, roomId: string): DungeonRoom | null {
  const room = match.dungeon.rooms[roomId];
  if (!room) return null;
  const world = match.world;
  match.roomId = roomId;

  clearEnemies(world);
  clearPickups(world);
  clearBoss(world);
  clearBombs(world);
  setBushes(world, [], true);
  match.puzzle.clear();
  clearKits(match);
  world.room.playerSolids.length = 0;

  const terrain = buildRoomTerrain(room, (id) => {
    const r = match.dungeon.rooms[id];
    return r ? { kind: r.kind, secretHidden: r.secretHidden } : undefined;
  });
  const layout = roomLayout(room);
  if (layout) addTerrainLayout(terrain, layout, room.brokenRocks);
  applyTerrain(world, terrain);

  // v0.14.2: enemigos, jefe, acertijo y puertas los pone el tipo de sala
  SIM_ROOMS[room.kind].enter(match, room);
  return room;
}

/**
 * v0.18.5: rompe las rocas de la sala activa cuyo centro está a `r` o menos de (x, y) (más
 * media baldosa). Quedan rotas en la sala (`brokenRocks`) y dejan de frenar. Devuelve los
 * centros de las que rompió.
 */
export function breakRoomRocks(match: SimMatch, x: number, y: number, r: number): { x: number; y: number }[] {
  const room = currentRoom(match);
  const layout = room ? roomLayout(room) : null;
  if (!room || !layout) return [];
  const broken: { x: number; y: number }[] = [];
  for (const o of standingRocks(layout.obstacles, room.brokenRocks)) {
    const p = tileToWorld(o.col, o.row);
    if (Math.hypot(p.x - x, p.y - y) > r + TILE_SIZE / 2) continue;
    (room.brokenRocks ??= []).push(rockKey(o));
    broken.push(p);
  }
  if (broken.length > 0) {
    setTerrainRocks(match.world.terrain, standingRocks(layout.obstacles, room.brokenRocks));
    syncTerrainSolids(match.world);
  }
  return broken;
}

/** Sólidos que solo frenan a los jugadores (el pilar del problema y los pedestales del acertijo). */
export function refreshPlayerSolids(match: SimMatch): void {
  const out = match.world.room.playerSolids;
  out.length = 0;
  const room = currentRoom(match);
  if (room) SIM_ROOMS[room.kind].solids?.(match, room, out);
}

/**
 * v0.12.0: [E] de un jugador: la piedra del Amaru en la arena del jefe, o lo que tenga al
 * alcance en la sala (cofre, santuario, atril, acertijo, trampilla).
 */
export function matchInteract(match: SimMatch, p: SimPlayer, facing = Math.PI / 2): RoomUse | null {
  const room = currentRoom(match);
  if (!room) return null;
  return useRoom({ world: match.world, run: runOf(match, p), dungeon: match.dungeon, floor: match.floor, puzzle: match.puzzle, partySize: match.players.length }, room, p, facing);
}

/** ¿Hay combate en la sala? (combate o jefe sin limpiar: sin regenerar maná) */
export function matchInCombat(match: SimMatch): boolean {
  const room = currentRoom(match);
  return Boolean(room && SIM_ROOMS[room.kind].inCombat(room));
}

/** ¿El jugador está en el campamento entre pisos? (sin sala activa) */
export function inCamp(match: SimMatch): boolean {
  return match.roomId === null;
}
