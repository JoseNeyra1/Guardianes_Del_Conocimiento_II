import type { BossMinigameKind, BossState } from '../../rules/bossRules';
import type { OrbitMinigameState } from '../../rules/miniBossRules';
import { STATUS_TAG } from '../../rules/status';
import { outOfPlay } from '../player/playerSim';
import { startCharge, stepCharge } from './degollador';
import { tideTouches } from './fields';
import { ARENA } from './spheres';
import type { BossMinigameDef, MinigameHost, SimBoss } from './types';

/**
 * v0.27.2: AI APAEC, EL DECAPITADOR (pisos I a III, 1840 de vida base). Coloso de dos posturas.
 *
 * - Cangrejo: camina lento y gira despacio; sus tenazas paran los golpes de frente (hay que
 *   rodearlo) y lanza olas de marea que empujan.
 * - Guerrero: se puede golpear por todos lados; persigue y corta en arco con el Tumi.
 *
 * - Fase 1 (100–75 %): alterna las dos posturas.
 * - Fase 2 (75–50 %): suma el Barrido de Tenazas (180° de frente) y cambia de postura más rápido.
 * - Fase 3 (50–25 %): orbes que dañan giran a su alrededor y embiste dos veces seguidas.
 * - Fase 4 (25–0 %): frenesí: olas, tajos y tenazas casi sin pausa.
 *
 * Minijuegos: 75 % Lluvia de Esferas con Empuje; 50 % Órbita Escudo; 25 % Órbita con giro inverso.
 */

export const APAEC_PLAN: BossMinigameKind[] = ['ESFERAS', 'ORBITA', 'ORBITA_INVERSA'];

type Phase = 1 | 2 | 3 | 4;

export function apaecPhase(st: BossState): Phase {
  const r = st.hp / st.maxHp;
  return r > 0.75 ? 1 : r > 0.5 ? 2 : r > 0.25 ? 3 : 4;
}

/** Media apertura de la guardia de las tenazas (75° a cada lado del frente). */
export const GUARD_HALF = (75 * Math.PI) / 180;
const STANCE_MS: Record<Phase, number> = { 1: 6000, 2: 4200, 3: 4200, 4: 4200 };
/** Cuánto gira por segundo en postura de cangrejo (más lento de lo que el jugador lo rodea). */
const CRAB_TURN: Record<Phase, number> = { 1: 1.3, 2: 1.5, 3: 1.6, 4: 3 };
const CRAB_SPEED = 70;

export const TIDE_WARN_MS = 520;
const TIDE_SPEED = 270;
const TIDE_DAMAGE = 10;
export const CLAWS_R = 135;
const CLAWS_WARN_MS = 780;
const CLAWS_DAMAGE = 20;
export const TUMI_R = 112;
export const TUMI_HALF = 0.95;
const TUMI_DAMAGE = 18;

/** Orbes de la fase 3. */
export const SHELL_ORBS = 3;
export const SHELL_ORBIT_R = 78;
export const SHELL_ORB_R = 13;
const SHELL_SPIN = 2;
const SHELL_DAMAGE = 9;

function setVel(b: SimBoss, vx: number, vy: number): void {
  b.body.vx = vx;
  b.body.vy = vy;
}

/** Diferencia entre dos ángulos, en (-π, π]. */
function angleDiff(a: number, b: number): number {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

/** ¿(x, y) está en el arco de frente del jefe? */
function inFront(b: SimBoss, x: number, y: number, half: number): boolean {
  return Math.abs(angleDiff(Math.atan2(y - b.body.y, x - b.body.x), b.facing)) <= half;
}

/**
 * ¿Las tenazas paran un golpe que viene de (x, y)? Solo en combate y en postura de cangrejo;
 * aturdido o vulnerable no se cubre. Los ataques en área no pasan por aquí: no se bloquean.
 */
export function clawsBlock(b: SimBoss, x: number, y: number): boolean {
  if (b.profile.archetypeId !== 'AI_APAEC' || b.state.phase !== 'COMBAT' || b.stance !== 'cangrejo') return false;
  return !b.status.has(STATUS_TAG.stunned) && inFront(b, x, y, GUARD_HALF);
}

// ---------------------------------------------------------------- olas y orbes

function stepTides(b: SimBoss, host: MinigameHost, dtMs: number): void {
  if (b.tides.length === 0) return;
  const step = (TIDE_SPEED * dtMs) / 1000;
  for (const t of b.tides) {
    t.x += t.dx * step;
    t.y += t.dy * step;
    for (const p of host.world.players) {
      if (outOfPlay(p) || t.hit.includes(p.id) || !tideTouches(t, p.body.x, p.body.y, p.body.r)) continue;
      // Un golpe por ola y jugador (en pleno dash la atraviesa sin daño)
      t.hit.push(p.id);
      const at = p.body;
      host.strikeWithin(TIDE_DAMAGE, (x, y) => x === at.x && y === at.y);
    }
  }
  const m = 60;
  b.tides = b.tides.filter((t) => t.x > ARENA.left - m && t.x < ARENA.right + m && t.y > ARENA.top - m && t.y < ARENA.bottom + m);
}

/** ¿Se ven los orbes que giran alrededor de su caparazón? */
export function shellOrbsOn(b: SimBoss): boolean {
  return b.state.phase === 'COMBAT' && apaecPhase(b.state) === 3;
}

export function shellOrbPos(b: SimBoss, i: number): { x: number; y: number } {
  const a = b.spiralOffsetRad + (i * Math.PI * 2) / SHELL_ORBS;
  return { x: b.body.x + Math.cos(a) * SHELL_ORBIT_R, y: b.body.y + Math.sin(a) * SHELL_ORBIT_R };
}

function stepShellOrbs(b: SimBoss, host: MinigameHost, dtMs: number): void {
  if (!shellOrbsOn(b)) return;
  b.spiralOffsetRad = (b.spiralOffsetRad + (SHELL_SPIN * dtMs) / 1000) % (Math.PI * 2);
  for (let i = 0; i < SHELL_ORBS; i++) {
    const o = shellOrbPos(b, i);
    host.strikeWithin(SHELL_DAMAGE, (x, y) => Math.hypot(x - o.x, y - o.y) <= SHELL_ORB_R + 11);
  }
}

// ---------------------------------------------------------------- combate

type Attack = 'TIDE' | 'CLAWS' | 'TUMI' | 'DASH' | 'RING';
const CRAB: Record<1 | 2 | 3, Attack[]> = { 1: ['TIDE'], 2: ['TIDE', 'CLAWS'], 3: ['TIDE', 'DASH', 'CLAWS'] };
const WARRIOR: Record<1 | 2 | 3, Attack[]> = { 1: ['TUMI'], 2: ['TUMI'], 3: ['DASH', 'TUMI'] };
const FRENZY: Attack[] = ['TIDE', 'TUMI', 'CLAWS', 'TUMI'];
const IDLE_MS: Record<Phase, number> = { 1: 900, 2: 750, 3: 700, 4: 160 };

/** Un paso de Ai Apaec en combate (también mientras se resuelven sus minijuegos, más tranquilo). */
export function stepApaecCombat(b: SimBoss, host: MinigameHost, dtMs: number, px: number, py: number): void {
  const phase = apaecPhase(b.state);
  const mg = b.state.phase === 'SHIELDED_MINIGAME' ? b.state.activeMinigame : null;
  const body = b.body;
  const angle = Math.atan2(py - body.y, px - body.x);
  const dist = Math.hypot(px - body.x, py - body.y);
  b.patternTimerMs -= dtMs;
  if (b.guardToastMs > 0) b.guardToastMs -= dtMs;
  if (!mg && phase < 4) b.stanceMs -= dtMs;
  stepTides(b, host, dtMs);
  stepShellOrbs(b, host, dtMs);

  // Mira al jugador: de golpe como guerrero, girando despacio como cangrejo. Al telegrafiar queda fijo.
  if (b.pattern === 'IDLE' || b.pattern === 'RING' || b.pattern === 'DASH') turn(b, angle, phase, dtMs);
  b.aimAngle = b.facing;
  const ready = b.patternTimerMs <= 0;

  switch (b.pattern) {
    case 'TIDE': {
      setVel(b, 0, 0);
      if (!ready) return;
      const dx = Math.cos(b.facing);
      const dy = Math.sin(b.facing);
      b.tides.push({ x: body.x + dx * 30, y: body.y + dy * 30, dx, dy, hit: [] });
      host.fx({ k: 'sfx', name: 'bossShieldLock' });
      b.subStep++;
      if (b.subStep >= (phase === 2 || phase === 3 ? 2 : 1)) toIdle(b, phase, false);
      else {
        // La segunda corrige un poco la puntería
        turn(b, angle, phase, 450);
        b.patternTimerMs = TIDE_WARN_MS;
      }
      return;
    }
    case 'CLAWS':
      setVel(b, 0, 0);
      if (!ready) return;
      host.strikeWithin(CLAWS_DAMAGE, (x, y) => Math.hypot(x - body.x, y - body.y) <= CLAWS_R && inFront(b, x, y, Math.PI / 2));
      host.fx({ k: 'sfx', name: 'swordSlash' });
      host.fx({ k: 'slash', x: body.x, y: body.y, r: CLAWS_R - 10, angle: b.facing });
      host.fx({ k: 'shake', ms: 120, intensity: 0.008 });
      toIdle(b, phase, false);
      return;
    case 'TUMI':
      stepTumi(b, host, phase, angle, dist);
      return;
    case 'DASH':
      if (stepCharge(b, host, angle) === 'end') toIdle(b, phase, Boolean(mg));
      return;
    case 'RING': {
      setVel(b, 0, 0);
      if (!ready) return;
      const n = mg?.kind === 'ORBITA' ? 10 : 8;
      for (let i = 0; i < n; i++) host.fireBullet(body.x, body.y, angle + ((i + b.subStep / 2) * Math.PI * 2) / n, 185);
      host.fx({ k: 'sfx', name: 'bossShot' });
      b.subStep++;
      if (b.subStep >= 2) toIdle(b, phase, true);
      else b.patternTimerMs = 480;
      return;
    }
    case 'IDLE':
      break;
    default:
      toIdle(b, phase, Boolean(mg));
      return;
  }

  // Cambio de postura (en el frenesí la postura la pone cada ataque)
  if (!mg && phase < 4 && b.stanceMs <= 0) {
    b.stance = b.stance === 'cangrejo' ? 'guerrero' : 'cangrejo';
    b.stanceMs = STANCE_MS[phase];
    b.patternCycleIdx = 0;
    b.patternTimerMs = 420;
    host.fx({ k: 'boom', x: body.x, y: body.y, color: b.stance === 'cangrejo' ? 0x38bdf8 : 0xfacc15 });
  }

  const speed = mg ? CRAB_SPEED : b.stance === 'cangrejo' ? CRAB_SPEED : b.profile.chaseSpeed;
  if (dist > 70) setVel(b, Math.cos(angle) * speed, Math.sin(angle) * speed);
  else setVel(b, 0, 0);
  if (b.patternTimerMs > 0) return;

  const order: Attack[] = mg ? (mg.kind === 'ORBITA' ? ['RING', 'DASH'] : ['RING']) : phase === 4 ? FRENZY : (b.stance === 'cangrejo' ? CRAB : WARRIOR)[phase];
  const next = order[b.patternCycleIdx++ % order.length];
  b.subStep = 0;
  setVel(b, 0, 0);
  if (next === 'DASH') {
    startCharge(b, angle, mg ? 900 : 700, mg ? 0 : 1);
    return;
  }
  if (phase === 4 && !mg) {
    b.stance = next === 'TUMI' ? 'guerrero' : 'cangrejo';
    b.facing = angle;
  }
  b.pattern = next;
  b.patternTimerMs = next === 'TIDE' ? TIDE_WARN_MS : next === 'CLAWS' ? CLAWS_WARN_MS : next === 'TUMI' ? 1300 : 300;
}

function turn(b: SimBoss, angle: number, phase: Phase, dtMs: number): void {
  if (b.stance === 'guerrero') {
    b.facing = angle;
    return;
  }
  const max = (CRAB_TURN[phase] * dtMs) / 1000;
  const d = angleDiff(angle, b.facing);
  b.facing = angleDiff(b.facing + Math.max(-max, Math.min(max, d)), 0);
}

/** Corte de Tumi: se acerca, marca el arco y corta (dos cortes desde la fase 3). Si no llega, lanza un abanico. */
function stepTumi(b: SimBoss, host: MinigameHost, phase: Phase, angle: number, dist: number): void {
  const body = b.body;
  if (b.subStep === 0) {
    b.facing = angle;
    if (dist <= 92) {
      b.subStep = 1;
      b.patternTimerMs = phase === 4 ? 340 : 440;
      setVel(b, 0, 0);
      return;
    }
    if (b.patternTimerMs > 0) {
      setVel(b, Math.cos(angle) * 215, Math.sin(angle) * 215);
      return;
    }
    setVel(b, 0, 0);
    for (const off of [-0.2, 0, 0.2]) host.fireBullet(body.x, body.y, angle + off, b.profile.bulletSpeed);
    host.fx({ k: 'sfx', name: 'bossShot' });
    toIdle(b, phase, false);
    return;
  }
  setVel(b, 0, 0);
  if (b.patternTimerMs > 0) return;
  host.strikeWithin(TUMI_DAMAGE, (x, y) => Math.hypot(x - body.x, y - body.y) <= TUMI_R && inFront(b, x, y, TUMI_HALF));
  host.fx({ k: 'sfx', name: 'swordSlash' });
  host.fx({ k: 'slash', x: body.x, y: body.y, r: TUMI_R - 8, angle: b.facing });
  if (b.subStep === 1 && phase >= 3) {
    b.subStep = 2;
    b.facing = angle;
    b.patternTimerMs = 360;
    return;
  }
  toIdle(b, phase, false);
}

function toIdle(b: SimBoss, phase: Phase, calm: boolean): void {
  b.pattern = 'IDLE';
  b.subStep = 0;
  b.dashActive = false;
  b.patternTimerMs = calm ? 1250 : IDLE_MS[phase];
}

// ---------------------------------------------------------------- minijuego: Órbita Escudo

export const ORBIT_R = 96;
export const ORBIT_ORB_R = 20;
/** Giro (rad/s): una vuelta cada 5,7 s. */
const ORBIT_SPEED = 1.1;
/** Distancia mínima a las paredes durante la Órbita y lo rápido que vuelve (más que su embestida). */
const ORBIT_MARGIN = ORBIT_R + ORBIT_ORB_R;
const ORBIT_WALL_SPEED = 650;
const clampStep = (d: number, max: number) => Math.max(-max, Math.min(max, d));
/** Alcance del cuerpo del jefe para invertir el giro. */
const BODY_REACH = 34;

export function orbitPos(b: SimBoss, mg: OrbitMinigameState, i: number): { x: number; y: number } {
  const a = mg.angle + (i * Math.PI * 2) / mg.orbs.length;
  return { x: b.body.x + Math.cos(a) * ORBIT_R, y: b.body.y + Math.sin(a) * ORBIT_R };
}

export const orbitMinigame: BossMinigameDef<OrbitMinigameState> = {
  final: false,
  inPlace: true,
  keepsAttacking: true,

  update(mg, host, f) {
    // Se aparta de las paredes: los 4 orbes quedan siempre dentro de la arena, a la vista
    const c = host.boss.body;
    const step = (ORBIT_WALL_SPEED * f.dtMs) / 1000;
    c.x += clampStep(Math.min(ARENA.right - ORBIT_MARGIN, Math.max(ARENA.left + ORBIT_MARGIN, c.x)) - c.x, step);
    c.y += clampStep(Math.min(ARENA.bottom - ORBIT_MARGIN, Math.max(ARENA.top + ORBIT_MARGIN, c.y)) - c.y, step);
    mg.angle = (mg.angle + (mg.spin * ORBIT_SPEED * f.dtMs) / 1000) % (Math.PI * 2);
    if (mg.reverseCdMs > 0) mg.reverseCdMs -= f.dtMs;
  },

  hit(mg, host, x, y, r) {
    const b = host.boss;
    if (b.orbSwingGuard) return false;
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < mg.orbs.length; i++) {
      const o = orbitPos(b, mg, i);
      const d = Math.hypot(x - o.x, y - o.y);
      if (d <= r + ORBIT_ORB_R && d < bestD) {
        best = i;
        bestD = d;
      }
    }
    if (best >= 0) {
      b.orbSwingGuard = true;
      const o = orbitPos(b, mg, best);
      const glyph = mg.orbs[best];
      host.fx({ k: 'boom', x: o.x, y: o.y, color: glyph.colorHex });
      if (best === mg.valid) host.succeed(`⚡ ¡Era el orbe de ${glyph.shortName}! El escudo estalla: ¡pégale ahora (x2,25)!`);
      else host.fail(`❌ El orbe de ${glyph.shortName} no era: había que golpear el de ${mg.orbs[mg.valid].shortName}.`);
      return true;
    }
    if (!mg.reverses || Math.hypot(x - b.body.x, y - b.body.y) > r + BODY_REACH) return false;
    // Golpe al cuerpo: el giro se invierte (con una pausa, para que una ráfaga no lo haga temblar)
    b.orbSwingGuard = true;
    b.swingHit = true;
    if (mg.reverseCdMs <= 0) {
      mg.spin = mg.spin === 1 ? -1 : 1;
      mg.reverseCdMs = 700;
      host.fx({ k: 'sfx', name: 'puzzleStepOk' });
      host.fx({ k: 'boom', x: b.body.x, y: b.body.y, color: 0x38bdf8 });
    }
    return true;
  }
};
