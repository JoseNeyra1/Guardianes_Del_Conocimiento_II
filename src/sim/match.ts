import { CLASS_BY_ID, type ClassId } from '../data/classCatalog';
import type { SkillId } from '../data/skillCatalog';
import { BALANCE } from '../data/balanceConfig';
import type { GridPos } from '../data/roomTemplates';
import { generateDungeon, type DungeonMap, type DungeonRoom, type MapSizePreset } from '../rules/dungeonGenerator';
import { createRunState, type RunState } from '../rules/runState';
import { GUEST_POOL } from '../rules/questionGen';
import { regenMana } from '../rules/mana';
import { computePlayerStats, type PlayerStats } from '../rules/stats';
import { bossInteract, clearBoss, spawnBoss, stepBoss } from './boss/bossSim';
import { BTN, SKILL_BUTTONS, isHeld, wasPressed, wasReleased, type PlayerCommand } from './commands';
import { clearBombs, dropBomb, stepBombs } from './bombs';
import { applyRunAction, type ActionResult, type RunAction } from './run/actions';
import { clearEnemies, spawnEnemy, stepEnemies, stunEnemy, type EnemyTarget } from './enemySim';
import type { SimEvent } from './events';
import { clearPickups, stepPickups } from './pickups';
import { adoptPlayer, createPlayer, stepPlayer, teleportPlayer, type SimPlayer } from './player/playerSim';
import { createPlayerKit, type KitEnv, type PlayerKitSim } from './player/playerKit';
import { setBushes, stepBushes } from './room/bushes';
import { PuzzleSim } from './room/puzzle';
import { defeatRoomBoss, useRoom, type RoomUse } from './room/roomUse';
import { ROOM_CENTER_X, ROOM_CENTER_Y, tileToWorld } from './room/layout';
import { stepCombatRoom } from './room/rooms';
import { addTerrainLayout, applyTerrain, buildRoomTerrain, secretWallNear, setDoorsLocked, stepHazards } from './room/terrain';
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
  /** v0.12.5: el kit de clase de cada jugador (espada, escudo, habilidades, revólver). */
  kits: Record<string, PlayerKitSim>;
  /** Estadísticas del jugador (de la run), recalculadas al empezar cada paso. */
  stats: PlayerStats;
  /** Trucos del panel de depuración (solo en la partida local). */
  cheats: { infiniteHp: boolean; infiniteMana: boolean };
  /** v0.12.6: temas de la Crónica del jugador (los de su clase) y cuántas veces vio cada uno. */
  cronica: MatchCronica;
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
    roomId: null,
    kits: {},
    stats: null as unknown as PlayerStats,
    cheats: { infiniteHp: false, infiniteMana: false },
    cronica: opts.cronica ?? { topics: GUEST_POOL.topics, seen: {} }
  };
  match.puzzle = new PuzzleSim(() => match.world);
  match.run.floor = floor;
  match.stats = computePlayerStats(match.run);
  return match;
}

/** Run nueva (otra semilla, misma clase): vida, nivel, oro y equipo desde cero. */
export function newRun(match: SimMatch, seed: string): void {
  match.seed = seed;
  match.run = createRunState(match.classId);
  match.stats = computePlayerStats(match.run);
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
  match.kits[p.id] = createPlayerKit(match.classId, kitEnv(match), p);
  return p;
}

/** Lo que el kit de clase ve de la partida (se lee en cada uso: el mundo cambia por piso). */
function kitEnv(match: SimMatch): KitEnv {
  return {
    world: () => match.world,
    run: () => match.run,
    stats: () => match.stats,
    roomKind: () => currentRoom(match)?.kind ?? null,
    puzzleSwordHit: (x, y, r) => {
      const room = currentRoom(match);
      return Boolean(room && room.kind === 'PUZZLE' && match.puzzle.swordHit(room, x, y, r));
    }
  };
}

/** El kit de clase de un jugador. */
export function kitOf(match: SimMatch, p: SimPlayer): PlayerKitSim {
  return match.kits[p.id];
}

/** Al cambiar de sala: los kits sueltan lo que mantenían y se van sus proyectiles. */
export function clearKits(match: SimMatch): void {
  for (const id in match.kits) match.kits[id].clear();
}

/** Usa un jugador que ya existe (el del navegador) como jugador de la partida. */
export function adoptMatchPlayer(match: SimMatch, p: SimPlayer): void {
  if (!match.players.includes(p)) match.players.push(p);
  match.kits[p.id] ??= createPlayerKit(match.classId, kitEnv(match), p);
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
  clearKits(match);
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

/** v0.12.5: lo que hace el [E] de un jugador en una sala (el campamento lo resuelve el flujo). */
function useInRoom(match: SimMatch, p: SimPlayer, facing: number): void {
  if (!currentRoom(match)) return;
  // El muro secreto solo se derriba con una bomba
  if (secretWallNear(match.world, p.body.x, p.body.y)) {
    match.world.events.push({ type: 'roomFx', fx: { k: 'toast', msg: '🧱 El muro está agrietado... Una bomba [2] podría derribarlo.' } });
    return;
  }
  matchInteract(match, p, facing);
}

function useConsumable(match: SimMatch, p: SimPlayer, kind: 'potion' | 'bomb'): void {
  const res = applyMatchAction(match, p, { type: kind });
  match.world.events.push({
    type: 'consumableUsed',
    playerId: p.id,
    kind,
    ok: res.ok,
    reason: res.ok ? null : res.reason,
    heal: res.ok ? (res.heal ?? 0) : 0
  });
}

/** Los botones nuevos de un comando: ataque, secundaria, [E], poción, bomba y habilidades. */
function dispatchCommand(match: SimMatch, p: SimPlayer, kit: PlayerKitSim, cmd: PlayerCommand): void {
  if (wasPressed(cmd, BTN.attack)) kit.primary(cmd.aim);
  if (wasPressed(cmd, BTN.secondary)) kit.secondaryDown();
  if (wasReleased(cmd, BTN.secondary)) kit.secondaryUp();
  if (wasPressed(cmd, BTN.interact)) useInRoom(match, p, cmd.aim);
  if (wasPressed(cmd, BTN.potion)) useConsumable(match, p, 'potion');
  if (wasPressed(cmd, BTN.bomb)) useConsumable(match, p, 'bomb');
  const skills = CLASS_BY_ID[match.classId].skills;
  SKILL_BUTTONS.forEach((btn, i) => {
    if (wasPressed(cmd, btn)) kit.skillDown(skills[i]);
    if (wasReleased(cmd, btn)) kit.skillUp(skills[i]);
  });
}

const heldSkills = new Set<SkillId>();

/** Qué sigue apretado (lo pulsado en este comando también cuenta). */
function reconcileKit(match: SimMatch, kit: PlayerKitSim, cmd: PlayerCommand, fresh: boolean): void {
  const held = { ...cmd, held: cmd.held | (fresh ? cmd.pressed : 0) };
  heldSkills.clear();
  const skills = CLASS_BY_ID[match.classId].skills;
  SKILL_BUTTONS.forEach((btn, i) => {
    if (isHeld(held, btn)) heldSkills.add(skills[i]);
  });
  kit.reconcile({ secondary: isHeld(held, BTN.secondary), skills: heldSkills });
}

const hitIds: string[] = [];

/** Un golpe al jugador: inmunidades (habilidad, depuración), escudo y defensa. */
function hitMatchPlayer(match: SimMatch, p: SimPlayer, stats: PlayerStats, out: SimEvent[], damage: number, fromX?: number, fromY?: number): void {
  const kit = kitOf(match, p);
  hitIds.length = 0;
  if (match.cheats.infiniteHp) hitIds.push('depuracion');
  if (kit?.isInvulnerable()) hitIds.push('habilidad');
  const block = kit ? kit.blockFor(fromX, fromY) : { pct: 0, perfect: false };
  const res = applyPlayerHit(match.run, p.state, { amount: damage, sourceTeam: 'hostil', fromX, fromY }, { defense: stats.defense, block, immuneIds: hitIds }, stats);
  const r = res.result;
  if (r.applied === 'ignorado') return;
  // Guardia de Descarga (escudo maestro Épico): el bloqueo perfecto aturde a los que están cerca
  if (r.blockedPct > 0 && r.perfect && stats.attributes.includes('GUARDIA_DE_DESCARGA')) {
    const rad = BALANCE.shield.perfectStunRadius;
    out.push({ type: 'classFx', by: p.id, fx: { k: 'ring', x: p.body.x, y: p.body.y, radius: 20, color: 0x93c5fd, alpha: 0.6, scale: rad / 20, ms: 280 } });
    for (const e of match.world.enemies) {
      if (Math.hypot(e.body.x - p.body.x, e.body.y - p.body.y) <= rad) stunEnemy(e, BALANCE.shield.perfectStunMs);
    }
  }
  out.push({ type: 'playerHit', playerId: p.id, taken: res.taken, blockedPct: r.blockedPct, perfect: r.perfect, downed: res.downed });
}

/**
 * Lo que un evento le hace a la run: daño al jugador (escudo e inmunidades incluidos), bajas
 * (XP y botín), recolectables, muro secreto y el jefe vencido. Lo que resulta (golpe recibido,
 * XP, sala del jefe limpia) sale como eventos nuevos en `out`.
 */
export function applyMatchEvent(match: SimMatch, ev: SimEvent, stats: PlayerStats = match.stats, out: SimEvent[] = match.world.events): void {
  const p = match.players[0];
  if (!p) return;
  switch (ev.type) {
    case 'enemyStrike':
    case 'bulletHitPlayer':
    case 'bossStrike':
      hitMatchPlayer(match, p, stats, out, ev.damage, ev.fromX, ev.fromY);
      break;
    case 'hazardTouched':
      hitMatchPlayer(match, p, stats, out, ev.damage);
      break;
    case 'enemyKilled': {
      const reward = rewardEnemyKill(match.world, match.run, ev.kind, ev.x, ev.y);
      out.push({ type: 'xpGained', kind: ev.kind, amount: reward.xp, grant: reward.grant, x: ev.x, y: ev.y });
      break;
    }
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
      const res = room ? defeatRoomBoss(match.world, match.run, room, match.floor, Boolean(match.dungeon.bossProfile.isFinal)) : null;
      if (room && res) out.push({ type: 'bossCleared', roomId: room.id, xp: res.xp, grant: res.grant, final: res.final });
      break;
    }
  }
}

const target: EnemyTarget = { x: 0, y: 0, hitR: 0, dodging: false };

/**
 * Un paso de la partida con el comando de cada jugador (por ahora uno). v0.12.5: es EL paso,
 * igual en el navegador y en el servidor: botones nuevos del comando (kit de clase, [E],
 * consumibles), kit, jugador, recolectables, pinchos, acertijo, jefe, bombas, maná, tiempo;
 * luego arbustos, enemigos y si la sala quedó limpia. Devuelve los eventos del paso (ya
 * aplicados a la run).
 */
export function stepMatch(match: SimMatch, cmds: readonly PlayerCommand[], dtMs = match.world.stepMs): SimEvent[] {
  const world = match.world;
  const room = currentRoom(match);
  const stats = (match.stats = matchStats(match));
  const p = match.players[0];
  const cmd = cmds[0];
  const kit = p ? kitOf(match, p) : undefined;
  refreshPlayerSolids(match);
  if (p && cmd && kit) {
    const fresh = cmd.seq !== p.lastSeq;
    kit.aim = cmd.aim;
    if (fresh) dispatchCommand(match, p, kit, cmd);
    reconcileKit(match, kit, cmd, fresh);
    kit.step(dtMs);
    stepPlayer(world, p, cmd, dtMs, { moveSpeed: stats.moveSpeed, movement: kit.movement() });
  }
  stepPickups(world, dtMs);
  if (p && room) {
    stepHazards(world, p);
    if (room.kind === 'PUZZLE' && room.puzzle) match.puzzle.step(room, p, dtMs);
    if (room.kind === 'BOSS') stepBoss(world, p, dtMs);
  }
  stepBombs(world, dtMs);
  regenMana(match.run, dtMs, matchInCombat(match));
  if (match.cheats.infiniteMana) match.run.mana = stats.maxMana;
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
  const extra: SimEvent[] = [];
  for (const ev of events) applyMatchEvent(match, ev, stats, extra);
  events.push(...extra, ...world.events);
  world.events = [];
  return events;
}

/** Pone al jugador en el centro de la sala (o en un punto). */
export function placePlayer(p: SimPlayer, x = ROOM_CENTER_X, y = ROOM_CENTER_Y): void {
  teleportPlayer(p, x, y);
}
