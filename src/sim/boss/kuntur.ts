import { brokenLockCount } from '../../rules/bossRules';
import {
  MAGMA_READ_MS,
  MAGMA_WAVES,
  hitIntiOrb,
  kunturForm,
  magmaPrompt,
  type IntiMinigameState,
  type MagmaTidesMinigameState
} from '../../rules/kunturRules';
import { emit } from '../events';
import { outOfPlay } from '../player/playerSim';
import { ROOM_CENTER_X, ROOM_CENTER_Y, ROOM_INNER_H, ROOM_INNER_W, ROOM_INNER_X, ROOM_INNER_Y } from '../room/layout';
import type { SimWorld } from '../world';
import { stepAmaruCombat } from './amaru';
import { LANE_H, laneAt } from './tejedora';
import type { BossAttackPattern, BossFx, BossMinigameDef, MinigameHost, SimBoss } from './types';

/**
 * v0.27.5: EL KUNTUR SOLAR (jefe final, Forma 2; de 2400 a 0). Al bajar de 2400 tras el tercer
 * umbral, el Amaru se parte en la lava y se alza el Kuntur sobre una caldera de magma:
 *
 * - Suelo de magma: quema al pisarlo (daño y quemadura unos segundos).
 * - 8 Nodos Térmicos: pararse en uno protege del magma y ancla contra el viento. El dash sobre un
 *   nodo te lleva al nodo más cercano en la dirección en que apuntas, y ese nodo se enfría unos
 *   segundos.
 * - Tramo 4 (2400 → 1200): Vientos Ígneos que empujan hacia el magma, embestidas rasantes
 *   telegrafiadas y abanicos de plumas.
 * - Tramo 5 (1200 → 600): tornados de fuego que cruzan la sala y embestidas dobles.
 * - Tramo 6 (600 → 0, Ocaso de Inti): en el centro, ráfagas de plumas en espiral y pausas para
 *   enfriarse, mientras caen bolas de fuego telegrafiadas por toda la arena.
 *
 * Minijuegos: 1200 Mareas de Magma con Vendaval; 600 Renacimiento de Inti.
 */

const LEFT = ROOM_INNER_X;
const RIGHT = ROOM_INNER_X + ROOM_INNER_W;
const TOP = ROOM_INNER_Y;
const BOTTOM = ROOM_INNER_Y + ROOM_INNER_H;
const FIRE = 0xf97316;
const GOLD = 0xfacc15;

export const KUNTUR_NAME = 'Kuntur Solar';

/** El nombre del jefe ahora (el final cambia de forma). */
export function bossName(b: SimBoss): string {
  return b.form === 2 ? KUNTUR_NAME : b.profile.name;
}

// ---------------------------------------------------------------- caldera

export const NODE_R = 30;
/** Enfriamiento de un nodo tras usarlo para un dash. */
export const NODE_CD_MS = 3200;
/** Hasta dónde se mira, desde la dirección del dash, para elegir el nodo (coseno mínimo). */
const NODE_AIM_COS = 0.5;
/** Los nodos, al centro de cada carril, fuera de las rocas de los moldes. */
const NODE_SPOTS: Array<{ x: number; y: number }> = [];
for (const x of [290, 910]) for (let i = 0; i < 4; i++) NODE_SPOTS.push({ x, y: TOP + LANE_H * (i + 0.5) });
/** Los charcos de magma. */
const MAGMA_SPOTS = [
  { x: 600, y: TOP + 60, r: 54 },
  { x: 600, y: BOTTOM - 60, r: 54 },
  { x: 410, y: 290, r: 46 },
  { x: 790, y: 290, r: 46 },
  { x: 410, y: 510, r: 46 },
  { x: 790, y: 510, r: 46 }
];
const MAGMA_DAMAGE = 8;
const BURN_MS = 1500;
const BURN_TICK_MS = 500;
const BURN_DAMAGE = 2;
/** Fuera del anillo dorado, durante el Renacimiento de Inti. */
const SUPERNOVA_DAMAGE = 9;

/** Empuje de los Vientos Ígneos y del vendaval de las Mareas de Magma (px/s; caminar va entre 230 y 260). */
export const GUST_PUSH = 140;
export const GALE_PUSH = 120;

/** El nodo activo sobre el que está el punto (x, y), o -1. */
export function nodeAt(b: SimBoss, x: number, y: number, r = 0): number {
  return b.nodes.findIndex((n) => n.cdMs <= 0 && Math.hypot(x - n.x, y - n.y) <= NODE_R + r * 0.5);
}

/** ¿Pisa magma? */
export function onMagma(b: SimBoss, x: number, y: number, r: number): boolean {
  return b.magma.some((m) => Math.hypot(x - m.x, y - m.y) <= m.r + r * 0.3);
}

/**
 * Dash sobre un Nodo Térmico: salta al nodo más cercano en la dirección (dx, dy). Devuelve el nodo
 * de destino, o null si no hay (entonces es un dash normal).
 */
export function nodeDashTarget(b: SimBoss, x: number, y: number, r: number, dx: number, dy: number): { from: number; to: number } | null {
  if (b.form !== 2) return null;
  const from = nodeAt(b, x, y, r);
  if (from < 0) return null;
  let best = -1;
  let bestD = Infinity;
  b.nodes.forEach((n, i) => {
    if (i === from || n.cdMs > 0) return;
    const tx = n.x - x;
    const ty = n.y - y;
    const d = Math.hypot(tx, ty);
    if (d < 1 || (tx * dx + ty * dy) / d < NODE_AIM_COS || d >= bestD) return;
    best = i;
    bestD = d;
  });
  return best < 0 ? null : { from, to: best };
}

/** El Amaru se parte en la lava y se alza el Kuntur. */
export function startKuntur(world: SimWorld, b: SimBoss, fx: (f: BossFx) => void): void {
  b.form = 2;
  b.snake = [];
  b.hidden = false;
  b.mud = [];
  b.mark = null;
  b.dashActive = false;
  b.hazards = [];
  b.magma = MAGMA_SPOTS.map((m) => ({ ...m }));
  b.nodes = NODE_SPOTS.map((n) => ({ ...n, cdMs: 0 }));
  b.gust = null;
  b.tornados = [];
  b.burns = [];
  b.body.x = ROOM_CENTER_X;
  b.body.y = TOP + 120;
  b.body.vx = 0;
  b.body.vy = 0;
  b.pattern = 'IDLE';
  b.patternTimerMs = 1800;
  b.patternCycleIdx = 0;
  b.subStep = 0;
  world.enemyBullets = world.enemyBullets.filter((x) => x.look !== 'boss');
  fx({ k: 'shake', ms: 600, intensity: 0.02 });
  fx({ k: 'boom', x: ROOM_CENTER_X, y: ROOM_CENTER_Y, color: FIRE });
  fx({ k: 'sfx', name: 'bossShieldLock' });
  fx({ k: 'toast', msg: '🌋 ¡El Amaru se parte en la lava! Se alza el KUNTUR SOLAR. El magma quema: párate en los Nodos Térmicos y usa el dash para saltar entre ellos.' });
}

/** ¿Toca pasar a la Forma 2 ahora? */
export function kunturDue(b: SimBoss): boolean {
  return Boolean(b.profile.isFinal) && b.form !== 2 && kunturForm(b.state);
}

function hurt(world: SimWorld, playerId: string, damage: number): void {
  emit(world.events, { type: 'hazardTouched', playerId, damage });
}

/**
 * Lo que la caldera hace en cada paso: los nodos se recargan, los tornados avanzan, el viento se
 * apaga, y el magma (o la supernova) quema a quien lo pisa.
 */
export function stepKunturArena(world: SimWorld, b: SimBoss, host: MinigameHost, dtMs: number): void {
  for (const n of b.nodes) if (n.cdMs > 0) n.cdMs = Math.max(0, n.cdMs - dtMs);
  if (b.gust) {
    if (b.gust.warnMs > 0) b.gust.warnMs -= dtMs;
    else b.gust.ms -= dtMs;
    if (b.gust.ms <= 0) b.gust = null;
  }
  if (b.tornados.length) {
    const dt = dtMs / 1000;
    for (const t of b.tornados) {
      t.x += t.vx * dt;
      t.y += t.vy * dt;
      host.strikeWithin(14, (x, y) => Math.hypot(x - t.x, y - t.y) < TORNADO_R + 12);
    }
    b.tornados = b.tornados.filter((t) => t.x > LEFT - 60 && t.x < RIGHT + 60 && t.y > TOP - 60 && t.y < BOTTOM + 60);
  }
  // Quemaduras en curso
  for (const burn of b.burns) {
    burn.ms -= dtMs;
    burn.tickMs -= dtMs;
    if (burn.tickMs <= 0 && burn.ms > 0) {
      burn.tickMs = BURN_TICK_MS;
      hurt(world, burn.id, BURN_DAMAGE);
    }
  }
  b.burns = b.burns.filter((x) => x.ms > 0);

  const mg = b.state.phase === 'SHIELDED_MINIGAME' ? b.state.activeMinigame : null;
  const inti = mg?.kind === 'RENACIMIENTO_INTI' ? mg : null;
  for (const p of world.players) {
    if (outOfPlay(p) || p.state.dashActiveMs > 0) continue;
    const { x, y, r } = p.body;
    let dmg = 0;
    if (inti) {
      const ring = intiRing(inti);
      if (Math.hypot(x - ring.x, y - ring.y) > RING_R) dmg = SUPERNOVA_DAMAGE;
    } else if (onMagma(b, x, y, r) && nodeAt(b, x, y, r) < 0) dmg = MAGMA_DAMAGE;
    if (dmg <= 0) continue;
    hurt(world, p.id, dmg);
    const burn = b.burns.find((q) => q.id === p.id);
    if (burn) burn.ms = BURN_MS;
    else b.burns.push({ id: p.id, ms: BURN_MS, tickMs: BURN_TICK_MS });
  }
}

/** Empuje del Kuntur sobre (x, y): los Vientos Ígneos y el vendaval de las Mareas. El que está en un nodo no se mueve. */
export function kunturPush(b: SimBoss, x: number, y: number, r: number, vel: { vx: number; vy: number }): void {
  if (b.form !== 2 || nodeAt(b, x, y, r) >= 0) return;
  if (b.gust && b.gust.warnMs <= 0) {
    vel.vx += b.gust.dx * GUST_PUSH;
    vel.vy += b.gust.dy * GUST_PUSH;
  }
  const mg = b.state.phase === 'SHIELDED_MINIGAME' ? b.state.activeMinigame : null;
  if (mg?.kind === 'MAREAS_MAGMA') vel.vy += mg.wind * GALE_PUSH;
}

// ---------------------------------------------------------------- combate

export const TORNADO_R = 34;
const ORDERS: BossAttackPattern[][] = [
  ['GUST', 'SWOOP', 'FEATHERS', 'SWOOP'],
  ['TORNADO', 'SWOOP', 'FEATHERS', 'TORNADO', 'SWOOP'],
  ['FEATHERS', 'COOLDOWN']
];

/** 0: tramo 4; 1: tramo 5; 2: tramo 6 (Ocaso de Inti). */
function tramo(b: SimBoss): number {
  return Math.max(0, Math.min(2, brokenLockCount(b.state) - 3));
}

function setVel(b: SimBoss, vx: number, vy: number): void {
  b.body.vx = vx;
  b.body.vy = vy;
}

function steer(b: SimBoss, x: number, y: number, speed: number): number {
  const dx = x - b.body.x;
  const dy = y - b.body.y;
  const d = Math.hypot(dx, dy);
  if (d < 2) setVel(b, 0, 0);
  else setVel(b, (dx / d) * Math.min(speed, d * 6), (dy / d) * Math.min(speed, d * 6));
  return d;
}

/** Planea sobre la parte de arriba (o en el centro, en el Ocaso). */
function hover(b: SimBoss, dtMs: number, t: number): void {
  b.hoverMs += dtMs;
  if (t >= 2) {
    steer(b, ROOM_CENTER_X, ROOM_CENTER_Y, 260);
    return;
  }
  steer(b, ROOM_CENTER_X + Math.sin(b.hoverMs * 0.0008) * 230, TOP + 110 + Math.sin(b.hoverMs * 0.002) * 20, 260);
}

function toIdle(b: SimBoss, ms: number): void {
  b.pattern = 'IDLE';
  b.patternTimerMs = ms;
  b.subStep = 0;
  b.dashActive = false;
  b.mark = null;
}

/** Abanico de plumas incendiarias hacia el jugador. */
function featherFan(b: SimBoss, host: MinigameHost, px: number, py: number, n: number, spread: number, speed: number): void {
  const a = Math.atan2(py - b.body.y, px - b.body.x);
  for (let k = 0; k < n; k++) host.fireBullet(b.body.x, b.body.y, a + (k - (n - 1) / 2) * spread, speed);
  host.fx({ k: 'sfx', name: 'bossShot' });
}

export function stepKunturCombat(b: SimBoss, host: MinigameHost, dtMs: number, px: number, py: number): void {
  const t = tramo(b);
  b.aimAngle = Math.atan2(py - b.body.y, px - b.body.x);
  b.patternTimerMs -= dtMs;

  // Ocaso de Inti: bolas de fuego sin parar
  if (t >= 2) {
    b.jetMs -= dtMs;
    if (b.jetMs <= 0) {
      b.kIdx = (b.kIdx + 1) % 3;
      const aim = b.kIdx === 0;
      const x = aim ? px : LEFT + 50 + host.random() * (ROOM_INNER_W - 100);
      const y = aim ? py : TOP + 50 + host.random() * (ROOM_INNER_H - 100);
      host.hazardCircle(x, y, 46, 1100, 16, FIRE);
      b.jetMs = 620;
    }
  }

  if (b.pattern === 'IDLE') {
    hover(b, dtMs, t);
    if (b.patternTimerMs > 0) return;
    const order = ORDERS[t];
    b.pattern = order[b.patternCycleIdx % order.length];
    b.patternCycleIdx++;
    b.subStep = 0;
    b.kMs = 0;
    if (b.pattern === 'SWOOP') {
      b.dashChainRemaining = t >= 1 ? 1 : 0;
      aimSwoop(b, host, px, py, t);
    } else if (b.pattern === 'GUST') {
      startGust(b, px, py);
      b.patternTimerMs = 3000;
    } else if (b.pattern === 'TORNADO') {
      spawnTornados(b, host, py);
      b.patternTimerMs = 900;
    } else if (b.pattern === 'FEATHERS') {
      b.patternTimerMs = t >= 2 ? 2600 : 0;
    } else if (b.pattern === 'COOLDOWN') {
      b.patternTimerMs = 1700;
      host.fx({ k: 'toast', msg: '💨 El Kuntur se enfría: ¡es tu momento!' });
    }
    return;
  }

  // Contacto con el cuerpo
  host.strikeWithin(12, (x, y) => Math.hypot(x - b.body.x, y - b.body.y) < b.body.r + 14);

  switch (b.pattern) {
    case 'GUST':
      hover(b, dtMs, t);
      b.kMs += dtMs;
      if (b.kMs >= 650) {
        b.kMs = 0;
        featherFan(b, host, px, py, 3, 0.22, 260);
      }
      if (b.patternTimerMs <= 0) toIdle(b, 700);
      return;
    case 'SWOOP':
      stepSwoop(b, host, dtMs, px, py, t);
      return;
    case 'TORNADO':
      hover(b, dtMs, t);
      if (b.patternTimerMs <= 0) toIdle(b, 500);
      return;
    case 'FEATHERS':
      hover(b, dtMs, t);
      if (t >= 2) {
        // Espiral de plumas
        b.kMs += dtMs;
        while (b.kMs >= 120) {
          b.kMs -= 120;
          b.spiralOffsetRad += 0.38;
          for (let k = 0; k < 3; k++) host.fireBullet(b.body.x, b.body.y, b.spiralOffsetRad + (k * Math.PI * 2) / 3, 210);
        }
        if (b.patternTimerMs <= 0) toIdle(b, 200);
        return;
      }
      // 3 abanicos seguidos
      if (b.patternTimerMs > 0) return;
      featherFan(b, host, px, py, 7, 0.17, 270);
      b.subStep++;
      if (b.subStep < 3) b.patternTimerMs = 450;
      else toIdle(b, 800);
      return;
    case 'COOLDOWN':
      setVel(b, 0, 0);
      if (b.patternTimerMs <= 0) toIdle(b, 0);
      return;
    default:
      toIdle(b, 600);
  }
}

/** Vientos Ígneos: empuja hacia el charco de magma más cercano al jugador. */
function startGust(b: SimBoss, px: number, py: number): void {
  let best = b.magma[0];
  for (const m of b.magma) if (Math.hypot(px - m.x, py - m.y) < Math.hypot(px - best.x, py - best.y)) best = m;
  let dx = best ? best.x - px : 1;
  let dy = best ? best.y - py : 0;
  const d = Math.hypot(dx, dy);
  if (d < 1) {
    dx = 1;
    dy = 0;
  } else {
    dx /= d;
    dy /= d;
  }
  b.gust = { dx, dy, warnMs: 700, ms: 2200 };
}

/** Dos tornados de fuego que cruzan la sala de lado a lado. */
function spawnTornados(b: SimBoss, host: MinigameHost, py: number): void {
  const fromLeft = host.random() < 0.5;
  for (let k = 0; k < 2; k++) {
    const y = k === 0 ? py : TOP + 60 + host.random() * (ROOM_INNER_H - 120);
    const left = k === 0 ? fromLeft : !fromLeft;
    b.tornados.push({ x: left ? LEFT - 20 : RIGHT + 20, y, vx: left ? 170 : -170, vy: (host.random() - 0.5) * 60 });
  }
  host.fx({ k: 'sfx', name: 'dash' });
}

/** Elige la línea de la embestida rasante (a través del jugador) y la telegrafía. */
function aimSwoop(b: SimBoss, host: MinigameHost, px: number, py: number, t: number): void {
  const a = Math.atan2(py - b.body.y, px - b.body.x);
  b.dashDirX = Math.cos(a);
  b.dashDirY = Math.sin(a);
  b.mark = { x: b.body.x, y: b.body.y };
  b.subStep = 0;
  b.patternTimerMs = t >= 1 ? 620 : 780;
  setVel(b, 0, 0);
  host.fx({ k: 'sfx', name: 'bossShieldLock' });
}

function stepSwoop(b: SimBoss, host: MinigameHost, dtMs: number, px: number, py: number, t: number): void {
  if (b.subStep === 0) {
    // Aviso: la línea de la embestida
    setVel(b, 0, 0);
    if (b.mark) {
      b.mark.x = b.body.x;
      b.mark.y = b.body.y;
    }
    if (b.patternTimerMs > 0) return;
    b.mark = null;
    b.dashActive = true;
    b.subStep = 1;
    b.patternTimerMs = 1500;
    host.fx({ k: 'sfx', name: 'dash' });
    return;
  }
  const speed = 660;
  setVel(b, b.dashDirX * speed, b.dashDirY * speed);
  host.strikeWithin(18, (x, y) => Math.hypot(x - b.body.x, y - b.body.y) < b.body.r + 16);
  const m = b.body.r + 6;
  const out = b.body.x <= LEFT + m || b.body.x >= RIGHT - m || b.body.y <= TOP + m || b.body.y >= BOTTOM - m;
  if (!out && b.patternTimerMs > 0) return;
  setVel(b, 0, 0);
  b.dashActive = false;
  if (b.dashChainRemaining > 0) {
    b.dashChainRemaining--;
    aimSwoop(b, host, px, py, t);
  } else toIdle(b, 900);
}

/** El paso de combate del jefe final: el Amaru o, tras la transformación, el Kuntur. */
export function stepFinalCombat(b: SimBoss, host: MinigameHost, dtMs: number, px: number, py: number): void {
  if (b.form === 2) stepKunturCombat(b, host, dtMs, px, py);
  else stepAmaruCombat(b, host, dtMs, px, py);
}

// ---------------------------------------------------------------- Umbral 4: Mareas de Magma con Vendaval

const WAVE_SPEED = 380;
const WAVE_DAMAGE = 20;

function startWave(mg: MagmaTidesMinigameState): void {
  mg.stage = 'lee';
  mg.stageMs = MAGMA_READ_MS;
  mg.dir = mg.wave % 2 === 0 ? 1 : -1;
  mg.x = mg.dir === 1 ? LEFT - 10 : RIGHT + 10;
  mg.crossed = [];
  mg.passed = [];
  mg.prompt = magmaPrompt(mg.waves[mg.wave], mg.wave);
}

export const magmaTidesMinigame: BossMinigameDef<MagmaTidesMinigameState> = {
  final: false,
  inPlace: true,

  build(mg, host) {
    startWave(mg);
    host.boss.jetMs = 1500;
  },

  update(mg, host, f) {
    const b = host.boss;
    // El Kuntur aletea en el lado del que sale la ola
    steer(b, mg.dir === 1 ? LEFT + 70 : RIGHT - 70, ROOM_CENTER_Y, 300);
    b.hoverMs += f.dtMs;
    b.jetMs -= f.dtMs;
    if (b.jetMs <= 0 && mg.stage === 'lee') {
      featherFan(b, host, f.playerX, f.playerY, 2, 0.5, 220);
      b.jetMs = 1500;
    }
    if (mg.stage === 'lee') {
      mg.stageMs -= f.dtMs;
      if (mg.stageMs > 0) return;
      mg.stage = 'barre';
      host.fx({ k: 'sfx', name: 'dash' });
      return;
    }
    mg.x += (mg.dir * WAVE_SPEED * f.dtMs) / 1000;
    const w = mg.waves[mg.wave];
    for (const p of host.world.players) {
      if (outOfPlay(p) || mg.crossed.includes(p.id) || (p.body.x - mg.x) * mg.dir > 0) continue;
      mg.crossed.push(p.id);
      const at = p.body;
      if (laneAt(at.y) !== w.safe) {
        host.strikeWithin(WAVE_DAMAGE, (x, y) => x === at.x && y === at.y);
        continue;
      }
      mg.passed.push(p.id);
    }
    const gone = mg.dir === 1 ? mg.x > RIGHT + 16 : mg.x < LEFT - 16;
    if (!gone) return;
    const safe = w.lanes[w.safe];
    if (mg.passed.length === 0) {
      host.fail(`✖ El carril seguro era el de ${safe.shortName}.`);
      return;
    }
    mg.wave++;
    if (mg.wave >= MAGMA_WAVES) {
      host.succeed('⚡ ¡Cruzaste las 3 mareas de magma! El Kuntur cae al suelo: ¡pégale (x2,25)!');
      return;
    }
    mg.wind = mg.wind === 1 ? -1 : 1;
    host.fx({ k: 'sfx', name: 'puzzleStepOk' });
    host.fx({ k: 'toast', msg: `✔ Era el carril de ${safe.shortName}. El vendaval cambia de lado: viene la ola ${mg.wave + 1}.` });
    startWave(mg);
    b.mgVersion++;
  }
};

// ---------------------------------------------------------------- Umbral 5: Renacimiento de Inti

/** Radio de la trayectoria del anillo (y de los orbes) y radio del anillo seguro. */
export const RING_PATH = 205;
export const RING_R = 92;
export const INTI_ORB_R = 22;
const RING_SPIN = 0.55;

export function intiRing(mg: IntiMinigameState): { x: number; y: number } {
  return { x: ROOM_CENTER_X + Math.cos(mg.ringAngle) * RING_PATH * 1.45, y: ROOM_CENTER_Y + Math.sin(mg.ringAngle) * RING_PATH * 0.85 };
}

function placeOrbs(mg: IntiMinigameState): void {
  for (const o of mg.pillars) {
    o.x = ROOM_CENTER_X + Math.cos(o.angle) * RING_PATH * 1.45;
    o.y = ROOM_CENTER_Y + Math.sin(o.angle) * RING_PATH * 0.85;
  }
}

export const intiMinigame: BossMinigameDef<IntiMinigameState> = {
  final: false,
  inPlace: true,

  build(mg) {
    placeOrbs(mg);
  },

  update(mg, host, f) {
    const b = host.boss;
    steer(b, ROOM_CENTER_X, ROOM_CENTER_Y, 320);
    mg.ringAngle += (mg.spin * RING_SPIN * f.dtMs) / 1000;
    mg.fireMs -= f.dtMs;
    if (mg.fireMs <= 0) {
      // Anillo lento de plumas (con huecos)
      const off = host.random() * Math.PI * 2;
      for (let k = 0; k < 12; k++) host.fireBullet(b.body.x, b.body.y, off + (k * Math.PI * 2) / 12, 150);
      host.fx({ k: 'sfx', name: 'bossShot' });
      mg.fireMs = 1900;
    }
  },

  hit(mg, host, x, y, r) {
    const b = host.boss;
    if (b.orbSwingGuard) return false;
    const idx = mg.pillars.findIndex((o) => !o.broken && Math.hypot(x - o.x, y - o.y) <= r + INTI_ORB_R);
    if (idx < 0) return false;
    b.orbSwingGuard = true;
    const o = mg.pillars[idx];
    const res = hitIntiOrb(mg, idx);
    b.mgVersion++;
    host.fx({ k: 'boom', x: o.x, y: o.y, color: res === 'reset' ? 0xef4444 : GOLD });
    if (res === 'done') {
      host.succeed('⚡ ¡Los 4 orbes apagados en orden! La supernova se apaga y el Kuntur cae: ¡pégale (x2,25)!');
    } else if (res === 'ok') {
      host.fx({ k: 'sfx', name: 'puzzleStepOk' });
      host.fx({ k: 'toast', msg: `✔ Orbe de ${o.glyph.shortName} apagado (${mg.next}/${mg.order.length}).` });
    } else if (res === 'reset') {
      for (let k = 0; k < 6; k++) host.fireBullet(o.x, o.y, (k * Math.PI) / 3, 220);
      host.fx({ k: 'sfx', name: 'puzzleFail' });
      host.fx({ k: 'toast', msg: `✖ ${o.glyph.shortName} no iba ahora: los orbes se encienden de nuevo. ${mg.desc ? 'Del más reciente al más antiguo.' : 'Del más antiguo al más reciente.'}` });
    }
    return true;
  }
};
