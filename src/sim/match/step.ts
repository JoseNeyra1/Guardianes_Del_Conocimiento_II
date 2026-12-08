import { regenMana } from '../../rules/mana';
import type { PlayerCommand } from '../commands';
import { stepBombs } from '../bombs';
import { stepEnemies, type EnemyTarget } from '../enemySim';
import type { SimEvent } from '../events';
import { stepPickups } from '../pickups';
import { outOfPlay, stepPlayer } from '../player/playerSim';
import { stepBushes } from '../room/bushes';
import { SIM_ROOMS } from '../room/logic';
import { stepHazards } from '../room/terrain';
import { advanceTime } from '../world';
import type { SimMatch } from './types';
import { runOf, statsOf, heroRuns, refreshStats, kitOf } from './players';
import { currentRoom, refreshPlayerSolids, matchInCombat } from './rooms';
import { dispatchCommand, reconcileKit } from './commands';
import { applyMatchEvent } from './events';

// v0.14.8: EL paso de la partida (`stepMatch`), igual en el navegador y en el servidor.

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
    kit.aimDist = cmd.aimDist;
    if (fresh) dispatchCommand(match, p, kit, cmd);
    reconcileKit(match, p, kit, cmd, fresh);
    kit.step(dtMs);
    stepPlayer(world, p, cmd, dtMs, { moveSpeed: statsOf(match, p).moveSpeed, movement: kit.movement() });
  });
  stepPickups(world, dtMs);
  if (room) {
    match.puzzle.tick(dtMs);
    for (const p of match.players) if (!outOfPlay(p)) stepHazards(world, p);
    // v0.14.2: lo propio de la sala (acertijo, jefe)
    SIM_ROOMS[room.kind].step?.(match, room, dtMs);
  }
  stepBombs(world, dtMs);
  const inCombat = matchInCombat(match);
  for (const run of heroRuns(match)) regenMana(run, dtMs, inCombat);
  if (match.cheats.infiniteMana) for (const p of match.players) runOf(match, p).mana = statsOf(match, p).maxMana;
  advanceTime(world);
  if (room) {
    stepBushes(world, dtMs);
    stepEnemies(world, enemyTargets(match), dtMs);
    SIM_ROOMS[room.kind].settle?.(match, room);
  }
  const events = world.events;
  world.events = [];
  const extra: SimEvent[] = [];
  for (const ev of events) applyMatchEvent(match, ev, extra);
  events.push(...extra, ...world.events);
  world.events = [];
  return events;
}
