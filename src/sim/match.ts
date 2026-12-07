import { CLASS_BY_ID, type ClassId } from '../data/classCatalog';
import type { SkillId } from '../data/skillCatalog';
import { BALANCE } from '../data/balanceConfig';
import type { GridPos } from '../data/roomTemplates';
import { generateDungeon, type DungeonMap, type DungeonRoom, type MapSizePreset } from '../rules/dungeonGenerator';
import { createHeroRun, createParty, equippedByOther, type PartyState, type RunState } from '../rules/runState';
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
import { adoptPlayer, createPlayer, outOfPlay, stepPlayer, teleportPlayer, type SimPlayer } from './player/playerSim';
import { createPlayerKit, type KitEnv, type PlayerKitSim } from './player/playerKit';
import { setBushes, stepBushes } from './room/bushes';
import { PuzzleSim } from './room/puzzle';
import { defeatRoomBoss, useRoom, type RoomUse } from './room/roomUse';
import { ROOM_CENTER_X, ROOM_CENTER_Y, tileToWorld } from './room/layout';
import { stepCombatRoom } from './room/rooms';
import { coopExtraSpawns } from './room/coopSpawns';
import { addTerrainLayout, applyTerrain, buildRoomTerrain, secretWallNear, setDoorsLocked, stepHazards } from './room/terrain';
import { applyPlayerHit, collectPickup, rewardEnemyKill } from './run/runRules';
import { advanceTime, createWorld, type SimWorld } from './world';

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
  /** Clase del primer jugador (con un jugador: la de la partida). */
  classId: ClassId;
  sizePreset: MapSizePreset;
  floor: number;
  /** v0.13.0: lo que es del grupo. */
  party: PartyState;
  /** v0.13.0: la run de cada héroe (por id de jugador). */
  runs: Record<string, RunState>;
  /** La run del primer jugador (antes de que haya jugadores: la que tendrá). */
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
  /** Estadísticas del primer jugador, recalculadas al empezar cada paso. */
  stats: PlayerStats;
  /** v0.13.0: las de cada héroe. */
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
  /** v0.13.5: daño entre jugadores. Solo se acepta apagado. */
  pvp?: false;
}

export function createMatch(opts: CreateMatchOpts): SimMatch {
  const floor = opts.floor ?? 1;
  const sizePreset = opts.sizePreset ?? 'STANDARD';
  const party = createParty();
  const match: SimMatch = {
    seed: opts.seed,
    classId: opts.classId,
    sizePreset,
    floor,
    party,
    runs: {},
    run: createHeroRun(party, opts.classId),
    dungeon: generateDungeon(opts.seed, { floor, sizePreset }),
    world: createWorld({ seed: `${opts.seed}:piso${floor}` }),
    players: [],
    puzzle: null as unknown as PuzzleSim,
    roomId: null,
    kits: {},
    stats: null as unknown as PlayerStats,
    statsBy: {},
    cheats: { infiniteHp: false, infiniteMana: false },
    pvp: false,
    cronica: opts.cronica ?? { topics: GUEST_POOL.topics, seen: {} }
  };
  match.puzzle = new PuzzleSim(() => match.world);
  match.run.floor = floor;
  match.stats = computePlayerStats(match.run);
  return match;
}

/** Run nueva (otra semilla, mismas clases): vida, nivel, oro y equipo desde cero para todos. */
export function newRun(match: SimMatch, seed: string): void {
  match.seed = seed;
  const party = createParty();
  const classes = match.players.map((p) => classOf(match, p));
  match.party = party;
  match.runs = {};
  match.run = createHeroRun(party, match.classId);
  match.players.forEach((p, i) => {
    match.runs[p.id] = i === 0 ? match.run : createHeroRun(party, classes[i]);
  });
  refreshStats(match);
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

/**
 * Suma un jugador a la partida (en el mundo del piso actual). v0.13.0: con su clase; el primero
 * usa la run que ya tenía la partida y los demás traen la suya (y su equipo inicial a la mochila).
 */
export function addMatchPlayer(match: SimMatch, id: string, x = ROOM_CENTER_X, y = ROOM_CENTER_Y, classId: ClassId = match.classId): SimPlayer {
  const p = createPlayer(match.world, id, x, y);
  bindHeroRun(match, p.id, classId);
  match.players.push(p);
  match.kits[p.id] = createPlayerKit(classId, kitEnv(match, p), p);
  match.statsBy[p.id] = computePlayerStats(match.runs[p.id]);
  return p;
}

/**
 * v0.13.5: un jugador se fue de la partida: su héroe sale (su run y su kit). Lo que llevaba
 * puesto vuelve a estar libre en la mochila común; si cargaba un pilar, lo suelta. Si era el
 * primero, la run "del primer jugador" (`match.run`) pasa al siguiente.
 */
export function removeMatchPlayer(match: SimMatch, id: string): boolean {
  const i = match.players.findIndex((p) => p.id === id);
  if (i < 0 || match.players.length === 1) return false;
  const p = match.players[i];
  match.puzzle.dropCarried(currentRoom(match), id);
  match.players.splice(i, 1);
  const w = match.world.players.indexOf(p);
  if (w >= 0) match.world.players.splice(w, 1);
  delete match.runs[id];
  delete match.kits[id];
  delete match.statsBy[id];
  const first = match.players[0];
  match.run = match.runs[first.id];
  match.classId = match.run.classId;
  refreshStats(match);
  match.world.events.push({ type: 'playerLeft', playerId: id });
  return true;
}

/** La run del héroe que llega: la del primer jugador ya existe; los demás traen una nueva. */
function bindHeroRun(match: SimMatch, id: string, classId: ClassId): void {
  if (match.runs[id]) return;
  if (match.players.length === 0) {
    // El primero con otra clase: la partida empieza con su run (aún no se jugó nada)
    if (classId !== match.classId) {
      match.classId = classId;
      match.party = createParty();
      match.run = createHeroRun(match.party, classId);
    }
    match.runs[id] = match.run;
    return;
  }
  match.runs[id] = createHeroRun(match.party, classId);
}

/** v0.13.0: la run de un héroe. */
export function runOf(match: SimMatch, p: { id: string }): RunState {
  return match.runs[p.id] ?? match.run;
}

/** v0.13.0: las estadísticas de un héroe (de su run, recalculadas en cada paso). */
export function statsOf(match: SimMatch, p: { id: string }): PlayerStats {
  return match.statsBy[p.id] ?? match.stats;
}

/** v0.13.0: la clase de un héroe. */
export function classOf(match: SimMatch, p: { id: string }): ClassId {
  return runOf(match, p).classId;
}

/** Las runs de los héroes, en el orden de los jugadores. */
export function heroRuns(match: SimMatch): RunState[] {
  return match.players.length > 0 ? match.players.map((p) => runOf(match, p)) : [match.run];
}

/** Recalcula las estadísticas de cada héroe (de su run). */
export function refreshStats(match: SimMatch): void {
  for (const p of match.players) match.statsBy[p.id] = computePlayerStats(runOf(match, p));
  const first = match.players[0];
  match.stats = first ? match.statsBy[first.id] : computePlayerStats(match.run);
}

/** Lo que el kit de clase ve de la partida (se lee en cada uso: el mundo cambia por piso). */
function kitEnv(match: SimMatch, p: { id: string }): KitEnv {
  return {
    world: () => match.world,
    run: () => runOf(match, p),
    stats: () => statsOf(match, p),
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
  bindHeroRun(match, p.id, match.classId);
  if (!match.players.includes(p)) match.players.push(p);
  match.kits[p.id] ??= createPlayerKit(classOf(match, p), kitEnv(match, p), p);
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
      // v0.13.4: más jugadores, más enemigos
      for (const ex of coopExtraSpawns(world, room.id, room.combatTemplate.initialEnemies, match.players.length)) {
        spawnEnemy(world, ex.x, ex.y, ex.kind);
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
  return useRoom({ world: match.world, run: runOf(match, p), dungeon: match.dungeon, floor: match.floor, puzzle: match.puzzle }, room, p, facing);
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
  const run = runOf(match, p);
  if (p.downed && (action.type === 'potion' || action.type === 'bomb')) return { ok: false, reason: 'DOWNED' };
  // v0.13.0: la mochila es del grupo, pero lo que lleva puesto un compañero es suyo
  if ((action.type === 'equip' || action.type === 'discard') && equippedByOther(heroRuns(match), run, action.uid)) {
    return { ok: false, reason: 'ALLY_ITEM' };
  }
  const res = applyRunAction(run, action, { inCamp: inCamp(match) });
  if (res.ok && action.type === 'bomb') dropBomb(match.world, p.id, p.body.x, p.body.y + 8);
  return res;
}

/** Estadísticas del primer jugador (de su run). */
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
  const skills = CLASS_BY_ID[classOf(match, p)].skills;
  SKILL_BUTTONS.forEach((btn, i) => {
    if (wasPressed(cmd, btn)) kit.skillDown(skills[i]);
    if (wasReleased(cmd, btn)) kit.skillUp(skills[i]);
  });
}

const heldSkills = new Set<SkillId>();

/** Qué sigue apretado (lo pulsado en este comando también cuenta). */
function reconcileKit(match: SimMatch, p: SimPlayer, kit: PlayerKitSim, cmd: PlayerCommand, fresh: boolean): void {
  const held = { ...cmd, held: cmd.held | (fresh ? cmd.pressed : 0) };
  heldSkills.clear();
  const skills = CLASS_BY_ID[classOf(match, p)].skills;
  SKILL_BUTTONS.forEach((btn, i) => {
    if (isHeld(held, btn)) heldSkills.add(skills[i]);
  });
  kit.reconcile({ secondary: isHeld(held, BTN.secondary), skills: heldSkills });
}

const hitIds: string[] = [];

/** Un golpe al jugador: inmunidades (habilidad, depuración), escudo y defensa. */
function hitMatchPlayer(match: SimMatch, p: SimPlayer, out: SimEvent[], damage: number, fromX?: number, fromY?: number): void {
  if (outOfPlay(p)) return;
  const stats = statsOf(match, p);
  const kit = kitOf(match, p);
  hitIds.length = 0;
  if (match.cheats.infiniteHp) hitIds.push('depuracion');
  if (kit?.isInvulnerable()) hitIds.push('habilidad');
  const block = kit ? kit.blockFor(fromX, fromY) : { pct: 0, perfect: false };
  const res = applyPlayerHit(runOf(match, p), p.state, { amount: damage, sourceTeam: 'hostil', fromX, fromY }, { defense: stats.defense, block, immuneIds: hitIds }, stats);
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
  // v0.13.2: en cooperativo queda caído con 0 de vida (la regla del golpe ya la había repuesto)
  if (res.downed && match.players.length > 1) knockDown(match, p);
  out.push({ type: 'playerHit', playerId: p.id, taken: res.taken, blockedPct: r.blockedPct, perfect: r.perfect, downed: res.downed });
}

/** v0.13.2: un héroe cae (cooperativo): 0 de vida, quieto y fuera del alcance de todo. */
function knockDown(match: SimMatch, p: SimPlayer): void {
  p.downed = true;
  match.puzzle.dropCarried(currentRoom(match), p.id);
  runOf(match, p).hp = 0;
  p.body.vx = 0;
  p.body.vy = 0;
  p.moving = false;
}

/** v0.13.2: la parte de la vida máxima con la que revive un caído. */
export const REVIVE_HP_FRACTION = 0.5;

/** v0.13.2: los caídos reviven (el grupo pasó a otra sala) con la mitad de la vida. */
export function reviveDowned(match: SimMatch): void {
  for (const p of match.players) {
    if (!p.downed) continue;
    p.downed = false;
    const run = runOf(match, p);
    const maxHp = computePlayerStats(run).maxHp;
    run.hp = Math.max(run.hp, Math.ceil(maxHp * REVIVE_HP_FRACTION));
    match.world.events.push({ type: 'playerRevived', playerId: p.id, hp: run.hp });
  }
}

/** v0.13.2: ¿cayeron todos? (solo cuenta con 2 o más jugadores). */
export function allDowned(match: SimMatch): boolean {
  // v0.13.5: los desconectados no cuentan (si cayeron todos los que juegan, cayó el grupo)
  return match.players.length > 1 && match.players.every(outOfPlay) && match.players.some((p) => p.downed);
}

/** El jugador más cercano a un punto (a quién le llega el golpe de un enemigo o del jefe). */
function nearestPlayer(match: SimMatch, x: number, y: number): SimPlayer | null {
  let best: SimPlayer | null = null;
  let bestD = Infinity;
  for (const p of match.players) {
    if (outOfPlay(p)) continue;
    const d = (p.body.x - x) * (p.body.x - x) + (p.body.y - y) * (p.body.y - y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

const playerById = (match: SimMatch, id: string): SimPlayer | null => match.players.find((p) => p.id === id) ?? null;

/**
 * Lo que un evento le hace a la run: daño al jugador (escudo e inmunidades incluidos), bajas
 * (XP y botín), recolectables, muro secreto y el jefe vencido. Lo que resulta (golpe recibido,
 * XP, sala del jefe limpia) sale como eventos nuevos en `out`.
 * v0.13.0: el golpe de un enemigo o del jefe le llega al jugador más cercano (al que perseguía);
 * la bala y los pinchos dicen a quién. La XP va a cada héroe.
 */
export function applyMatchEvent(match: SimMatch, ev: SimEvent, out: SimEvent[] = match.world.events): void {
  if (match.players.length === 0) return;
  switch (ev.type) {
    case 'enemyStrike':
    case 'bossStrike': {
      const p = ev.type === 'bossStrike' && ev.playerId ? playerById(match, ev.playerId) : nearestPlayer(match, ev.fromX, ev.fromY);
      if (p) hitMatchPlayer(match, p, out, ev.damage, ev.fromX, ev.fromY);
      break;
    }
    case 'bulletHitPlayer': {
      const p = playerById(match, ev.playerId);
      if (p) hitMatchPlayer(match, p, out, ev.damage, ev.fromX, ev.fromY);
      break;
    }
    case 'hazardTouched': {
      const p = playerById(match, ev.playerId);
      if (p) hitMatchPlayer(match, p, out, ev.damage);
      break;
    }
    case 'enemyKilled': {
      const reward = rewardEnemyKill(match.world, heroRuns(match), ev.kind, ev.x, ev.y);
      match.players.forEach((p, i) => {
        out.push({ type: 'xpGained', playerId: p.id, kind: ev.kind, amount: reward.xp, grant: reward.grants[i], x: ev.x, y: ev.y });
      });
      break;
    }
    case 'pickupCollected': {
      const p = playerById(match, ev.playerId);
      collectPickup(p ? runOf(match, p) : match.run, ev.kind, ev.amount);
      break;
    }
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
      const res = room ? defeatRoomBoss(match.world, heroRuns(match), room, match.floor, Boolean(match.dungeon.bossProfile.isFinal)) : null;
      if (room && res) {
        const grants: Record<string, (typeof res.grants)[number]> = {};
        match.players.forEach((p, i) => (grants[p.id] = res.grants[i]));
        out.push({ type: 'bossCleared', roomId: room.id, xp: res.xp, grants, final: res.final });
      }
      break;
    }
  }
}

/** Un objetivo por jugador para los enemigos (reutilizados entre pasos). */
const targets: EnemyTarget[] = [];

function enemyTargets(match: SimMatch): EnemyTarget[] {
  let i = 0;
  for (const p of match.players) {
    if (outOfPlay(p)) continue;
    const t = (targets[i++] ??= { id: '', x: 0, y: 0, hitR: 0, dodging: false });
    t.id = p.id;
    t.x = p.body.x;
    t.y = p.body.y;
    t.hitR = p.body.r;
    t.dodging = p.state.dashActiveMs > 0;
  }
  targets.length = i;
  return targets;
}

/**
 * Un paso de la partida con el comando de cada jugador (`cmds[i]` es el de `match.players[i]`;
 * sin comando, ese jugador no hace nada). v0.12.5: es EL paso, igual en el navegador y en el
 * servidor: botones nuevos del comando (kit de clase, [E], consumibles), kit, jugador,
 * recolectables, pinchos, acertijo, jefe, bombas, maná, tiempo; luego arbustos, enemigos y si
 * la sala quedó limpia. Devuelve los eventos del paso (ya aplicados a las runs).
 */
export function stepMatch(match: SimMatch, cmds: readonly (PlayerCommand | undefined)[], dtMs = match.world.stepMs): SimEvent[] {
  const world = match.world;
  const room = currentRoom(match);
  refreshStats(match);
  refreshPlayerSolids(match);
  match.players.forEach((p, i) => {
    const cmd = cmds[i];
    const kit = kitOf(match, p);
    // v0.13.2: el caído solo mira (sus comandos no hacen nada)
    if (p.downed) {
      p.prevX = p.body.x;
      p.prevY = p.body.y;
      p.moving = false;
      if (cmd) p.lastSeq = cmd.seq;
      return;
    }
    if (!cmd || !kit) return;
    const fresh = cmd.seq !== p.lastSeq;
    kit.aim = cmd.aim;
    if (fresh) dispatchCommand(match, p, kit, cmd);
    reconcileKit(match, p, kit, cmd, fresh);
    kit.step(dtMs);
    stepPlayer(world, p, cmd, dtMs, { moveSpeed: statsOf(match, p).moveSpeed, movement: kit.movement() });
  });
  stepPickups(world, dtMs);
  if (room) {
    match.puzzle.tick(dtMs);
    for (const p of match.players) {
      if (outOfPlay(p)) continue;
      stepHazards(world, p);
      if (room.kind === 'PUZZLE' && room.puzzle) match.puzzle.step(room, p, dtMs);
    }
    // El jefe va por el jugador más cercano (en la 0.13.3 sus ataques alcanzan a todos)
    const b = world.boss;
    const focus = b ? nearestPlayer(match, b.body.x, b.body.y) : null;
    if (room.kind === 'BOSS' && focus) stepBoss(world, focus, dtMs);
  }
  stepBombs(world, dtMs);
  const inCombat = matchInCombat(match);
  for (const run of heroRuns(match)) regenMana(run, dtMs, inCombat);
  if (match.cheats.infiniteMana) for (const p of match.players) runOf(match, p).mana = statsOf(match, p).maxMana;
  advanceTime(world);
  if (room) {
    stepBushes(world, dtMs);
    stepEnemies(world, enemyTargets(match), dtMs);
    if (room.kind === 'COMBAT') stepCombatRoom(world, room);
  }
  const events = world.events;
  world.events = [];
  const extra: SimEvent[] = [];
  for (const ev of events) applyMatchEvent(match, ev, extra);
  events.push(...extra, ...world.events);
  world.events = [];
  return events;
}

/** Pone al jugador en el centro de la sala (o en un punto). */
export function placePlayer(p: SimPlayer, x = ROOM_CENTER_X, y = ROOM_CENTER_Y): void {
  teleportPlayer(p, x, y);
}
