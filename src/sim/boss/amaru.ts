import { brokenLockCount } from '../../rules/bossRules';
import {
  ROCK_FALL_MS,
  hitPillarAmaru,
  rockHitsAmaru,
  segmentsAlive,
  type AmaruRock,
  type DerrumbeMinigameState,
  type EmboscadaMinigameState,
  type ReensamblajeMinigameState
} from '../../rules/amaruRules';
import { ROOM_CENTER_X, ROOM_CENTER_Y, ROOM_INNER_H, ROOM_INNER_W, ROOM_INNER_X, ROOM_INNER_Y, tileToWorld } from '../room/layout';
import type { SimWorld } from '../world';
import { ARENA } from './spheres';
import type { BossAttackPattern, BossMinigameDef, MinigameHost, SimBoss } from './types';

/**
 * v0.27.4: EL AMARU DE PIEDRA (jefe final, Forma 1; piso IV). Serpiente gólem de cabeza y cola
 * indestructibles y 3 segmentos intermedios: lo único que recibe daño. Se puede golpear cualquier
 * segmento en pie, pero caen de a uno (del lado de la cola). Entra y sale por 6 Paqarinas: 4 en los
 * costados y 2 al norte. No se aturde.
 *
 * - Tramo 1 (3 segmentos): se desliza en curvas amplias lanzando rocas por los costados y golpea el
 *   suelo con la cola: ondas de agua en línea.
 * - Tramo 2 (2 segmentos): más rápido; se mete en una Paqarina y embiste en línea recta desde otra,
 *   dejando charcos de barro que frenan (Ola de Huayco).
 * - Tramo 3 (1 segmento): encadena embestidas desde los muros y hace brotar géiseres en cruz
 *   (Torrente de Paqarina).
 *
 * Minijuegos: 4800 Derrumbe (rocas que se lanzan), 3600 Emboscada en las Paqarinas, 2400
 * Reensamblaje Hidráulico. v0.27.5: después, el Amaru se parte y se alza el Kuntur Solar (kuntur.ts).
 */

// ---------------------------------------------------------------- cuerpo

/** Cabeza, 3 segmentos y cola. */
export const SNAKE_PARTS = 5;
export const SEG_SPACING = 46;
export const PART_R = [40, 30, 30, 30, 24];
const TAIL = 4;

/** Las 6 Paqarinas (sobre el muro) y hacia dónde se sale de ellas. */
export const PAQARINAS = [
  { x: ROOM_INNER_X, y: tileToWorld(0, 1).y, nx: 1, ny: 0 },
  { x: ROOM_INNER_X, y: tileToWorld(0, 5).y, nx: 1, ny: 0 },
  { x: ROOM_INNER_X + ROOM_INNER_W, y: tileToWorld(0, 1).y, nx: -1, ny: 0 },
  { x: ROOM_INNER_X + ROOM_INNER_W, y: tileToWorld(0, 5).y, nx: -1, ny: 0 },
  { x: tileToWorld(4, 0).x, y: ROOM_INNER_Y, nx: 0, ny: 1 },
  { x: tileToWorld(8, 0).x, y: ROOM_INNER_Y, nx: 0, ny: 1 }
];
/** Un punto dentro de la sala, a `d` px de la boca de la Paqarina. */
export function holePoint(i: number, d: number): { x: number; y: number } {
  const h = PAQARINAS[i];
  return { x: h.x + h.nx * d, y: h.y + h.ny * d };
}

export function isAmaru(b: SimBoss | null): boolean {
  return Boolean(b && b.snake.length === SNAKE_PARTS);
}

/** La serpiente recta hacia arriba desde (x, y). */
export function resetSnake(b: SimBoss, x: number, y: number, dx = 0, dy = -1): void {
  b.snake = [];
  for (let i = 0; i < SNAKE_PARTS; i++) b.snake.push({ x: x + dx * SEG_SPACING * i, y: y + dy * SEG_SPACING * i });
}

/** Cada parte sigue a la anterior a distancia fija. */
export function followSnake(b: SimBoss): void {
  const s = b.snake;
  s[0].x = b.body.x;
  s[0].y = b.body.y;
  for (let i = 1; i < s.length; i++) {
    const dx = s[i].x - s[i - 1].x;
    const dy = s[i].y - s[i - 1].y;
    const d = Math.hypot(dx, dy);
    if (d <= SEG_SPACING) continue;
    s[i].x = s[i - 1].x + (dx / d) * SEG_SPACING;
    s[i].y = s[i - 1].y + (dy / d) * SEG_SPACING;
  }
}

/** Segmentos en pie ahora. */
export function amaruSegments(b: SimBoss): number {
  return segmentsAlive(b.state.hp, b.state.maxHp);
}

/** ¿Esta parte recibe daño? Los segmentos en pie; la cabeza solo si ya no queda ninguno. */
export function isTargetPart(b: SimBoss, i: number): boolean {
  const alive = amaruSegments(b);
  return (i >= 1 && i <= 3 && i <= alive) || (i === 0 && alive === 0);
}

/**
 * La parte del Amaru que toca el círculo (x, y, r), o -1. Si toca varias, la más cercana: la cabeza
 * y la cola protegen lo que tapan.
 */
export function amaruPartAt(b: SimBoss, x: number, y: number, r: number, reach = 6): number {
  if (b.hidden || b.snake.length !== SNAKE_PARTS) return -1;
  let best = -1;
  let bestGap = Infinity;
  for (let i = 0; i < SNAKE_PARTS; i++) {
    const p = b.snake[i];
    const gap = Math.hypot(x - p.x, y - p.y) - PART_R[i];
    if (gap > r + reach || gap >= bestGap) continue;
    best = i;
    bestGap = gap;
  }
  return best;
}

// ---------------------------------------------------------------- barro

export const MUD_R = 40;
const MUD_LIFE_MS = 5200;
const MAX_MUD = 30;

function dropMud(b: SimBoss, x: number, y: number, r = MUD_R, ms = MUD_LIFE_MS): void {
  b.mud.push({ x, y, r, ms });
  if (b.mud.length > MAX_MUD) b.mud.shift();
}

/** Lo que el Amaru hace en cada paso, pelee o no: el barro se seca y el cuerpo sigue a la cabeza. */
export function stepAmaruBody(b: SimBoss, dtMs: number): void {
  if (b.mud.length) {
    for (const m of b.mud) m.ms -= dtMs;
    b.mud = b.mud.filter((m) => m.ms > 0);
  }
  const mg = b.state.activeMinigame;
  if (b.state.phase === 'SHIELDED_MINIGAME' && mg?.kind === 'REENSAMBLAJE') return;
  followSnake(b);
}

// ---------------------------------------------------------------- combate

const ORDERS: BossAttackPattern[][] = [
  ['SLITHER', 'TAIL_SLAM', 'SLITHER', 'TAIL_SLAM'],
  ['SLITHER', 'BURROW', 'TAIL_SLAM', 'BURROW'],
  ['BURROW', 'GEYSERS', 'BURROW', 'GEYSERS']
];
const SPEED = [1, 1.35, 1.55];
const WATER = 0x38bdf8;

function setVel(b: SimBoss, vx: number, vy: number): void {
  b.body.vx = vx;
  b.body.vy = vy;
}

/** Avanza hacia (x, y) a `speed` px/s. Devuelve la distancia que faltaba. */
function steer(b: SimBoss, x: number, y: number, speed: number): number {
  const dx = x - b.body.x;
  const dy = y - b.body.y;
  const d = Math.hypot(dx, dy);
  if (d < 1) setVel(b, 0, 0);
  else setVel(b, (dx / d) * speed, (dy / d) * speed);
  return d;
}

/** Curvas amplias: persigue un punto que gira en una elipse alrededor del centro. */
function slither(b: SimBoss, dtMs: number, mul: number): void {
  b.spiralOffsetRad += (0.75 * mul * dtMs) / 1000;
  const a = b.spiralOffsetRad;
  steer(b, ROOM_CENTER_X + Math.cos(a) * 270, ROOM_CENTER_Y + Math.sin(a) * 140, b.profile.chaseSpeed * 1.7 * mul);
}

function tramo(b: SimBoss): number {
  return Math.min(2, brokenLockCount(b.state));
}

/** Sale de una Paqarina al azar y vuelve a la pelea (al terminar la Emboscada). */
export function amaruEmerge(b: SimBoss): void {
  b.hidden = false;
  b.mark = null;
  b.dashActive = false;
  b.body.x = ROOM_CENTER_X;
  b.body.y = ROOM_CENTER_Y - 40;
  setVel(b, 0, 0);
  resetSnake(b, b.body.x, b.body.y);
}

export function stepAmaruCombat(b: SimBoss, host: MinigameHost, dtMs: number, px: number, py: number): void {
  const t = tramo(b);
  const mul = SPEED[t];
  b.aimAngle = Math.atan2(py - b.body.y, px - b.body.x);
  if (b.hidden && b.pattern !== 'BURROW') amaruEmerge(b);
  b.patternTimerMs -= dtMs;

  if (b.pattern === 'IDLE') {
    slither(b, dtMs, mul * 0.6);
    if (b.patternTimerMs > 0) return;
    const order = ORDERS[t];
    b.pattern = order[b.patternCycleIdx % order.length];
    b.patternCycleIdx++;
    b.subStep = 0;
    b.jetMs = 500;
    b.patternTimerMs = b.pattern === 'SLITHER' ? (t === 0 ? 3600 : 2900) : b.pattern === 'TAIL_SLAM' ? 600 : b.pattern === 'GEYSERS' ? 300 : 2600;
    if (b.pattern === 'BURROW') {
      b.dashChainRemaining = t >= 2 ? 1 : 0;
      b.holeIdx = nearestHole(b.body.x, b.body.y);
    }
    return;
  }

  // Contacto con la cabeza mientras se mueve
  if (!b.hidden) host.strikeWithin(12, (x, y) => Math.hypot(x - b.body.x, y - b.body.y) < PART_R[0] + 14);

  switch (b.pattern) {
    case 'SLITHER':
      slither(b, dtMs, mul);
      b.jetMs -= dtMs;
      if (b.jetMs <= 0) {
        sideRocks(b, host, px, py);
        b.jetMs = t === 0 ? 950 : 800;
      }
      if (b.patternTimerMs <= 0) toIdle(b, 600);
      return;
    case 'TAIL_SLAM':
      slither(b, dtMs, 0.25);
      if (b.patternTimerMs > 0) return;
      tailSlam(b, host, px, py);
      b.subStep++;
      if (b.subStep < (t === 0 ? 1 : 2)) b.patternTimerMs = 900;
      else toIdle(b, 900);
      return;
    case 'GEYSERS':
      slither(b, dtMs, 0.5);
      if (b.patternTimerMs > 0) return;
      host.hazardRect(ARENA.left, py - 28, ROOM_INNER_W, 56, 1000, 18, WATER);
      host.hazardRect(px - 28, ARENA.top, 56, ROOM_INNER_H, 1000, 18, WATER);
      host.fx({ k: 'sfx', name: 'bossShieldLock' });
      b.subStep++;
      if (b.subStep < 2) b.patternTimerMs = 1300;
      else toIdle(b, 900);
      return;
    case 'BURROW':
      stepBurrow(b, host, dtMs, px, py, t, mul);
      return;
    default:
      toIdle(b, 600);
  }
}

function toIdle(b: SimBoss, ms: number): void {
  b.pattern = 'IDLE';
  b.patternTimerMs = ms;
  b.subStep = 0;
  b.dashActive = false;
  b.mark = null;
}

/** Rocas desde los costados de cada segmento en pie (y la cabeza apunta al jugador). */
function sideRocks(b: SimBoss, host: MinigameHost, px: number, py: number): void {
  const heading = Math.atan2(b.body.vy, b.body.vx);
  const alive = amaruSegments(b);
  const speed = b.profile.bulletSpeed * 0.8;
  for (let i = 1; i <= alive; i++) {
    const p = b.snake[i];
    host.fireBullet(p.x, p.y, heading + Math.PI / 2, speed);
    host.fireBullet(p.x, p.y, heading - Math.PI / 2, speed);
  }
  const a = Math.atan2(py - b.body.y, px - b.body.x);
  for (let k = -1; k <= 1; k++) host.fireBullet(b.body.x, b.body.y, a + k * 0.2, speed + 30);
  host.fx({ k: 'sfx', name: 'bossShot' });
}

/** La cola golpea el suelo: una onda de agua avanza en línea hacia el jugador. */
function tailSlam(b: SimBoss, host: MinigameHost, px: number, py: number): void {
  const tail = b.snake[TAIL];
  const a = Math.atan2(py - tail.y, px - tail.x);
  for (let i = 1; i <= 7; i++) {
    const x = tail.x + Math.cos(a) * i * 62;
    const y = tail.y + Math.sin(a) * i * 62;
    if (x < ARENA.left || x > ARENA.right || y < ARENA.top || y > ARENA.bottom) break;
    host.hazardCircle(x, y, 40, 420 + i * 110, 16, WATER);
  }
  host.fx({ k: 'shake', ms: 140, intensity: 0.008 });
  host.fx({ k: 'sfx', name: 'bossShieldLock' });
}

function nearestHole(x: number, y: number): number {
  let best = 0;
  PAQARINAS.forEach((h, i) => {
    if (Math.hypot(x - h.x, y - h.y) < Math.hypot(x - PAQARINAS[best].x, y - PAQARINAS[best].y)) best = i;
  });
  return best;
}

/** Ola de Huayco: entra por una Paqarina, sale por otra y embiste en línea recta. */
function stepBurrow(b: SimBoss, host: MinigameHost, dtMs: number, px: number, py: number, t: number, mul: number): void {
  if (b.subStep === 0) {
    // Va a su Paqarina
    const at = holePoint(b.holeIdx, 30);
    const d = steer(b, at.x, at.y, 360 * mul);
    if (d > 26 && b.patternTimerMs > 0) return;
    setVel(b, 0, 0);
    b.hidden = true;
    b.subStep = 1;
    b.patternTimerMs = t >= 2 ? 450 : 700;
    return;
  }
  if (b.subStep === 1) {
    // Bajo tierra; elige por dónde sale
    setVel(b, 0, 0);
    if (b.patternTimerMs > 0) return;
    const options = PAQARINAS.map((_, i) => i).filter((i) => i !== b.holeIdx);
    b.holeIdx = options[Math.floor(host.random() * options.length)];
    const h = PAQARINAS[b.holeIdx];
    const from = holePoint(b.holeIdx, 44);
    let a = Math.atan2(py - from.y, px - from.x);
    // Siempre hacia adentro de la sala
    if (Math.cos(a) * h.nx + Math.sin(a) * h.ny < 0.35) a = Math.atan2(h.ny, h.nx);
    b.dashDirX = Math.cos(a);
    b.dashDirY = Math.sin(a);
    b.body.x = from.x;
    b.body.y = from.y;
    resetSnake(b, h.x, h.y, 0, 0);
    b.mark = { x: from.x, y: from.y };
    b.subStep = 2;
    b.patternTimerMs = t >= 2 ? 520 : 680;
    host.fx({ k: 'sfx', name: 'bossShieldLock' });
    return;
  }
  if (b.subStep === 2) {
    // Aviso: la línea de la embestida
    setVel(b, 0, 0);
    if (b.patternTimerMs > 0) return;
    b.hidden = false;
    b.dashActive = true;
    b.mark = null;
    b.subStep = 3;
    b.patternTimerMs = 1700;
    b.hoverMs = 0;
    host.fx({ k: 'sfx', name: 'dash' });
    return;
  }
  // Embestida: deja barro (desde el tramo 2) y se detiene contra la pared
  const speed = 540 * Math.sqrt(mul);
  setVel(b, b.dashDirX * speed, b.dashDirY * speed);
  host.strikeWithin(18, (x, y) => Math.hypot(x - b.body.x, y - b.body.y) < PART_R[0] + 16);
  b.hoverMs += dtMs;
  if (t >= 1 && b.hoverMs >= 110) {
    b.hoverMs = 0;
    dropMud(b, b.body.x - b.dashDirX * 30, b.body.y - b.dashDirY * 30);
  }
  const stuck = Math.hypot(b.body.x - b.prevX, b.body.y - b.prevY) < (speed * dtMs) / 1000 / 3;
  if (b.patternTimerMs > 1500 || (!stuck && b.patternTimerMs > 0)) return;
  setVel(b, 0, 0);
  b.dashActive = false;
  if (b.dashChainRemaining > 0) {
    b.dashChainRemaining--;
    b.subStep = 0;
    b.holeIdx = nearestHole(b.body.x, b.body.y);
    b.patternTimerMs = 2200;
  } else toIdle(b, 900);
}

// ---------------------------------------------------------------- Umbral 1: Derrumbe

export const ROCK_R = 16;
/** Desde dónde se agarra una roca. */
export const ROCK_GRAB_R = 54;
const ROCK_SPEED = 640;
const ROCK_RANGE = 620;

/** Casillas libres de las arenas (sin las rocas de los moldes). */
const FREE_CELLS: Array<[number, number]> = [];
for (let c = 1; c <= 11; c++) for (const r of [1, 5]) FREE_CELLS.push([c, r]);
for (const c of [1, 2, 10, 11]) for (const r of [2, 3, 4]) FREE_CELLS.push([c, r]);
for (const r of [2, 3, 4]) FREE_CELLS.push([6, r]);

function freeSpot(host: MinigameHost): { x: number; y: number } {
  const [c, r] = FREE_CELLS[Math.floor(host.random() * FREE_CELLS.length)];
  const p = tileToWorld(c, r);
  return { x: p.x + (host.random() - 0.5) * 24, y: p.y + (host.random() - 0.5) * 24 };
}

function dropRock(host: MinigameHost, rock: AmaruRock, delayMs: number): void {
  const at = freeSpot(host);
  rock.x = at.x;
  rock.y = at.y;
  rock.state = 'cae';
  rock.fallMs = delayMs;
  rock.carrier = '';
  rock.vx = 0;
  rock.vy = 0;
  rock.traveled = 0;
}

/** Recorrido del Amaru por los bordes durante el Derrumbe. */
const PATROL = [
  { x: ARENA.left + 70, y: ARENA.top + 70 },
  { x: ARENA.right - 70, y: ARENA.top + 70 },
  { x: ARENA.right - 70, y: ARENA.bottom - 70 },
  { x: ARENA.left + 70, y: ARENA.bottom - 70 }
];

export const derrumbeMinigame: BossMinigameDef<DerrumbeMinigameState> = {
  final: false,
  inPlace: true,

  build(mg, host) {
    mg.rocks.forEach((r) => dropRock(host, r, r.fallMs));
    host.boss.jetMs = 1800;
    host.boss.subStep = 0;
  },

  update(mg, host, f) {
    const b = host.boss;
    // Patrulla los bordes
    const wp = PATROL[b.subStep % PATROL.length];
    if (steer(b, wp.x, wp.y, 170) < 20) b.subStep++;
    // Géiseres telegrafiados
    b.jetMs -= f.dtMs;
    if (b.jetMs <= 0) {
      host.hazardCircle(f.playerX, f.playerY, 50, 1100, 16, WATER);
      const p = freeSpot(host);
      host.hazardCircle(p.x, p.y, 50, 1300, 16, WATER);
      b.jetMs = 2600;
    }
    const dt = f.dtMs / 1000;
    for (const rock of mg.rocks) {
      if (rock.spent) continue;
      if (rock.state === 'cae') {
        rock.fallMs -= f.dtMs;
        if (rock.fallMs > 0) continue;
        rock.state = 'suelo';
        host.strikeWithin(14, (x, y) => Math.hypot(x - rock.x, y - rock.y) < ROCK_R + 22);
        host.fx({ k: 'boom', x: rock.x, y: rock.y, color: 0xa8a29e });
      } else if (rock.state === 'suelo') {
        // El cuerpo del Amaru la empuja al pasar
        b.snake.forEach((s, i) => {
          const dx = rock.x - s.x;
          const dy = rock.y - s.y;
          const d = Math.hypot(dx, dy) || 1;
          const min = PART_R[i] + ROCK_R + 4;
          if (d >= min) return;
          rock.x = Math.min(ARENA.right - 30, Math.max(ARENA.left + 30, s.x + (dx / d) * min));
          rock.y = Math.min(ARENA.bottom - 30, Math.max(ARENA.top + 30, s.y + (dy / d) * min));
        });
      } else if (rock.state === 'cargada') {
        const p = host.world.players.find((q) => q.id === rock.carrier && !q.downed && !q.away);
        if (!p) {
          rock.state = 'suelo';
          rock.carrier = '';
          continue;
        }
        rock.x = p.body.x;
        rock.y = p.body.y;
      } else {
        rock.x += rock.vx * dt;
        rock.y += rock.vy * dt;
        rock.traveled += ROCK_SPEED * dt;
        if (amaruPartAt(b, rock.x, rock.y, ROCK_R) >= 0) {
          const res = rockHitsAmaru(mg, rock);
          b.mgVersion++;
          host.fx({ k: 'boom', x: rock.x, y: rock.y, color: rock.glyph.colorHex });
          if (res.wrong) {
            host.fail(`✖ La roca de ${rock.glyph.shortName} no cumplía la condición.`);
            return;
          }
          if (res.done) {
            host.succeed('⚡ ¡Rocas correctas! El Amaru se agrieta: ¡pégale a sus segmentos (x2,25)!');
            return;
          }
          host.fx({ k: 'sfx', name: 'puzzleStepOk' });
          host.fx({ k: 'toast', msg: `✔ ¡Roca de ${rock.glyph.shortName}! (${mg.done}/${mg.need})` });
        } else if (rock.traveled > ROCK_RANGE || rock.x < ARENA.left || rock.x > ARENA.right || rock.y < ARENA.top || rock.y > ARENA.bottom) {
          // Falló: se parte y cae otra en cualquier lugar
          host.fx({ k: 'boom', x: rock.x, y: rock.y, color: 0x78716c });
          dropRock(host, rock, ROCK_FALL_MS);
          b.mgVersion++;
        }
      }
    }
  }
};

/** Tecla E en el Derrumbe: agarra la roca en el suelo más cercana. */
export function grabRock(mg: DerrumbeMinigameState, playerId: string, x: number, y: number): boolean {
  if (mg.rocks.some((r) => r.carrier === playerId)) return false;
  let best: AmaruRock | null = null;
  for (const r of mg.rocks) {
    if (r.spent || r.state !== 'suelo') continue;
    const d = Math.hypot(r.x - x, r.y - y);
    if (d <= ROCK_GRAB_R && (!best || d < Math.hypot(best.x - x, best.y - y))) best = r;
  }
  if (!best) return false;
  best.state = 'cargada';
  best.carrier = playerId;
  return true;
}

export function carriedRock(mg: DerrumbeMinigameState, playerId: string): AmaruRock | undefined {
  return mg.rocks.find((r) => r.state === 'cargada' && r.carrier === playerId);
}

/** Clic con una roca en brazos: sale volando. */
export function throwRock(mg: DerrumbeMinigameState, playerId: string, x: number, y: number, angle: number): boolean {
  const rock = carriedRock(mg, playerId);
  if (!rock) return false;
  rock.state = 'vuela';
  rock.carrier = '';
  rock.x = x;
  rock.y = y;
  rock.vx = Math.cos(angle) * ROCK_SPEED;
  rock.vy = Math.sin(angle) * ROCK_SPEED;
  rock.traveled = 0;
  return true;
}

// ---------------------------------------------------------------- Umbral 2: Emboscada

export const HOLE_R = 30;

export const emboscadaMinigame: BossMinigameDef<EmboscadaMinigameState> = {
  final: false,
  inPlace: true,

  build(mg, host) {
    const b = host.boss;
    mg.pillars.forEach((p) => {
      const at = holePoint(p.hole, 30);
      p.x = at.x;
      p.y = at.y;
    });
    b.hidden = true;
    b.body.x = ROOM_CENTER_X;
    b.body.y = ROOM_CENTER_Y;
    setVel(b, 0, 0);
  },

  update(mg, host, f) {
    const b = host.boss;
    setVel(b, 0, 0);
    mg.fireMs -= f.dtMs;
    if (mg.fireMs <= 0) {
      const a = Math.atan2(f.playerY - ROOM_CENTER_Y, f.playerX - ROOM_CENTER_X);
      for (let k = -3; k <= 3; k++) host.fireBullet(ROOM_CENTER_X, ROOM_CENTER_Y, a + k * 0.24, 140);
      host.fx({ k: 'sfx', name: 'bossShot' });
      mg.fireMs = 2400;
    }
    mg.mudMs -= f.dtMs;
    if (mg.mudMs <= 0) {
      dropMud(b, f.playerX, f.playerY, 46, 4200);
      mg.mudMs = 2700;
    }
  },

  hit(mg, host, x, y, r) {
    const b = host.boss;
    if (b.orbSwingGuard) return false;
    const idx = mg.pillars.findIndex((p) => !p.broken && Math.hypot(x - p.x, y - p.y) <= r + HOLE_R);
    if (idx < 0) return false;
    b.orbSwingGuard = true;
    const p = mg.pillars[idx];
    const res = hitPillarAmaru(mg, idx);
    b.mgVersion++;
    host.fx({ k: 'boom', x: p.x, y: p.y, color: res === 'reset' ? 0xef4444 : 0xfacc15 });
    if (res === 'done') {
      host.succeed('⚡ ¡Paqarinas selladas en orden! El Amaru sale aturdido de la tierra: ¡pégale (x2,25)!');
    } else if (res === 'ok') {
      host.fx({ k: 'sfx', name: 'puzzleStepOk' });
      host.fx({ k: 'toast', msg: `✔ Paqarina de ${p.glyph.shortName} sellada (${mg.next}/${mg.order.length}).` });
    } else if (res === 'reset') {
      // Ráfaga de castigo desde ese hueco
      const h = PAQARINAS[p.hole];
      const a = Math.atan2(h.ny, h.nx);
      for (let k = -2; k <= 2; k++) host.fireBullet(p.x, p.y, a + k * 0.3, 240);
      host.fx({ k: 'sfx', name: 'puzzleFail' });
      host.fx({ k: 'toast', msg: `✖ ${p.glyph.shortName} no iba ahora: las Paqarinas se abren de nuevo. ${mg.desc ? 'Del más reciente al más antiguo.' : 'Del más antiguo al más reciente.'}` });
    }
    return true;
  }
};

// ---------------------------------------------------------------- Umbral 3: Reensamblaje

export const STONE_R = 26;
export const ALTAR_R = 34;
/** El núcleo: si una piedra llega, el Amaru se reensambla. */
export const CORE_R = 34;
const PULL = 11;
const PUSH = 300;
const MAX_STONE_SPEED = 430;
export const ALTAR_CELLS: Array<[number, number]> = [
  [1, 1],
  [11, 1],
  [1, 5],
  [11, 5]
];

export const reensamblajeMinigame: BossMinigameDef<ReensamblajeMinigameState> = {
  final: false,
  inPlace: true,

  build(mg, host) {
    mg.stones.forEach((s, i) => {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 3;
      s.x = ROOM_CENTER_X + Math.cos(a) * 190;
      s.y = ROOM_CENTER_Y + Math.sin(a) * 175;
    });
    mg.altars.forEach((a, i) => {
      const p = tileToWorld(...ALTAR_CELLS[i]);
      a.x = p.x;
      a.y = p.y;
    });
    const b = host.boss;
    b.hidden = false;
    setVel(b, 0, 0);
  },

  update(mg, host, f) {
    const b = host.boss;
    const dt = f.dtMs / 1000;
    // La cabeza y la cola rodean la sala por separado
    setVel(b, 0, 0);
    b.spiralOffsetRad += 0.7 * dt;
    const a = b.spiralOffsetRad;
    const at = (k: number) => ({ x: ROOM_CENTER_X + Math.cos(k) * 330, y: ROOM_CENTER_Y + Math.sin(k) * 180 });
    const head = at(a);
    b.body.x = head.x;
    b.body.y = head.y;
    for (let i = 0; i < 4; i++) b.snake[i] = at(a - i * 0.17);
    b.snake[TAIL] = at(a + Math.PI);
    mg.fireMs -= f.dtMs;
    if (mg.fireMs <= 0) {
      const ah = Math.atan2(f.playerY - head.y, f.playerX - head.x);
      for (let k = -1; k <= 1; k++) host.fireBullet(head.x, head.y, ah + k * 0.22, 200);
      const tail = b.snake[TAIL];
      host.fireBullet(tail.x, tail.y, Math.atan2(f.playerY - tail.y, f.playerX - tail.x), 200);
      host.fx({ k: 'sfx', name: 'bossShot' });
      mg.fireMs = 1300;
    }
    for (const s of mg.stones) {
      if (s.anchored) continue;
      const dx = ROOM_CENTER_X - s.x;
      const dy = ROOM_CENTER_Y - s.y;
      const d = Math.hypot(dx, dy) || 1;
      const k = Math.exp(-2.4 * dt);
      s.vx *= k;
      s.vy *= k;
      s.x += (s.vx + (dx / d) * PULL) * dt;
      s.y += (s.vy + (dy / d) * PULL) * dt;
      // Rebota en las paredes
      if (s.x < ARENA.left + STONE_R || s.x > ARENA.right - STONE_R) {
        s.vx = -s.vx * 0.6;
        s.x = Math.min(ARENA.right - STONE_R, Math.max(ARENA.left + STONE_R, s.x));
      }
      if (s.y < ARENA.top + STONE_R || s.y > ARENA.bottom - STONE_R) {
        s.vy = -s.vy * 0.6;
        s.y = Math.min(ARENA.bottom - STONE_R, Math.max(ARENA.top + STONE_R, s.y));
      }
      const altar = mg.altars.find((q) => q.glyph.id === s.glyph.id);
      if (altar && Math.hypot(s.x - altar.x, s.y - altar.y) <= ALTAR_R + 8) {
        s.anchored = true;
        s.x = altar.x;
        s.y = altar.y;
        s.vx = 0;
        s.vy = 0;
        b.mgVersion++;
        host.fx({ k: 'boom', x: s.x, y: s.y, color: s.glyph.colorHex });
        if (mg.stones.every((q) => q.anchored)) {
          host.succeed('⚡ ¡Las 3 piedras ancladas! El Amaru no puede rearmarse: ¡pégale a la cabeza (x2,25)!');
          return;
        }
        host.fx({ k: 'sfx', name: 'puzzleStepOk' });
        host.fx({ k: 'toast', msg: `✔ ${s.relic} quedó anclada en el altar de ${s.glyph.shortName}.` });
      } else if (d <= CORE_R) {
        host.fail('✖ Una piedra llegó al núcleo: el Amaru se reensambló.');
        return;
      }
    }
  },

  hit(mg, host, x, y, r, from) {
    const b = host.boss;
    if (b.orbSwingGuard) return false;
    const s = mg.stones.find((q) => !q.anchored && Math.hypot(x - q.x, y - q.y) <= r + STONE_R);
    if (!s) return false;
    b.orbSwingGuard = true;
    let dx = s.x - from.x;
    let dy = s.y - from.y;
    if (Math.hypot(dx, dy) < 1) {
      dx = s.x - x;
      dy = s.y - y;
    }
    const d = Math.hypot(dx, dy) || 1;
    s.vx += (dx / d) * PUSH;
    s.vy += (dy / d) * PUSH;
    const v = Math.hypot(s.vx, s.vy);
    if (v > MAX_STONE_SPEED) {
      s.vx *= MAX_STONE_SPEED / v;
      s.vy *= MAX_STONE_SPEED / v;
    }
    host.fx({ k: 'boom', x: s.x, y: s.y, color: 0x94a3b8 });
    return true;
  }
};

/** ¿El Amaru tiene un minijuego de rocas activo? (para la tecla E y el clic) */
export function derrumbeOf(world: SimWorld): DerrumbeMinigameState | null {
  const b = world.boss;
  const mg = b && !b.defeated && b.state.phase === 'SHIELDED_MINIGAME' ? b.state.activeMinigame : null;
  return mg?.kind === 'DERRUMBE' ? mg : null;
}
