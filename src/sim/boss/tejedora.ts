import type { BossMinigameKind, BossState } from '../../rules/bossRules';
import {
  LANES,
  LANES_WAVES,
  SPHERES_TIME_MS,
  breakSphere,
  laneReadMs,
  lanePrompt,
  sphereProgress,
  type LanesMinigameState,
  type SpheresMinigameState
} from '../../rules/miniBossRules';
import { PLAYER_TIMING } from '../player/state';
import { outOfPlay } from '../player/playerSim';
import { ROOM_CENTER_X, ROOM_INNER_H, ROOM_INNER_W, ROOM_INNER_X, ROOM_INNER_Y } from '../room/layout';
import { onThread, threadDist, THREAD_R } from './fields';
import type { BossMinigameDef, MinigameHost, SimBoss } from './types';

/**
 * v0.27.1: LA TEJEDORA DE PARACAS (pisos I a III, 1520 de vida base). Controla el espacio con hilos.
 *
 * - Fase 1 (100–75 %): flota en la mitad de arriba, dispara agujas rápidas y tiende hilos que frenan.
 * - Fase 2 (75–50 %): suma la Red Geométrica (triángulos o cruces de hilos que además cortan).
 * - Fase 3 (50–25 %): Oleadas de Telar: cortinas de agujas de lado a lado con un hueco.
 * - Fase 4 (25–0 %): cierra los bordes de la arena con hilos y dispara en espiral lenta.
 *
 * Minijuegos: 75 % Lluvia de Esferas con Empuje; 50 % Mareas de Carriles; 25 % Mareas más rápidas.
 */

export const TEJEDORA_PLAN: BossMinigameKind[] = ['ESFERAS', 'MAREAS', 'MAREAS_VELOZ'];

type Phase = 1 | 2 | 3 | 4;

function phaseOf(st: BossState): Phase {
  const r = st.hp / st.maxHp;
  return r > 0.75 ? 1 : r > 0.5 ? 2 : r > 0.25 ? 3 : 4;
}

const LEFT = ROOM_INNER_X;
const RIGHT = ROOM_INNER_X + ROOM_INNER_W;
const TOP = ROOM_INNER_Y;
const BOTTOM = ROOM_INNER_Y + ROOM_INNER_H;

/** Ancho del borde de hilos de la fase 4. */
export const BORDER_INSET = 44;
export const BORDER_WARN_MS = 1500;
const BORDER_DAMAGE = 10;
const WEB_DAMAGE = 8;
const MAX_THREADS = 8;
/** Hueco de la cortina del telar. */
const LOOM_GAP = 116;
const LOOM_STEP = 30;

function setVel(b: SimBoss, vx: number, vy: number): void {
  b.body.vx = vx;
  b.body.vy = vy;
}

/** Flota de lado a lado en la mitad de arriba. */
function hover(b: SimBoss, dtMs: number): void {
  b.hoverMs += dtMs;
  const tx = ROOM_CENTER_X + Math.sin(b.hoverMs * 0.0009) * 270;
  const ty = TOP + 100 + Math.sin(b.hoverMs * 0.0023) * 18;
  const dx = (tx - b.body.x) * 2.5;
  const dy = (ty - b.body.y) * 2.5;
  const k = Math.min(1, b.profile.chaseSpeed / Math.max(1, Math.hypot(dx, dy)));
  setVel(b, dx * k, dy * k);
}

// ---------------------------------------------------------------- hilos

function addThread(b: SimBoss, x1: number, y1: number, x2: number, y2: number, warnMs: number, lifeMs: number, hurts: boolean): void {
  const cx = (x: number) => Math.min(RIGHT, Math.max(LEFT, x));
  const cy = (y: number) => Math.min(BOTTOM, Math.max(TOP, y));
  b.webs.push({ x1: cx(x1), y1: cy(y1), x2: cx(x2), y2: cy(y2), warnMs, lifeMs, hurts });
  // Los más viejos se sueltan
  if (b.webs.length > MAX_THREADS) b.webs = b.webs.slice(-MAX_THREADS);
}

function stepThreads(b: SimBoss, host: MinigameHost, dtMs: number): void {
  if (b.webs.length === 0) return;
  for (const t of b.webs) {
    if (t.warnMs > 0) t.warnMs -= dtMs;
    else t.lifeMs -= dtMs;
  }
  b.webs = b.webs.filter((t) => t.lifeMs > 0);
  const cutting = b.webs.filter((t) => t.hurts);
  if (cutting.length) host.strikeWithin(WEB_DAMAGE, (x, y) => cutting.some((t) => onThread(t, x, y, 8)));
}

/** Un golpe, bala o explosión del jugador en (x, y) corta los hilos que toca (no gasta el golpe). */
export function cutThreads(b: SimBoss | null, x: number, y: number, r: number): number {
  if (!b || b.webs.length === 0) return 0;
  const before = b.webs.length;
  b.webs = b.webs.filter((t) => t.warnMs > 0 || threadDist(t, x, y) > r + THREAD_R);
  return before - b.webs.length;
}

// ---------------------------------------------------------------- combate

const ORDER: Record<Phase, ('NEEDLES' | 'THREAD' | 'WEB' | 'LOOM' | 'NEEDLE_SPIRAL')[]> = {
  1: ['NEEDLES', 'THREAD'],
  2: ['NEEDLES', 'WEB', 'THREAD'],
  3: ['LOOM', 'NEEDLES', 'WEB'],
  4: ['NEEDLE_SPIRAL', 'LOOM', 'NEEDLES']
};
const IDLE_MS: Record<Phase, number> = { 1: 950, 2: 850, 3: 750, 4: 600 };

/** Un paso de la Tejedora en combate (también mientras caen las esferas, solo con agujas). */
export function stepTejedoraCombat(b: SimBoss, host: MinigameHost, dtMs: number, px: number, py: number): void {
  const phase = phaseOf(b.state);
  const calm = b.state.phase === 'SHIELDED_MINIGAME';
  const angle = Math.atan2(py - b.body.y, px - b.body.x);
  b.aimAngle = angle;
  b.patternTimerMs -= dtMs;
  stepThreads(b, host, dtMs);
  stepBorder(b, host, phase, dtMs);
  hover(b, dtMs);
  const ready = b.patternTimerMs <= 0;

  switch (b.pattern) {
    case 'NEEDLES':
      if (!ready) return;
      host.fireBullet(b.body.x, b.body.y, angle, b.profile.bulletSpeed);
      host.fx({ k: 'sfx', name: 'bossShot' });
      b.subStep++;
      if (b.subStep >= (calm ? 2 : phase === 1 ? 3 : 4)) toIdle(b, phase, calm);
      else b.patternTimerMs = 170;
      return;
    case 'THREAD': {
      if (!ready) return;
      // Dos hilos cruzados en el camino del jugador
      const a = angle + Math.PI / 2 + (b.subStep === 0 ? 0.35 : -0.35);
      const off = b.subStep === 0 ? 0 : 70;
      const x = px - Math.cos(angle) * off;
      const y = py - Math.sin(angle) * off;
      addThread(b, x - Math.cos(a) * 150, y - Math.sin(a) * 150, x + Math.cos(a) * 150, y + Math.sin(a) * 150, 650, 13_000, false);
      host.fx({ k: 'sfx', name: 'swordSlash' });
      b.subStep++;
      if (b.subStep >= 2) toIdle(b, phase, calm);
      else b.patternTimerMs = 450;
      return;
    }
    case 'WEB':
      if (!ready) return;
      weave(b, host, px, py);
      toIdle(b, phase, calm);
      return;
    case 'LOOM':
      if (!ready) return;
      loom(b, host, py);
      b.subStep++;
      if (b.subStep >= 2) toIdle(b, phase, calm);
      else b.patternTimerMs = 1700;
      return;
    case 'NEEDLE_SPIRAL':
      setVel(b, 0, 0);
      if (!ready) return;
      b.spiralOffsetRad += 0.3;
      for (let arm = 0; arm < 3; arm++) host.fireBullet(b.body.x, b.body.y, b.spiralOffsetRad + (arm * Math.PI * 2) / 3, 165);
      if (b.subStep % 3 === 0) host.fx({ k: 'sfx', name: 'bossShot' });
      b.subStep++;
      if (b.subStep >= 18) toIdle(b, phase, calm);
      else b.patternTimerMs = 140;
      return;
    case 'IDLE':
      break;
    default:
      toIdle(b, phase, calm);
      return;
  }
  if (!ready) return;
  const order = ORDER[phase];
  b.pattern = calm ? 'NEEDLES' : order[b.patternCycleIdx++ % order.length];
  b.subStep = 0;
  b.patternTimerMs = 320;
}

function toIdle(b: SimBoss, phase: Phase, calm: boolean): void {
  b.pattern = 'IDLE';
  b.subStep = 0;
  b.patternTimerMs = calm ? 1500 : IDLE_MS[phase];
}

/** Red Geométrica alrededor del jugador: un triángulo que lo encierra o una cruz que parte la arena. */
function weave(b: SimBoss, host: MinigameHost, px: number, py: number): void {
  if (host.random() < 0.5) {
    const a0 = host.random() * Math.PI * 2;
    const p = [0, 1, 2].map((i) => ({ x: px + Math.cos(a0 + (i * Math.PI * 2) / 3) * 165, y: py + Math.sin(a0 + (i * Math.PI * 2) / 3) * 165 }));
    for (let i = 0; i < 3; i++) addThread(b, p[i].x, p[i].y, p[(i + 1) % 3].x, p[(i + 1) % 3].y, 900, 5500, true);
  } else {
    addThread(b, LEFT, py, RIGHT, py, 900, 5500, true);
    addThread(b, px, TOP, px, BOTTOM, 900, 5500, true);
  }
  host.fx({ k: 'sfx', name: 'bossShieldLock' });
}

/** Oleada de Telar: una cortina de agujas que cruza la sala, con un hueco cerca del jugador. */
function loom(b: SimBoss, host: MinigameHost, py: number): void {
  const half = LOOM_GAP / 2;
  const gap = Math.min(BOTTOM - half - 12, Math.max(TOP + half + 12, py + (host.random() - 0.5) * 300));
  const fromLeft = b.subStep % 2 === 0;
  for (let y = TOP + 12; y <= BOTTOM - 8; y += LOOM_STEP) {
    if (Math.abs(y - gap) < half) continue;
    host.fireBullet(fromLeft ? LEFT + 6 : RIGHT - 6, y, fromLeft ? 0 : Math.PI, 215);
  }
  host.fx({ k: 'sfx', name: 'bossShot' });
}

/** Fase 4: el borde de la arena queda cubierto de hilos que dañan (primero avisa). */
function stepBorder(b: SimBoss, host: MinigameHost, phase: Phase, dtMs: number): void {
  if (phase < 4 || b.state.phase !== 'COMBAT') {
    b.borderMs = BORDER_WARN_MS;
    return;
  }
  if (b.borderMs > 0) {
    b.borderMs = Math.max(0, b.borderMs - dtMs);
    return;
  }
  const i = BORDER_INSET;
  host.strikeWithin(BORDER_DAMAGE, (x, y) => x < LEFT + i || x > RIGHT - i || y < TOP + i || y > BOTTOM - i);
}

/** ¿El borde de hilos se ve (avisando o activo)? */
export function borderShown(b: SimBoss): boolean {
  return b.state.phase === 'COMBAT' && phaseOf(b.state) === 4;
}

// ---------------------------------------------------------------- minijuego: Lluvia de Esferas

export const SPHERE_R = 22;
const SPHERE_XS = [ROOM_CENTER_X - 240, ROOM_CENTER_X, ROOM_CENTER_X + 240];
const SPHERE_TOP = TOP + 24;
const SPHERE_FLOOR = BOTTOM - 20;

export const spheresMinigame: BossMinigameDef<SpheresMinigameState> = {
  final: false,
  inPlace: true,
  keepsAttacking: true,

  build(mg, host) {
    for (const s of mg.spheres) {
      s.x = SPHERE_XS[s.slot] + Math.round((host.random() - 0.5) * 90);
      s.y = SPHERE_TOP;
    }
  },

  update(mg, host) {
    const elapsed = SPHERES_TIME_MS - mg.timeRemainingMs;
    for (const s of mg.spheres) {
      if (s.state !== 'espera' && s.state !== 'cae') continue;
      const t = sphereProgress(s, elapsed);
      if (t < 0) continue;
      if (s.state === 'espera') {
        s.state = 'cae';
        host.boss.mgVersion++;
      }
      s.y = SPHERE_TOP + (SPHERE_FLOOR - SPHERE_TOP) * Math.min(1, t);
      if (t < 1) continue;
      s.state = 'suelo';
      host.boss.mgVersion++;
      if (s.valid) {
        host.fail(`❌ La esfera de ${s.glyph.shortName} tocó el suelo.`);
        return;
      }
    }
  },

  hit(mg, host, x, y, r) {
    const b = host.boss;
    if (b.orbSwingGuard) return false;
    let best = -1;
    let bestD = Infinity;
    mg.spheres.forEach((s, i) => {
      const d = Math.hypot(x - s.x, y - s.y);
      if (s.state === 'cae' && d <= r + SPHERE_R && d < bestD) {
        best = i;
        bestD = d;
      }
    });
    if (best < 0) return false;
    b.orbSwingGuard = true;
    const s = mg.spheres[best];
    const res = breakSphere(mg, best);
    b.mgVersion++;
    host.fx({ k: 'boom', x: s.x, y: s.y, color: s.glyph.colorHex });
    if (res.wrong) {
      host.fail(`❌ La esfera de ${s.glyph.shortName} no había que romperla.`);
    } else if (res.done) {
      host.succeed('⚡ ¡Rompiste las esferas correctas! El escudo estalla: ¡pégale ahora (x2,25)!');
    } else {
      host.fx({ k: 'sfx', name: 'puzzleStepOk' });
      host.fx({ k: 'toast', msg: `✔ Esfera de ${s.glyph.shortName}. Faltan ${mg.spheres.filter((q) => q.valid && q.state !== 'rota').length}.` });
    }
    return true;
  }
};

// ---------------------------------------------------------------- minijuego: Mareas de Carriles

export const LANE_H = ROOM_INNER_H / LANES;
/** Centro vertical de un carril. */
export const laneY = (i: number) => TOP + LANE_H * (i + 0.5);
/** Carril en el que está una altura. */
export const laneAt = (y: number) => Math.min(LANES - 1, Math.max(0, Math.floor((y - TOP) / LANE_H)));

const LANE_DAMAGE = 22;
/** Cruzar el carril seguro caminando: un rasguño (no falla la ola). */
const LANE_GRAZE = 6;
/** Margen para dar por bueno el dash: cuenta si empezó hace menos de esto. */
const DASH_GRACE_MS = 300;
const laneSpeed = (fast: boolean) => (fast ? 440 : 330);

/** La cortina sale de fuera de la arena, del lado que toca. */
function startWave(mg: LanesMinigameState): void {
  mg.stage = 'lee';
  mg.stageMs = laneReadMs(mg.fast);
  mg.dir = mg.wave % 2 === 0 ? 1 : -1;
  mg.x = mg.dir === 1 ? LEFT - 16 : RIGHT + 16;
  mg.crossed = [];
  mg.passed = [];
  mg.prompt = lanePrompt(mg.waves[mg.wave], mg.wave);
}

export const lanesMinigame: BossMinigameDef<LanesMinigameState> = {
  final: false,
  inPlace: true,

  build(mg) {
    startWave(mg);
  },

  update(mg, host, f) {
    const b = host.boss;
    hover(b, f.dtMs);
    loosePressure(mg, host, f.dtMs, f.playerX, f.playerY);

    if (mg.stage === 'lee') {
      mg.stageMs -= f.dtMs;
      if (mg.stageMs > 0) return;
      mg.stage = 'barre';
      host.fx({ k: 'sfx', name: 'dash' });
      return;
    }

    mg.x += (mg.dir * laneSpeed(mg.fast) * f.dtMs) / 1000;
    const w = mg.waves[mg.wave];
    for (const p of host.world.players) {
      if (outOfPlay(p) || mg.crossed.includes(p.id) || (p.body.x - mg.x) * mg.dir > 0) continue;
      mg.crossed.push(p.id);
      const at = p.body;
      const hitThis = (x: number, y: number) => x === at.x && y === at.y;
      if (laneAt(at.y) !== w.safe) {
        host.strikeWithin(LANE_DAMAGE, hitThis);
        continue;
      }
      mg.passed.push(p.id);
      const dashed = p.state.dashActiveMs > 0 || p.state.dashCooldownMs > PLAYER_TIMING.dashCooldownMs - DASH_GRACE_MS;
      if (!dashed) host.strikeWithin(LANE_GRAZE, hitThis);
    }

    const gone = mg.dir === 1 ? mg.x > RIGHT + 16 : mg.x < LEFT - 16;
    if (!gone) return;
    // La ola se supera si al menos uno del grupo cruzó por el carril seguro
    const safe = w.lanes[w.safe];
    if (mg.passed.length === 0) {
      host.fail(`❌ El carril seguro era el de ${safe.shortName}.`);
      return;
    }
    mg.wave++;
    if (mg.wave >= LANES_WAVES) {
      host.succeed('⚡ ¡Cruzaste las 3 mareas! El escudo estalla: ¡pégale ahora (x2,25)!');
      return;
    }
    host.fx({ k: 'sfx', name: 'puzzleStepOk' });
    host.fx({ k: 'toast', msg: `✔ Era el carril de ${safe.shortName}. Viene la marea ${mg.wave + 1}.` });
    startWave(mg);
    b.mgVersion++;
  }
};

/** Agujas sueltas mientras se leen los carriles; en el 25 % van dirigidas al jugador. */
function loosePressure(mg: LanesMinigameState, host: MinigameHost, dtMs: number, px: number, py: number): void {
  mg.needleMs -= dtMs;
  if (mg.needleMs > 0) return;
  mg.needleMs = mg.fast ? 1150 : 1500;
  const b = host.bossBody;
  const aim = Math.atan2(py - b.y, px - b.x);
  const spread = mg.fast ? [-0.16, 0, 0.16] : [(host.random() - 0.5) * 1.6, (host.random() - 0.5) * 1.6];
  for (const off of spread) host.fireBullet(b.x, b.y, aim + off, mg.fast ? 300 : 240);
  host.fx({ k: 'sfx', name: 'bossShot' });
}

/** Bordes de la arena, para la vista. */
export const ARENA = { left: LEFT, right: RIGHT, top: TOP, bottom: BOTTOM, cx: ROOM_CENTER_X };
