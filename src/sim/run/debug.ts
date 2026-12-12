import { CODEX_PAGES } from '../../data/codexPages';
import { FINAL_FLOOR, ROTATION_BOSS_IDS, bossProfileById, type BossArchetypeId, type MapSizePreset } from '../../rules/dungeonGenerator';
import { grantXp } from '../../rules/progression';
import { bossAlive, clearBoss, debugForceNextLock } from '../boss/bossSim';
import { spawnFloorBoss } from '../room/logic/boss';
import { killEnemy } from '../enemySim';
import { applyMatchEvent, currentRoom, newRun, runOf, startFloor, type SimMatch } from '../match';
import type { SimEvent } from '../events';
import { depleteBushes } from '../room/bushes';
import { setDoorsLocked } from '../room/terrain';
import { createFlow, descend, enterCamp, goToRoom, type MatchFlow } from './matchFlow';
import { createPuzzleInstance, puzzleOptionsFor, type PuzzleKind } from '../../rules/puzzleRules';

/**
 * v0.12.6: el PANEL DE DEPURACIÓN (?debug=1) actúa sobre la partida, en el servidor como todo lo
 * demás. El servidor solo las acepta si se lo permiten (en desarrollo, o con `GAME_DEBUG=1`).
 */
export type DebugOp =
  | { op: 'killAll' }
  | { op: 'openDoors' }
  | { op: 'nextFloor' }
  /** v0.18.6: lleva al grupo a una sala de combate del piso que no esté limpia (con enemigos). */
  | { op: 'combatRoom' }
  /** v0.27.0: lleva al grupo a la sala del jefe; con `boss`, ese jefe pasa a ser el del piso (si sigue en pie). */
  | { op: 'bossRoom'; boss?: BossArchetypeId }
  /** v0.22.0: lleva al grupo a una sala de acertijo del piso (si se pide un formato, la sala pasa a ese formato). */
  | { op: 'puzzleRoom'; kind?: PuzzleKind }
  /** v0.20.0: el grupo recibe todas las hojas del Códice (todas las habilidades en Tier III). */
  | { op: 'codexPages' }
  | { op: 'xp'; amount: number }
  | { op: 'cheats'; infiniteHp: boolean; infiniteMana: boolean }
  /** v0.13.2: deja con 1 de vida a quien la pide (o a todos), para probar caer y revivir. */
  | { op: 'lowHp'; all: boolean }
  | { op: 'newRun'; seed: string; floor: number; sizePreset: MapSizePreset };

export const SIZE_PRESETS: readonly MapSizePreset[] = ['COMPACT', 'STANDARD', 'LARGE'];

const toast = (match: SimMatch, msg: string) => match.world.events.push({ type: 'roomFx', fx: { k: 'toast', msg } });

/**
 * Aplica una orden de depuración. Sus eventos quedan en `match.world.events`, ya aplicados a la
 * run como en un paso (v0.12.6: el jefe vencido limpia su sala y deja la trampilla; las bajas dan XP).
 */
export function applyDebugOp(match: SimMatch, flow: MatchFlow, op: DebugOp, by?: string): void {
  runDebugOp(match, flow, op, by);
  const events = match.world.events;
  match.world.events = [];
  const extra: SimEvent[] = [];
  for (const ev of events) applyMatchEvent(match, ev, extra);
  match.world.events = [...events, ...extra, ...match.world.events];
}

function runDebugOp(match: SimMatch, flow: MatchFlow, op: DebugOp, by?: string): void {
  const world = match.world;
  switch (op.op) {
    case 'lowHp':
      for (const p of match.players) {
        if (p.downed || (!op.all && by !== undefined && p.id !== by)) continue;
        runOf(match, p).hp = 1;
      }
      toast(match, op.all ? '[DEBUG] Todos con 1 de vida.' : '[DEBUG] 1 de vida.');
      return;
    case 'killAll': {
      if (match.roomId === null) return;
      // En la sala del jefe: fuerza su siguiente bloqueo (o resuelve el minijuego)
      if (currentRoom(match)?.kind === 'BOSS' && bossAlive(world)) {
        debugForceNextLock(world);
        return;
      }
      depleteBushes(world);
      for (const e of [...world.enemies]) killEnemy(world, e);
      return;
    }
    case 'openDoors':
      if (match.roomId === null) return;
      setDoorsLocked(world, false);
      toast(match, '[DEBUG] Puertas abiertas.');
      return;
    case 'nextFloor':
      // En el campamento entra al piso; en un piso baja al siguiente (pasa por el campamento)
      if (match.roomId === null) {
        goToRoom(match, flow, match.dungeon.startRoomId, null);
        return;
      }
      if (match.floor >= FINAL_FLOOR) {
        toast(match, '[DEBUG] Ya estás en el último piso.');
        return;
      }
      world.events.push({ type: 'roomFx', fx: { k: 'sfx', name: 'puzzleSolved' } });
      descend(match);
      return;
    case 'combatRoom': {
      // La más cercana al inicio que siga con enemigos (desde el campamento también)
      const room = Object.values(match.dungeon.rooms)
        .filter((r) => r.kind === 'COMBAT' && !r.cleared && r.id !== match.roomId)
        .sort((a, b) => a.distanceFromStart - b.distanceFromStart)[0];
      if (!room) {
        toast(match, '[DEBUG] No quedan salas de combate sin limpiar en este piso.');
        return;
      }
      room.discovered = true;
      goToRoom(match, flow, room.id, null);
      toast(match, '[DEBUG] A una sala de combate.');
      return;
    }
    case 'bossRoom': {
      const room = match.dungeon.rooms[match.dungeon.bossRoomId];
      const here = room?.id === match.roomId;
      if (!room || (here && (room.cleared || !op.boss || match.dungeon.bossProfile.isFinal))) {
        toast(match, '[DEBUG] Ya estás en la sala del jefe.');
        return;
      }
      if (op.boss && !room.cleared && !match.dungeon.bossProfile.isFinal) match.dungeon.bossProfile = bossProfileById(op.boss, match.floor);
      // v0.27.1: ya en la sala, cambia al jefe siguiente sin salir
      if (here) {
        clearBoss(world);
        spawnFloorBoss(match);
      } else {
        room.discovered = true;
        goToRoom(match, flow, room.id, null);
      }
      toast(match, `[DEBUG] A la sala del jefe: ${match.dungeon.bossProfile.name}.`);
      return;
    }
    case 'puzzleRoom': {
      const rooms = Object.values(match.dungeon.rooms).filter((r) => r.kind === 'PUZZLE' && r.puzzle && r.id !== match.roomId);
      const room = rooms.find((r) => !op.kind || r.puzzle!.kind === op.kind) ?? rooms[0];
      if (!room) {
        toast(match, '[DEBUG] No hay salas de acertijo en este piso.');
        return;
      }
      // Una sala nueva con su cofre cerrado (con 5 formatos y 3 salas, la depuración reutiliza salas)
      if (op.kind && (room.puzzle!.kind !== op.kind || room.chestOpened)) {
        room.puzzle = createPuzzleInstance(op.kind, `${room.puzzle!.seed}_dbg_${op.kind}_t${world.tick}`, puzzleOptionsFor(match.content));
        room.chestOpened = false;
      }
      room.discovered = true;
      goToRoom(match, flow, room.id, null);
      toast(match, `[DEBUG] A una sala de acertijo (${room.puzzle!.kind}).`);
      return;
    }
    case 'codexPages':
      match.party.pagesOwned = CODEX_PAGES.map((pg) => pg.id);
      toast(match, '[DEBUG] Todas las hojas del Códice: habilidades en Tier III.');
      return;
    case 'xp': {
      // v0.13.0: a cada héroe del grupo
      const amount = Math.max(0, Math.min(5000, Math.round(op.amount)));
      for (const p of match.players) {
        const grant = grantXp(runOf(match, p), amount);
        world.events.push({ type: 'xpGained', playerId: p.id, kind: null, amount, grant, x: p.body.x, y: p.body.y });
      }
      return;
    }
    case 'cheats':
      match.cheats.infiniteHp = op.infiniteHp;
      match.cheats.infiniteMana = op.infiniteMana;
      return;
    case 'newRun':
      newRun(match, op.seed);
      Object.assign(flow, createFlow());
      startFloor(match, Math.max(1, Math.min(FINAL_FLOOR, Math.round(op.floor))), op.sizePreset);
      enterCamp(match);
      return;
  }
}
