import type { ClassId } from '../data/classCatalog';
import type { GridPos } from '../data/roomTemplates';
import { generateDungeon, type DungeonMap, type DungeonRoom, type MapSizePreset } from '../rules/dungeonGenerator';
import { createRunState, type RunState } from '../rules/runState';
import { gainManaOnSwordHit, regenMana } from '../rules/mana';
import { computePlayerStats, type PlayerStats } from '../rules/stats';
import { bossInteract, bossSwordArc, clearBoss, spawnBoss, stepBoss } from './boss/bossSim';
import { BTN, wasPressed, type PlayerCommand } from './commands';
import { clearBombs, dropBomb, stepBombs } from './bombs';
import { applyRunAction, type ActionResult, type RunAction } from './run/actions';
import { clearEnemies, spawnEnemy, stepEnemies, type EnemyTarget } from './enemySim';
import type { SimEvent } from './events';
import { clearPickups, stepPickups } from './pickups';
import { adoptPlayer, createPlayer, stepPlayer, teleportPlayer, type SimPlayer } from './player/playerSim';
import { swordSwing, type SwordSwing } from './player/swordSwing';
import { setBushes, stepBushes } from './room/bushes';
import { PuzzleSim } from './room/puzzle';
import { defeatRoomBoss, useRoom, type RoomUse } from './room/roomUse';
import { ROOM_CENTER_X, ROOM_CENTER_Y, tileToWorld } from './room/layout';
import { stepCombatRoom } from './room/rooms';
import { addTerrainLayout, applyTerrain, buildRoomTerrain, setDoorsLocked, stepHazards } from './room/terrain';
import { applyPlayerHit, collectPickup, rewardEnemyKill } from './run/runRules';
import { advanceTime, createWorld, type SimWorld } from './world';

/**
 * v0.11.6: LA PARTIDA. Junta lo que antes vivía suelto en el navegador: el estado de la run
 * (antes el `runCtx` global), el mapa del piso, el mundo de la simulación y los jugadores.
 * El navegador la usa para la run, el piso y la entrada a las salas; en Node se juega entera
 * con `stepMatch` (los tests, y el servidor de la 0.12).
 */
export interface SimMatch {
  seed: string;
  classId: ClassId;
  sizePreset: MapSizePreset;
  floor: number;
  run: RunState;
  dungeon: DungeonMap;
  world: SimWorld;
  players: SimPlayer[];
  /** v0.12.0: el acertijo de la sala activa (pedestales, pilar, cofre). */
  puzzle: PuzzleSim;
  /** Sala activa (null en el campamento entre pisos). */
  roomId: string | null;
}

export interface CreateMatchOpts {
  seed: string;
  classId: ClassId;
  floor?: number;
  sizePreset?: MapSizePreset;
}

export function createMatch(opts: CreateMatchOpts): SimMatch {
  const floor = opts.floor ?? 1;
  const sizePreset = opts.sizePreset ?? 'STANDARD';
  const match: SimMatch = {
    seed: opts.seed,
    classId: opts.classId,
    sizePreset,
    floor,
    run: createRunState(opts.classId),
    dungeon: generateDungeon(opts.seed, { floor, sizePreset }),
    world: createWorld({ seed: `${opts.seed}:piso${floor}` }),
    players: [],
    puzzle: null as unknown as PuzzleSim,
    roomId: null
  };
  match.puzzle = new PuzzleSim(() => match.world);
  match.run.floor = floor;
  return match;
}

/** Run nueva (otra semilla, misma clase): vida, nivel, oro y equipo desde cero. */
export function newRun(match: SimMatch, seed: string): void {
  match.seed = seed;
  match.run = createRunState(match.classId);
}

/** Empieza un piso: su mapa y un mundo nuevo (los jugadores pasan al mundo nuevo). */
export function startFloor(match: SimMatch, floor: number, sizePreset: MapSizePreset = match.sizePreset): void {
  match.floor = floor;
  match.sizePreset = sizePreset;
  match.run.floor = floor;
  match.world = createWorld({ seed: `${match.seed}:piso${floor}` });
  for (const p of match.players) adoptPlayer(match.world, p);
  match.dungeon = generateDungeon(match.seed, { floor, sizePreset });
  match.roomId = null;
  match.puzzle.clear();
}

/** Suma un jugador a la partida (en el mundo del piso actual). */
export function addMatchPlayer(match: SimMatch, id: string, x = ROOM_CENTER_X, y = ROOM_CENTER_Y): SimPlayer {
  const p = createPlayer(match.world, id, x, y);
  match.players.push(p);
  return p;
}

/** Usa un jugador que ya existe (el del navegador) como jugador de la partida. */
export function adoptMatchPlayer(match: SimMatch, p: SimPlayer): void {
  if (!match.players.includes(p)) match.players.push(p);
  adoptPlayer(match.world, p);
}

export function currentRoom(match: SimMatch): DungeonRoom | null {
  return match.roomId ? (match.dungeon.rooms[match.roomId] ?? null) : null;
}

/** Rocas y pinchos de una sala según su tipo (combate, arena del jefe o interior especial). */
export function roomLayout(room: DungeonRoom): { obstacles: readonly GridPos[]; hazards: readonly GridPos[] } | null {
  if (room.kind === 'COMBAT') return room.combatTemplate ? { obstacles: room.combatTemplate.obstacles, hazards: room.combatTemplate.hazards } : null;
  if (room.kind === 'BOSS') return room.bossArena ?? null;
  if (room.kind === 'CHEST' || room.kind === 'SECRET' || room.kind === 'SANCTUARY') return room.specialInterior ?? null;
  return null;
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
  if (room.kind === 'SECRET') room.secretHidden = false;

  clearEnemies(world);
  clearPickups(world);
  clearBoss(world);
  clearBombs(world);
  setBushes(world, [], true);
  match.puzzle.clear();
  world.room.playerSolids.length = 0;

  const terrain = buildRoomTerrain(room, (id) => {
    const r = match.dungeon.rooms[id];
    return r ? { kind: r.kind, secretHidden: r.secretHidden } : undefined;
  });
  const layout = roomLayout(room);
  if (layout) addTerrainLayout(terrain, layout);
  applyTerrain(world, terrain);

  if (room.kind === 'COMBAT' && room.combatTemplate) {
    setBushes(world, room.bushes, room.cleared);
    if (!room.cleared) {
      for (const sp of room.combatTemplate.initialEnemies) {
        const p = tileToWorld(sp.col, sp.row);
        spawnEnemy(world, p.x, p.y, sp.kind);
      }
    }
    setDoorsLocked(world, !room.cleared);
  } else if (room.kind === 'BOSS') {
    if (!room.cleared) spawnBoss(world, match.dungeon.bossProfile);
    setDoorsLocked(world, !room.cleared);
  } else {
    if (room.kind === 'PUZZLE' && room.puzzle) match.puzzle.build(room);
    setDoorsLocked(world, false);
  }
  return room;
}

/** Sólidos que solo frenan a los jugadores (el pilar del problema y los pedestales del acertijo). */
export function refreshPlayerSolids(match: SimMatch): void {
  const out = match.world.room.playerSolids;
  out.length = 0;
  const room = currentRoom(match);
  if (room?.kind === 'PUZZLE' && room.puzzle) for (const r of match.puzzle.solids(room)) out.push(r);
}

/**
 * v0.12.0: [E] de un jugador: la piedra del Amaru en la arena del jefe, o lo que tenga al
 * alcance en la sala (cofre, santuario, atril, acertijo, trampilla).
 */
export function matchInteract(match: SimMatch, p: SimPlayer, facing = Math.PI / 2): RoomUse | null {
  const room = currentRoom(match);
  if (!room) return null;
  if (room.kind === 'BOSS' && !room.cleared) {
    bossInteract(match.world, p);
    return null;
  }
  return useRoom({ world: match.world, run: match.run, dungeon: match.dungeon, floor: match.floor, puzzle: match.puzzle }, room, p, facing);
}

/** ¿Hay combate en la sala? (combate o jefe sin limpiar: sin regenerar maná) */
export function matchInCombat(match: SimMatch): boolean {
  const room = currentRoom(match);
  return Boolean(room && (room.kind === 'COMBAT' || room.kind === 'BOSS') && !room.cleared);
}

/** ¿El jugador está en el campamento entre pisos? (sin sala activa) */
export function inCamp(match: SimMatch): boolean {
  return match.roomId === null;
}

/**
 * v0.12.1: acción de menú o de consumible de un jugador (tienda, forja, equipo, habilidad,
 * poción, bomba). La partida la valida; la bomba además queda en el suelo, a los pies del jugador.
 */
export function applyMatchAction(match: SimMatch, p: SimPlayer, action: RunAction): ActionResult {
  const res = applyRunAction(match.run, action, { inCamp: inCamp(match) });
  if (res.ok && action.type === 'bomb') dropBomb(match.world, p.id, p.body.x, p.body.y + 8);
  return res;
}

/** Estadísticas del jugador (de la run). */
export function matchStats(match: SimMatch): PlayerStats {
  return computePlayerStats(match.run);
}

/** Tajo de espada de un jugador: enemigos, y el jefe si está en su sala. */
export function matchSwordAttack(match: SimMatch, p: SimPlayer, angle: number, stats: PlayerStats = matchStats(match)): SwordSwing | null {
  if (p.state.attackCooldownMs > 0) return null;
  const swing = swordSwing(match.world, p, match.run, angle, stats.swordDamage);
  if (!swing) return null;
  if (currentRoom(match)?.kind === 'BOSS') {
    const b = match.world.boss;
    if (b) b.swingHit = false;
    const hpBefore = b?.state.hp ?? 0;
    bossSwordArc(match.world, swing.hitX, swing.hitY, swing.radius * 0.75, swing.damage);
    if ((b?.state.hp ?? 0) < hpBefore) gainManaOnSwordHit(match.run);
  }
  return swing;
}

/**
 * Lo que un evento le hace a la run en una partida sin navegador: daño al jugador, bajas,
 * recolectables. (En el navegador lo hacen `PlayerDamage`, `Pickups` y `PlayScene` con las
 * mismas funciones de `sim/run/runRules.ts`, además de sus efectos).
 */
export function applyMatchEvent(match: SimMatch, ev: SimEvent, stats: PlayerStats = matchStats(match)): void {
  const p = match.players[0];
  if (!p) return;
  const hit = (damage: number, fromX?: number, fromY?: number) =>
    applyPlayerHit(match.run, p.state, { amount: damage, sourceTeam: 'hostil', fromX, fromY }, { defense: stats.defense, block: { pct: 0, perfect: false }, immuneIds: [] }, stats);
  switch (ev.type) {
    case 'enemyStrike':
    case 'bulletHitPlayer':
    case 'bossStrike':
      hit(ev.damage, ev.fromX, ev.fromY);
      break;
    case 'hazardTouched':
      hit(ev.damage);
      break;
    case 'enemyKilled':
      rewardEnemyKill(match.world, match.run, ev.kind, ev.x, ev.y);
      break;
    case 'pickupCollected':
      collectPickup(match.run, ev.kind, ev.amount);
      break;
    case 'secretRevealed': {
      const r = match.dungeon.rooms[ev.targetRoomId];
      if (r) {
        r.secretHidden = false;
        r.discovered = true;
      }
      break;
    }
    case 'bossDefeated': {
      const room = currentRoom(match);
      if (room) defeatRoomBoss(match.world, match.run, room, match.floor, Boolean(match.dungeon.bossProfile.isFinal));
      break;
    }
  }
}

const target: EnemyTarget = { x: 0, y: 0, hitR: 0, dodging: false };

/**
 * Un paso de la partida con el comando de cada jugador (por ahora uno). Mismo orden que el
 * navegador: jugador, recolectables, pinchos, jefe, tiempo; luego arbustos, enemigos y si la
 * sala quedó limpia. Devuelve los eventos del paso (ya aplicados a la run).
 */
export function stepMatch(match: SimMatch, cmds: readonly PlayerCommand[], dtMs = match.world.stepMs): SimEvent[] {
  const world = match.world;
  const room = currentRoom(match);
  const stats = matchStats(match);
  const p = match.players[0];
  const cmd = cmds[0];
  refreshPlayerSolids(match);
  if (p && cmd) {
    const fresh = cmd.seq !== p.lastSeq;
    if (fresh && wasPressed(cmd, BTN.attack)) matchSwordAttack(match, p, cmd.aim, stats);
    if (fresh && wasPressed(cmd, BTN.interact)) matchInteract(match, p, cmd.aim);
    if (fresh && wasPressed(cmd, BTN.potion)) applyMatchAction(match, p, { type: 'potion' });
    if (fresh && wasPressed(cmd, BTN.bomb)) applyMatchAction(match, p, { type: 'bomb' });
    stepPlayer(world, p, cmd, dtMs, { moveSpeed: stats.moveSpeed, movement: { mode: 'libre', speedFactor: 1 } });
  }
  stepPickups(world, dtMs);
  if (p && room) {
    stepHazards(world, p);
    if (room.kind === 'PUZZLE' && room.puzzle) match.puzzle.step(room, p, dtMs);
    if (room.kind === 'BOSS') stepBoss(world, p, dtMs);
  }
  stepBombs(world, dtMs);
  regenMana(match.run, dtMs, matchInCombat(match));
  advanceTime(world);
  if (room) {
    stepBushes(world, dtMs);
    if (p) {
      target.x = p.body.x;
      target.y = p.body.y;
      target.hitR = p.body.r;
      target.dodging = p.state.dashActiveMs > 0;
    }
    stepEnemies(world, target, dtMs);
    if (room.kind === 'COMBAT') stepCombatRoom(world, room);
  }
  const events = world.events;
  world.events = [];
  for (const ev of events) applyMatchEvent(match, ev, stats);
  return events;
}

/** Pone al jugador en el centro de la sala (o en un punto). */
export function placePlayer(p: SimPlayer, x = ROOM_CENTER_X, y = ROOM_CENTER_Y): void {
  teleportPlayer(p, x, y);
}
