import type { ClassId } from '../../data/classCatalog';
import { createHeroRun, type HeroRun, type RunState } from '../../rules/runState';
import { computePlayerStats, type PlayerStats } from '../../rules/stats';
import { addMana } from '../../rules/mana';
import { adoptPlayer, createPlayer, teleportPlayer, type SimPlayer } from '../player/playerSim';
import { createPlayerKit } from '../classes/registry';
import type { KitEnv, PlayerKitSim } from '../player/playerKit';
import { SIM_ROOMS } from '../room/logic';
import { ROOM_CENTER_X, ROOM_CENTER_Y } from '../room/layout';
import type { SimMatch } from './types';
import { breakRoomRocks, currentRoom } from './rooms';

// v0.14.8: los jugadores de la partida: agregar, quitar, adoptar, su run, sus estadísticas y su kit.

/**
 * Suma un jugador a la partida (en el mundo del piso actual). v0.13.0: con su clase; cada héroe
 * trae su run (y su equipo inicial va a la mochila común).
 */
export function addMatchPlayer(match: SimMatch, id: string, x = ROOM_CENTER_X, y = ROOM_CENTER_Y, classId: ClassId = match.defaultClassId): SimPlayer {
  const p = createPlayer(match.world, id, x, y);
  bindHeroRun(match, p.id, classId);
  match.players.push(p);
  match.kits[p.id] = createPlayerKit(classId, kitEnv(match, p), p);
  match.statsBy[p.id] = computePlayerStats(match.runs[p.id]);
  return p;
}

/**
 * v0.13.5: un jugador se fue de la partida: su héroe sale (su run y su kit). Lo que llevaba
 * puesto vuelve a estar libre en la mochila común; si cargaba un pilar, lo suelta. v0.14.0: los
 * demás no cambian nada (no hay run "del primer jugador" que pasar al siguiente).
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
  refreshStats(match);
  match.world.events.push({ type: 'playerLeft', playerId: id });
  return true;
}

/** La run del héroe que llega: si no la tiene (no venía de una foto), una nueva con su clase. */
function bindHeroRun(match: SimMatch, id: string, classId: ClassId): void {
  if (match.runs[id]) return;
  match.runs[id] = createHeroRun(match.party, classId);
}

/** v0.13.0: la run de un héroe. v0.14.0: si el jugador no tiene run es un error, no se presta otra. */
export function runOf(match: SimMatch, p: { id: string }): RunState {
  const run = match.runs[p.id];
  if (!run) throw new Error(`[sim] el jugador ${p.id} no tiene run en la partida`);
  return run;
}

/** v0.13.0: las estadísticas de un héroe (de su run, recalculadas en cada paso). */
export function statsOf(match: SimMatch, p: { id: string }): PlayerStats {
  return (match.statsBy[p.id] ??= computePlayerStats(runOf(match, p)));
}

/** v0.13.0: la clase de un héroe. */
export function classOf(match: SimMatch, p: { id: string }): ClassId {
  return runOf(match, p).classId;
}

/** Las runs de los héroes, en el orden de los jugadores (vacío si aún no hay jugadores). */
export function heroRuns(match: SimMatch): RunState[] {
  return match.players.map((p) => runOf(match, p));
}

/** Recalcula las estadísticas de cada héroe (de su run). */
export function refreshStats(match: SimMatch): void {
  for (const p of match.players) match.statsBy[p.id] = computePlayerStats(runOf(match, p));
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
      const from = match.players.find((q) => q.id === p.id)?.body;
      return Boolean(room && SIM_ROOMS[room.kind].swordHit?.(match, room, x, y, r, from));
    },
    breakRocks: (x, y, r) => breakRoomRocks(match, x, y, r),
    healPlayer: (id, amount) => {
      const q = match.players.find((x) => x.id === id);
      const run = match.runs[id];
      if (!q || !run || q.downed || amount <= 0) return 0;
      const before = run.hp;
      run.hp = Math.min(statsOf(match, q).maxHp, run.hp + amount);
      return Math.round(run.hp - before);
    },
    giveMana: (id, amount) => {
      const q = match.players.find((x) => x.id === id);
      const run = match.runs[id];
      if (!q || !run || q.downed || amount <= 0) return 0;
      return addMana(run, amount);
    },
    missingHp: (id) => {
      const run = match.runs[id];
      return run ? Math.max(0, statsOf(match, { id }).maxHp - run.hp) : 0;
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
  bindHeroRun(match, p.id, match.defaultClassId);
  if (!match.players.includes(p)) match.players.push(p);
  match.kits[p.id] ??= createPlayerKit(classOf(match, p), kitEnv(match, p), p);
  adoptPlayer(match.world, p);
}

/** Pone al jugador en el centro de la sala (o en un punto). */
export function placePlayer(p: SimPlayer, x = ROOM_CENTER_X, y = ROOM_CENTER_Y): void {
  teleportPlayer(p, x, y);
}
