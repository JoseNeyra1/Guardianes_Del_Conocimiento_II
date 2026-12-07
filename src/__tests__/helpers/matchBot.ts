import type { DungeonRoom } from '../../rules/dungeonGenerator';
import {
  BTN,
  ROOM_CENTER_X,
  ROOM_CENTER_Y,
  bossAlive,
  debugForceNextLock,
  emptyCommand,
  enterMatchRoom,
  placePlayer,
  stepMatch,
  type PlayerCommand,
  type SimEvent,
  type SimMatch
} from '../../sim';

/**
 * Bot de prueba (v0.11.6, v0.12.0): camina hacia el enemigo o el jefe más cercano (o al centro
 * si no hay ninguno, a esperar los arbustos) y tajea cuando lo tiene cerca. Si se atasca contra
 * una roca, rodea un rato.
 */
/** v0.13.0: `index`: qué jugador de la partida maneja. */
export function makeBot(m: SimMatch, index = 0) {
  let seq = 0;
  let stuckMs = 0;
  let sidestepMs = 0;
  let lastX = 0;
  let lastY = 0;
  return (): PlayerCommand => {
    const p = m.players[index];
    const cmd = emptyCommand(++seq);
    let tx = ROOM_CENTER_X;
    let ty = ROOM_CENTER_Y;
    let best = Infinity;
    let reach = 62;
    for (const e of m.world.enemies) {
      const d = Math.hypot(e.body.x - p.body.x, e.body.y - p.body.y);
      if (d < best) {
        best = d;
        tx = e.body.x;
        ty = e.body.y;
        reach = 62;
      }
    }
    const boss = bossAlive(m.world);
    if (boss) {
      const d = Math.hypot(boss.body.x - p.body.x, boss.body.y - p.body.y);
      if (d < best) {
        best = d;
        tx = boss.body.x;
        ty = boss.body.y;
        reach = 60 + boss.body.r;
      }
    }
    const dx = tx - p.body.x;
    const dy = ty - p.body.y;
    cmd.aim = Math.atan2(dy, dx);
    if (best < reach) {
      cmd.pressed = BTN.attack;
    } else {
      const moved = Math.hypot(p.body.x - lastX, p.body.y - lastY);
      stuckMs = moved < 0.4 ? stuckMs + m.world.stepMs : 0;
      if (stuckMs > 250) {
        sidestepMs = 600;
        stuckMs = 0;
      }
      if (sidestepMs > 0) {
        sidestepMs -= m.world.stepMs;
        cmd.moveX = Math.sign(-dy) || 1;
        cmd.moveY = Math.sign(dx) || 1;
      } else {
        cmd.moveX = Math.abs(dx) > 6 ? Math.sign(dx) : 0;
        cmd.moveY = Math.abs(dy) > 6 ? Math.sign(dy) : 0;
      }
    }
    lastX = p.body.x;
    lastY = p.body.y;
    return cmd;
  };
}

/**
 * Juega la sala con el bot hasta que se limpia (o se acaba el tiempo). En la sala del jefe, si
 * se escuda, resuelve su minijuego con la ayuda de depuración (el test es de recorrido, no de
 * minijuegos).
 */
export function clearRoomWithBot(m: SimMatch, room: DungeonRoom, maxMs = 180_000): { events: SimEvent[]; steps: number } {
  const next = makeBot(m);
  const events: SimEvent[] = [];
  const maxSteps = maxMs / m.world.stepMs;
  let steps = 0;
  while (!room.cleared && steps < maxSteps) {
    const boss = bossAlive(m.world);
    if (boss?.state.phase === 'SHIELDED_MINIGAME') debugForceNextLock(m.world);
    events.push(...stepMatch(m, [next()]));
    steps++;
  }
  return { events, steps };
}

/** Entra a la sala con el jugador en el centro. */
export function enterAt(m: SimMatch, roomId: string, x = ROOM_CENTER_X, y = ROOM_CENTER_Y + 75): DungeonRoom {
  const room = enterMatchRoom(m, roomId);
  if (!room) throw new Error(`sin sala ${roomId}`);
  placePlayer(m.players[0], x, y);
  return room;
}
