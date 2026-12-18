import type { BossMinigameKind, BossState } from '../../rules/bossRules';
import { hitPillar, hitRubble, traceOptics, type Cell, type LaserMinigameState, type OpticsMinigameState } from '../../rules/miniBossRules';
import { tileToWorld, ROOM_CENTER_X, ROOM_CENTER_Y } from '../room/layout';
import { startCharge, stepCharge } from './degollador';
import { ARENA } from './spheres';
import type { BossMinigameDef, BossWall, MinigameHost, SimBoss } from './types';

/**
 * v0.27.3: EL INCA DE OBSIDIANA (pisos I a III, 2160 de vida base). Soberano que maneja el terreno.
 *
 * - Fase 1 (100–75 %): levanta muros de piedra inca que cortan los disparos, lanza abanicos pesados
 *   y marca zonas donde caen rocas.
 * - Fase 2 (75–50 %): suma las Columnas de Fuego Telúrico (erupciones que cruzan la sala) y arma
 *   laberintos de muros.
 * - Fase 3 (50–25 %): desde el centro proyecta un Haz Solar que gira mientras caen meteoritos.
 * - Fase 4 (25–0 %): derriba los muros, enciende de magma los bordes y encadena doble embestida con
 *   columnas de fuego.
 *
 * Minijuegos: 75 % Óptica con Escombros; 50 % Láser de Barrido + Pilares; 25 % Láser doble.
 */

export const INCA_PLAN: BossMinigameKind[] = ['OPTICA', 'LASER', 'LASER_DOBLE'];

type Phase = 1 | 2 | 3 | 4;

export function incaPhase(st: BossState): Phase {
  const r = st.hp / st.maxHp;
  return r > 0.75 ? 1 : r > 0.5 ? 2 : r > 0.25 ? 3 : 4;
}

// ---------------------------------------------------------------- muros

export const WALL_LONG = 120;
export const WALL_THICK = 26;
export const WALL_HITS = 4;
export const WALL_WARN_MS = 700;
const WALL_LIFE_MS = 11_000;
const MAX_WALLS = 6;

/** ¿El círculo (x, y, r) toca el rectángulo? */
function circleRect(x: number, y: number, r: number, w: { x: number; y: number; w: number; h: number }): boolean {
  const cx = Math.max(w.x, Math.min(x, w.x + w.w));
  const cy = Math.max(w.y, Math.min(y, w.y + w.h));
  return Math.hypot(x - cx, y - cy) <= r;
}

/** Levanta un muro centrado en (x, y), de canto según `vertical`, si no cae encima de nadie. */
function raiseWall(b: SimBoss, host: MinigameHost, x: number, y: number, vertical: boolean): void {
  const w = vertical ? WALL_THICK : WALL_LONG;
  const h = vertical ? WALL_LONG : WALL_THICK;
  const wall: BossWall = {
    x: Math.min(ARENA.right - w - 8, Math.max(ARENA.left + 8, x - w / 2)),
    y: Math.min(ARENA.bottom - h - 8, Math.max(ARENA.top + 8, y - h / 2)),
    w,
    h,
    hp: WALL_HITS,
    warnMs: WALL_WARN_MS,
    lifeMs: WALL_LIFE_MS
  };
  if (circleRect(b.body.x, b.body.y, b.body.r + 12, wall)) return;
  if (host.world.players.some((p) => circleRect(p.body.x, p.body.y, p.body.r + 18, wall))) return;
  b.walls.push(wall);
  if (b.walls.length > MAX_WALLS) b.walls.shift();
}

/** Los muros ya levantados (los que chocan). */
export function solidWalls(b: SimBoss | null): BossWall[] {
  return b && !b.defeated ? b.walls.filter((w) => w.warnMs <= 0) : [];
}

function stepWalls(b: SimBoss, host: MinigameHost, dtMs: number): void {
  if (b.walls.length === 0) return;
  for (const w of b.walls) {
    if (w.warnMs > 0) {
      w.warnMs -= dtMs;
      // Si alguien quedó encima al levantarse, el muro se desmorona
      if (w.warnMs <= 0 && host.world.players.some((p) => circleRect(p.body.x, p.body.y, p.body.r, w))) w.hp = 0;
    } else w.lifeMs -= dtMs;
  }
  b.walls = b.walls.filter((w) => w.hp > 0 && w.lifeMs > 0);
  // Los muros paran las balas del jefe
  const solid = solidWalls(b);
  if (solid.length) host.world.enemyBullets = host.world.enemyBullets.filter((q) => q.look !== 'boss' || !solid.some((w) => circleRect(q.body.x, q.body.y, q.body.r, w)));
}

/** Un golpe o una explosión del jugador en (x, y) daña los muros que toca. Devuelve cuántos tocó. */
export function hitWalls(b: SimBoss | null, x: number, y: number, r: number, damage = 1): number {
  if (!b || b.walls.length === 0) return 0;
  let n = 0;
  for (const w of b.walls) {
    if (w.warnMs > 0 || !circleRect(x, y, r, w)) continue;
    w.hp -= damage;
    n++;
  }
  b.walls = b.walls.filter((w) => w.hp > 0);
  return n;
}

// ---------------------------------------------------------------- haz solar

export const BEAM_HALF = 16;
const BEAM_DAMAGE = 14;
const SOLAR_WARN_MS = 900;
const SOLAR_MS = 5200;
const SOLAR_SPEED = 0.8;

/** Hasta dónde llega un haz que sale de (x, y) con ángulo `a` (al borde de la arena). */
export function beamLength(x: number, y: number, a: number): number {
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  const tx = dx > 0 ? (ARENA.right - x) / dx : dx < 0 ? (ARENA.left - x) / dx : Infinity;
  const ty = dy > 0 ? (ARENA.bottom - y) / dy : dy < 0 ? (ARENA.top - y) / dy : Infinity;
  return Math.max(0, Math.min(tx, ty));
}

/** ¿(px, py) está dentro de alguno de los haces del jefe? */
export function inBeam(b: SimBoss, px: number, py: number, extra = 0): boolean {
  return b.beams.some((a) => {
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    const rx = px - b.body.x;
    const ry = py - b.body.y;
    const along = rx * dx + ry * dy;
    return along > 0 && along <= beamLength(b.body.x, b.body.y, a) + extra && Math.abs(ry * dx - rx * dy) <= BEAM_HALF + extra;
  });
}

function strikeBeams(b: SimBoss, host: MinigameHost): void {
  if (b.beamWarnMs > 0 || b.beams.length === 0) return;
  host.strikeWithin(BEAM_DAMAGE, (x, y) => inBeam(b, x, y, 12));
}

// ---------------------------------------------------------------- combate

const ORDER: Record<Phase, ('HEAVY_FAN' | 'STONE_WALLS' | 'ROCKFALL' | 'FIRE_COLUMN' | 'SOLAR_BEAM' | 'DASH')[]> = {
  1: ['HEAVY_FAN', 'STONE_WALLS', 'ROCKFALL'],
  2: ['FIRE_COLUMN', 'STONE_WALLS', 'HEAVY_FAN', 'FIRE_COLUMN', 'ROCKFALL'],
  3: ['SOLAR_BEAM', 'HEAVY_FAN', 'FIRE_COLUMN'],
  4: ['DASH', 'FIRE_COLUMN', 'DASH', 'HEAVY_FAN']
};
const IDLE_MS: Record<Phase, number> = { 1: 1100, 2: 950, 3: 900, 4: 500 };

const FIRE_W = 60;
const FIRE_WARN_MS = 950;
const FIRE_DAMAGE = 20;
export const MAGMA_INSET = 40;
const MAGMA_DAMAGE = 10;
export const MAGMA_WARN_MS = 1500;

function setVel(b: SimBoss, vx: number, vy: number): void {
  b.body.vx = vx;
  b.body.vy = vy;
}

/** Un paso del Inca en combate. */
export function stepIncaCombat(b: SimBoss, host: MinigameHost, dtMs: number, px: number, py: number): void {
  const phase = incaPhase(b.state);
  const body = b.body;
  const angle = Math.atan2(py - body.y, px - body.x);
  const dist = Math.hypot(px - body.x, py - body.y);
  b.aimAngle = angle;
  b.patternTimerMs -= dtMs;
  stepWalls(b, host, dtMs);
  stepMagma(b, host, phase, dtMs);
  if (b.pattern !== 'SOLAR_BEAM') b.beams = [];
  // Fase 4: los muros se derrumban
  if (phase === 4 && b.walls.length) {
    for (const w of b.walls) host.fx({ k: 'boom', x: w.x + w.w / 2, y: w.y + w.h / 2, color: 0x78716c });
    host.fx({ k: 'shake', ms: 200, intensity: 0.01 });
    b.walls = [];
  }
  const ready = b.patternTimerMs <= 0;

  switch (b.pattern) {
    case 'HEAVY_FAN':
      setVel(b, 0, 0);
      if (!ready) return;
      for (let i = -3; i <= 3; i++) host.fireBullet(body.x, body.y, angle + i * 0.15, b.profile.bulletSpeed);
      host.fx({ k: 'sfx', name: 'bossShot' });
      b.subStep++;
      if (b.subStep >= 2) toIdle(b, phase);
      else b.patternTimerMs = 520;
      return;
    case 'STONE_WALLS': {
      setVel(b, 0, 0);
      if (!ready) return;
      // Un muro entre los dos, de través; en la fase 2 suma otros dos al azar (laberinto)
      const mx = (body.x + px) / 2;
      const my = (body.y + py) / 2;
      const across = Math.abs(Math.cos(angle)) > Math.abs(Math.sin(angle));
      raiseWall(b, host, mx, my, across);
      if (phase >= 2) {
        for (let i = 0; i < 2; i++) raiseWall(b, host, ARENA.left + 120 + host.random() * (ARENA.right - ARENA.left - 240), ARENA.top + 90 + host.random() * (ARENA.bottom - ARENA.top - 180), host.random() < 0.5);
      }
      host.fx({ k: 'sfx', name: 'bossShieldLock' });
      host.fx({ k: 'shake', ms: 120, intensity: 0.006 });
      toIdle(b, phase);
      return;
    }
    case 'ROCKFALL':
      setVel(b, 0, 0);
      if (!ready) return;
      host.spawnImpactMarks(px, py, phase >= 2 ? 4 : 3, 1000);
      toIdle(b, phase);
      return;
    case 'FIRE_COLUMN':
      setVel(b, 0, 0);
      if (!ready) return;
      fireColumns(host, px, py, phase === 4 || b.subStep % 2 === 1);
      toIdle(b, phase);
      return;
    case 'SOLAR_BEAM':
      stepSolarBeam(b, host, dtMs, px, py, angle);
      return;
    case 'DASH':
      if (stepCharge(b, host, angle) === 'end') toIdle(b, phase);
      return;
    case 'IDLE':
      break;
    default:
      toIdle(b, phase);
      return;
  }

  // Camina despacio hasta media distancia
  const speed = b.profile.chaseSpeed;
  if (dist > 250) setVel(b, Math.cos(angle) * speed, Math.sin(angle) * speed);
  else if (dist < 150) setVel(b, -Math.cos(angle) * speed * 0.7, -Math.sin(angle) * speed * 0.7);
  else setVel(b, 0, 0);
  if (!ready) return;

  const order = ORDER[phase];
  const next = order[b.patternCycleIdx++ % order.length];
  b.subStep = 0;
  setVel(b, 0, 0);
  if (next === 'DASH') {
    startCharge(b, angle, 620, 1);
    return;
  }
  b.pattern = next;
  b.patternTimerMs = next === 'HEAVY_FAN' ? 300 : next === 'SOLAR_BEAM' ? 0 : 250;
  if (next === 'FIRE_COLUMN') b.subStep = b.patternCycleIdx;
}

function toIdle(b: SimBoss, phase: Phase): void {
  b.pattern = 'IDLE';
  b.subStep = 0;
  b.dashActive = false;
  b.beams = [];
  b.patternTimerMs = IDLE_MS[phase];
}

/** Columnas de Fuego: una franja que cruza la sala por el jugador (o las dos, en cruz). */
function fireColumns(host: MinigameHost, px: number, py: number, cross: boolean): void {
  const w = ARENA.right - ARENA.left;
  const h = ARENA.bottom - ARENA.top;
  const vertical = host.random() < 0.5;
  if (cross || vertical) host.hazardRect(px - FIRE_W / 2, ARENA.top, FIRE_W, h, FIRE_WARN_MS, FIRE_DAMAGE);
  if (cross || !vertical) host.hazardRect(ARENA.left, py - FIRE_W / 2, w, FIRE_W, FIRE_WARN_MS, FIRE_DAMAGE);
  host.fx({ k: 'sfx', name: 'bossShieldLock' });
}

/** Haz Solar: va al centro, avisa y gira; mientras tanto caen meteoritos. */
function stepSolarBeam(b: SimBoss, host: MinigameHost, dtMs: number, px: number, py: number, angle: number): void {
  const body = b.body;
  if (b.subStep === 0) {
    const d = Math.hypot(ROOM_CENTER_X - body.x, ROOM_CENTER_Y - body.y);
    if (d > 8) {
      const v = Math.min(260, d * 6);
      setVel(b, ((ROOM_CENTER_X - body.x) / d) * v, ((ROOM_CENTER_Y - body.y) / d) * v);
      return;
    }
    setVel(b, 0, 0);
    b.subStep = 1;
    b.beams = [angle];
    b.beamWarnMs = SOLAR_WARN_MS;
    b.patternTimerMs = SOLAR_MS;
    b.spiralOffsetRad = 0;
    return;
  }
  setVel(b, 0, 0);
  if (b.beamWarnMs > 0) {
    b.beamWarnMs -= dtMs;
    b.patternTimerMs += dtMs;
    return;
  }
  // Gira hacia donde está el jugador, a velocidad fija
  const a = b.beams[0] ?? angle;
  const turn = Math.atan2(Math.sin(angle - a), Math.cos(angle - a)) >= 0 ? 1 : -1;
  b.beams = [a + turn * SOLAR_SPEED * (dtMs / 1000)];
  strikeBeams(b, host);
  b.spiralOffsetRad -= dtMs;
  if (b.spiralOffsetRad <= 0) {
    host.spawnImpactMarks(px, py, 2, 950);
    b.spiralOffsetRad = 1700;
  }
  if (b.patternTimerMs <= 0) toIdle(b, 3);
}

/** Fase 4: los bordes de la arena se vuelven magma (primero avisa). */
function stepMagma(b: SimBoss, host: MinigameHost, phase: Phase, dtMs: number): void {
  if (phase < 4 || b.state.phase !== 'COMBAT') {
    b.borderMs = MAGMA_WARN_MS;
    return;
  }
  if (b.borderMs > 0) {
    b.borderMs = Math.max(0, b.borderMs - dtMs);
    return;
  }
  const i = MAGMA_INSET;
  host.strikeWithin(MAGMA_DAMAGE, (x, y) => x < ARENA.left + i || x > ARENA.right - i || y < ARENA.top + i || y > ARENA.bottom - i);
}

/** ¿El borde de magma se ve (avisando o activo)? */
export function magmaShown(b: SimBoss): boolean {
  return b.state.phase === 'COMBAT' && incaPhase(b.state) === 4;
}

// ---------------------------------------------------------------- minijuego: Óptica con Escombros

export const OPTICS_R = 24;
export const cellPos = (c: Cell) => tileToWorld(c.col, c.row);

/** Dónde se cubre el jefe: en el extremo opuesto al emisor. */
export function opticsBossCell(mg: OpticsMinigameState): Cell {
  return { col: mg.flip ? 1 : 11, row: 3 };
}

export const opticsMinigame: BossMinigameDef<OpticsMinigameState> = {
  final: false,
  inPlace: true,

  build(mg, host) {
    const to = cellPos(opticsBossCell(mg));
    const b = host.boss;
    b.glide = { fromX: b.body.x, fromY: b.body.y, toX: to.x, toY: to.y, elapsedMs: 0, durMs: 420 };
  },

  update(mg, host, f) {
    const b = host.boss;
    setVel(b, 0, 0);
    b.aimAngle = Math.atan2(f.playerY - b.body.y, f.playerX - b.body.x);
    mg.fireMs -= f.dtMs;
    if (mg.fireMs <= 0) {
      for (let i = -2; i <= 2; i++) host.fireBullet(b.body.x, b.body.y, b.aimAngle + i * 0.2, 250);
      host.fx({ k: 'sfx', name: 'bossShot' });
      mg.fireMs = 2000;
    }
    const end = traceOptics(mg).end;
    if (end.kind !== 'prisma') return;
    const p = mg.prisms[end.index];
    if (end.index === mg.valid) host.succeed(`⚡ ¡La luz cruzó el prisma de ${p.glyph.shortName} y quemó el escudo! ¡Pégale ahora (x2,25)!`);
    else host.fail(`❌ La luz pasó por el prisma de ${p.glyph.shortName}: era una trampa.`);
  },

  hit(mg, host, x, y, r) {
    const b = host.boss;
    if (b.orbSwingGuard) return false;
    const near = (c: Cell) => {
      const p = cellPos(c);
      return Math.hypot(x - p.x, y - p.y) <= r + OPTICS_R;
    };
    const m = mg.mirrors.findIndex(near);
    if (m >= 0) {
      b.orbSwingGuard = true;
      mg.mirrors[m].slash = !mg.mirrors[m].slash;
      b.mgVersion++;
      host.fx({ k: 'sfx', name: 'puzzleStepOk' });
      return true;
    }
    const k = mg.rubble.findIndex((q) => q.hp > 0 && near(q));
    if (k < 0) return false;
    b.orbSwingGuard = true;
    const q = mg.rubble[k];
    const res = hitRubble(mg, k);
    b.mgVersion++;
    host.fx({ k: 'sfx', name: 'enemyHit' });
    if (!res.broken) return true;
    const at = cellPos(q);
    host.fx({ k: 'boom', x: at.x, y: at.y, color: 0x78716c });
    if (res.trap) host.fail(`❌ Ese escombro tapaba el prisma de ${mg.prisms[q.prism].glyph.shortName}, que era la trampa.`);
    else host.fx({ k: 'toast', msg: '✔ Escombro roto. Ahora gira los espejos para llevar la luz al prisma.' });
    return true;
  }
};

// ---------------------------------------------------------------- minijuego: Láser de Barrido + Pilares

/** Los pilares en las 4 zonas libres de todas las arenas. */
const LASER_CELLS: Cell[] = [
  { col: 2, row: 1 },
  { col: 10, row: 1 },
  { col: 10, row: 5 },
  { col: 2, row: 5 }
];
export const LASER_PILLAR_R = 28;
const LASER_SPEED = 0.85;
const LASER_DOUBLE_SPEED = 0.7;

export const laserMinigame: BossMinigameDef<LaserMinigameState> = {
  final: false,
  inPlace: true,

  build(mg, host) {
    mg.pillars.forEach((p, i) => {
      const at = cellPos(LASER_CELLS[i] ?? LASER_CELLS[0]);
      p.x = at.x;
      p.y = at.y;
    });
    const b = host.boss;
    b.glide = { fromX: b.body.x, fromY: b.body.y, toX: ROOM_CENTER_X, toY: ROOM_CENTER_Y, elapsedMs: 0, durMs: 420 };
  },

  update(mg, host, f) {
    const b = host.boss;
    setVel(b, 0, 0);
    if (mg.warnMs > 0) mg.warnMs -= f.dtMs;
    else mg.angle = (mg.angle + ((mg.double ? LASER_DOUBLE_SPEED : LASER_SPEED) * f.dtMs) / 1000) % (Math.PI * 2);
    b.beams = mg.double ? [mg.angle, mg.angle + Math.PI] : [mg.angle];
    b.beamWarnMs = Math.max(0, mg.warnMs);
    strikeBeams(b, host);
    mg.ringMs -= f.dtMs;
    if (mg.ringMs > 0) return;
    // Anillos de balas lentas, con un hueco que gira
    const n = 12;
    for (let i = 0; i < n; i++) if (i % 6 !== 0) host.fireBullet(b.body.x, b.body.y, mg.angle * 1.7 + (i * Math.PI * 2) / n, 135);
    host.fx({ k: 'sfx', name: 'bossShot' });
    mg.ringMs = 2300;
  },

  hit(mg, host, x, y, r) {
    const b = host.boss;
    if (b.orbSwingGuard) return false;
    const idx = mg.pillars.findIndex((p) => !p.broken && Math.hypot(x - p.x, y - p.y) <= r + LASER_PILLAR_R);
    if (idx < 0) return false;
    b.orbSwingGuard = true;
    const p = mg.pillars[idx];
    const res = hitPillar(mg, idx);
    b.mgVersion++;
    host.fx({ k: 'boom', x: p.x, y: p.y, color: p.glyph.colorHex });
    if (res === 'done') {
      b.beams = [];
      host.succeed('⚡ ¡Pilares en orden! El haz se apaga y el escudo estalla: ¡pégale ahora (x2,25)!');
    } else if (res === 'ok') {
      host.fx({ k: 'sfx', name: 'puzzleStepOk' });
      host.fx({ k: 'toast', msg: `✔ Pilar de ${p.glyph.shortName} (${mg.next}/${mg.order.length}).` });
    } else if (res === 'reset') {
      host.fx({ k: 'sfx', name: 'puzzleFail' });
      host.fx({ k: 'toast', msg: `✖ ${p.glyph.shortName} no iba ahora: los pilares se encienden de nuevo. Del más antiguo al más reciente.` });
    }
    return true;
  }
};
