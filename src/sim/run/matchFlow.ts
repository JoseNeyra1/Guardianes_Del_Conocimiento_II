import { DIR_DELTAS, FINAL_FLOOR, revealNeighbors, roomDoorSlots, type Direction, type DungeonRoom } from '../../rules/dungeonGenerator';
import { cellTileOrigin } from '../../rules/roomShape';
import { pickCronicaTopics } from '../../rules/questionGen';

import { clearBombs } from '../bombs';
import { clearBoss } from '../boss/bossSim';
import { BTN, wasPressed, type PlayerCommand } from '../commands';
import { clearEnemies } from '../enemySim';
import type { SimEvent } from '../events';
import { allDowned, clearKits, enterMatchRoom, newRun, reviveDowned, runOf, startFloor, statsOf, stepMatch, type SimMatch } from '../match';
import { clearPickups } from '../pickups';
import { circleRectContact } from '../physics';
import type { SimWorld } from '../world';
import { outOfPlay, teleportPlayer, type SimPlayer } from '../player/playerSim';
import { setBushes } from '../room/bushes';
import { ROOM_CENTER_X, ROOM_CENTER_Y, ROOM_INNER_H, ROOM_INNER_W, ROOM_INNER_X, ROOM_INNER_Y, TILE_SIZE } from '../room/layout';
import { applyTerrain, buildRoomTerrain, doorReached } from '../room/terrain';

/**
 * v0.12.4: EL FLUJO DE LA RUN en la simulación, para que el servidor juegue una run entera sin
 * navegador: el campamento entre pisos (portal al piso), las puertas entre salas, la trampilla
 * al piso siguiente, caer en combate (renaces en la sala de inicio) y la victoria final.
 * v0.12.5: el navegador juega con este mismo flujo (`PlayScene` solo dibuja lo que pasa).
 */

/** Lugares del campamento (tienda, forja, portal) y hasta dónde llega [E]. */
export const CAMP = {
  shop: { x: ROOM_CENTER_X - 300, y: ROOM_CENTER_Y, reach: 100 },
  forge: { x: ROOM_CENTER_X + 300, y: ROOM_CENTER_Y, reach: 100 },
  portal: { x: ROOM_CENTER_X, y: ROOM_CENTER_Y - 110, reach: 90 },
  spawn: { x: ROOM_CENTER_X, y: ROOM_CENTER_Y + 110 }
} as const;

export type CampSpot = 'shop' | 'forge' | 'portal';

/** Tras cruzar una puerta, un rato sin poder volver a cruzar (no rebotar en la puerta). */
export const ROOM_TRANSITION_GRACE_MS = 320;
/** Vida que recuperas al bajar por la trampilla. */
export const DESCEND_HEAL = 25;

/** Estado del flujo de una partida. */
export interface MatchFlow {
  graceMs: number;
  /** La run terminó (venciste al jefe final): el servidor pasa la sala a resultados. */
  over: boolean;
  /** v0.13.2: cuántas veces cayó todo el grupo (cada vez, run nueva con otra semilla). */
  wipes: number;
}

export function createFlow(): MatchFlow {
  return { graceMs: 0, over: false, wipes: 0 };
}

/** v0.13.2: la semilla de la run que sigue a la caída de todo el grupo (`base·n`). */
export function wipeSeed(seed: string, wipes: number): string {
  return `${seed.replace(/·d+$/, '')}·${wipes}`;
}

/** Sala ficticia del campamento: solo sus muros (sin puertas). */
export function campRoom(): DungeonRoom {
  return {
    id: 'hub',
    gx: -1,
    gy: -1,
    kind: 'SANCTUARY',
    minimapIcon: 'NONE',
    distanceFromStart: 0,
    doors: {},
    visited: true,
    discovered: true,
    cleared: true,
    chestOpened: true,
    chestRewardTier: 'COMUN',
    sanctuaryUsed: true,
    secretHidden: false,
    bushes: []
  } as unknown as DungeonRoom;
}

const emit = (match: SimMatch, ev: SimEvent) => match.world.events.push(ev);

/** Al campamento del piso actual: sin enemigos, con sus muros, los jugadores frente al fuego. */
export function enterCamp(match: SimMatch): void {
  const world = match.world;
  match.roomId = null;
  reviveDowned(match);
  clearEnemies(world);
  clearPickups(world);
  clearBoss(world);
  clearBombs(world);
  setBushes(world, [], true);
  match.puzzle.clear();
  clearKits(match);
  world.room.playerSolids.length = 0;
  applyTerrain(world, buildRoomTerrain(campRoom(), () => undefined));
  for (const p of match.players) teleportPlayer(p, CAMP.spawn.x, CAMP.spawn.y);
  // v0.12.6: cada piso empieza aquí y da 2 hojas de la Crónica (las que menos vio el alumno)
  const pages = pickCronicaTopics(match.cronica, match.party.cronica, match.cronica.seen, 2);
  match.party.cronica.push(...pages);
  emit(match, { type: 'cronicaPages', topics: pages });
  emit(match, { type: 'campEntered', floor: match.floor });
}

/** Lo del campamento que el jugador tiene al alcance de [E]. */
export function campSpotNear(p: SimPlayer): CampSpot | null {
  for (const spot of ['shop', 'forge', 'portal'] as const) {
    const s = CAMP[spot];
    if (Math.hypot(p.body.x - s.x, p.body.y - s.y) < s.reach) return spot;
  }
  return null;
}

/**
 * Dónde aparece el jugador al entrar a una sala (junto a la puerta por la que llegó).
 * v0.17.0: en una sala XL la puerta puede estar en otra celda: `fromRoomId` (la sala de la que
 * viene) dice cuál. Sin ella, o si no se encuentra, la celda ancla.
 */
export function roomEntryPoint(room: DungeonRoom, from: Direction | null, fromRoomId?: string | null): { x: number; y: number } {
  const slot = from && fromRoomId ? roomDoorSlots(room).find((d) => d.dir === from && d.to === fromRoomId) : undefined;
  const o = cellTileOrigin(room, slot ?? { dx: 0, dy: 0 });
  const x = ROOM_INNER_X + o.col * TILE_SIZE;
  const y = ROOM_INNER_Y + o.row * TILE_SIZE;
  const cx = x + ROOM_INNER_W / 2;
  const cy = y + ROOM_INNER_H / 2;
  switch (from) {
    case 'N':
      return { x: cx, y: y + 46 };
    case 'S':
      return { x: cx, y: y + ROOM_INNER_H - 46 };
    case 'W':
      return { x: x + 46, y: cy };
    case 'E':
      return { x: x + ROOM_INNER_W - 46, y: cy };
    default:
      return { x: cx, y: cy + 75 };
  }
}

/**
 * v0.19.1: el punto libre más cercano a (x, y) para un héroe de radio `r` (sin rocas, muros ni
 * pinchos), buscando en anillos alrededor. La entrada por defecto de una sala (sin puerta de
 * llegada, como la orden de depuración) podía caer sobre una roca y dejar al héroe atrapado.
 */
export function freeSpotNear(world: SimWorld, x: number, y: number, r = 16): { x: number; y: number } {
  const b = world.room.bounds;
  const free = (px: number, py: number): boolean => {
    if (px - r < b.minX || px + r > b.maxX || py - r < b.minY || py + r > b.maxY) return false;
    const c = { x: px, y: py, r };
    const hits = (rects: readonly { x: number; y: number; w: number; h: number }[]) => rects.some((s) => circleRectContact(c, s));
    return !hits(world.room.solids) && !hits(world.room.playerSolids) && !hits(world.terrain.spikes);
  };
  if (free(x, y)) return { x, y };
  for (let ring = 1; ring <= 16; ring++) {
    const d = ring * 16;
    const n = 8 * ring;
    for (let i = 0; i < n; i++) {
      const a = Math.PI / 2 + (i / n) * Math.PI * 2;
      const px = x + Math.cos(a) * d;
      const py = y + Math.sin(a) * d;
      if (free(px, py)) return { x: px, y: py };
    }
  }
  return { x, y };
}

/** Entra a una sala y pone a los jugadores en la entrada. `from`: lado por el que llegan; `fromRoomId`: de qué sala. */
export function goToRoom(match: SimMatch, flow: MatchFlow, roomId: string, from: Direction | null, fromRoomId: string | null = null): DungeonRoom | null {
  const room = enterMatchRoom(match, roomId);
  if (!room) return null;
  revealNeighbors(match.dungeon.rooms, room);
  // v0.13.2: los caídos reviven al pasar el grupo a otra sala
  reviveDowned(match);
  const entry = roomEntryPoint(room, from, fromRoomId);
  const at = freeSpotNear(match.world, entry.x, entry.y);
  for (const p of match.players) {
    teleportPlayer(p, at.x, at.y);
    p.body.vx = 0;
    p.body.vy = 0;
  }
  flow.graceMs = ROOM_TRANSITION_GRACE_MS;
  emit(match, { type: 'roomEntered', roomId, from });
  return room;
}

/** Baja al piso siguiente por la trampilla (todos con algo de vida), pasando por su campamento. */
export function descend(match: SimMatch): boolean {
  if (match.floor >= FINAL_FLOOR) return false;
  for (const p of match.players) {
    if (p.downed) continue; // revive en el campamento
    const run = runOf(match, p);
    run.hp = Math.min(statsOf(match, p).maxHp, run.hp + DESCEND_HEAL);
  }
  startFloor(match, match.floor + 1);
  enterCamp(match);
  return true;
}

/** v0.13.2: cayó todo el grupo: run nueva desde 0 (otra semilla), piso 1, en su campamento. */
export function wipeParty(match: SimMatch, flow: MatchFlow): void {
  const wipes = flow.wipes + 1;
  const seed = wipeSeed(match.seed, wipes);
  for (const p of match.players) p.downed = false;
  newRun(match, seed);
  Object.assign(flow, createFlow(), { wipes });
  startFloor(match, 1);
  match.world.events.push({ type: 'partyWiped', seed });
  enterCamp(match);
}

/**
 * Un paso de la partida con su flujo: [E] en el campamento (portal), el paso de la simulación,
 * y después puertas, trampilla, caída y victoria. Devuelve los eventos del paso.
 * v0.13.0: `cmds[i]` es el comando de `match.players[i]`; el grupo va siempre junto (el
 * portal, una puerta o la trampilla que usa uno llevan a todos).
 */
export function stepMatchFlow(match: SimMatch, flow: MatchFlow, cmds: readonly (PlayerCommand | undefined)[]): SimEvent[] {
  if (flow.over) return [];
  // En el campamento [E] usa el portal; la tienda y la forja abren su panel en el cliente
  // (lo que se compra o forja llega después como acción de menú)
  if (match.roomId === null) {
    const out = [...cmds];
    match.players.forEach((p, i) => {
      const cmd = out[i];
      if (!cmd || match.roomId !== null || cmd.seq === p.lastSeq || !wasPressed(cmd, BTN.interact)) return;
      const spot = campSpotNear(p);
      if (spot) emit(match, { type: 'campUsed', playerId: p.id, spot });
      // La [E] del portal ya se usó: no vuelve a usarse en la sala a la que llega (el atril)
      if (spot === 'portal' && goToRoom(match, flow, match.dungeon.startRoomId, null)) {
        out[i] = { ...cmd, pressed: cmd.pressed & ~BTN.interact };
      }
    });
    cmds = out;
  }

  const events = stepMatch(match, cmds);
  flow.graceMs = Math.max(0, flow.graceMs - match.world.stepMs);
  // Los eventos del flujo (goToRoom, enterCamp) quedan en el mundo: salen en este mismo paso
  const drain = () => {
    events.push(...match.world.events);
    match.world.events = [];
  };

  // Ganaste: la run termina
  if (match.party.finalBossDefeated) {
    flow.over = true;
    events.push({ type: 'runOver', victory: true });
    return events;
  }
  // Caíste. Solo: renaces en la sala de inicio con la vida llena (ya la repuso la regla del
  // golpe). v0.13.2 en cooperativo: quedas caído hasta que el grupo pase a otra sala; si caen
  // todos, run nueva desde 0
  const downs = events.filter((ev): ev is Extract<SimEvent, { type: 'playerHit' }> => ev.type === 'playerHit' && ev.downed);
  for (const ev of downs) events.push({ type: 'playerDowned', playerId: ev.playerId });
  if (downs.length > 0 && match.players.length === 1) {
    goToRoom(match, flow, match.dungeon.startRoomId, null);
    drain();
    return events;
  }
  if (allDowned(match)) {
    wipeParty(match, flow);
    drain();
    return events;
  }
  // v0.13.5: el grupo se fue y el que queda estaba caído: como solo, a la sala de inicio
  const lone = match.players.length === 1 ? match.players[0] : null;
  if (lone?.downed && match.roomId !== null) {
    lone.downed = false;
    runOf(match, lone).hp = statsOf(match, lone).maxHp;
    goToRoom(match, flow, match.dungeon.startRoomId, null);
    drain();
    return events;
  }
  // Trampilla del jefe: al piso siguiente
  if (events.some((ev) => ev.type === 'roomUsed' && ev.use.kind === 'trapdoor')) {
    if (descend(match)) drain();
    return events;
  }
  // Puerta abierta: a la sala de al lado (cualquiera que llegue a una puerta lleva al grupo)
  if (match.roomId !== null && flow.graceMs <= 0) {
    for (const p of match.players) {
      if (outOfPlay(p)) continue;
      const d = doorReached(match.world, p.body.x, p.body.y);
      if (!d) continue;
      goToRoom(match, flow, d.targetRoomId, DIR_DELTAS[d.dir].opp, match.roomId);
      drain();
      break;
    }
  }
  return events;
}
