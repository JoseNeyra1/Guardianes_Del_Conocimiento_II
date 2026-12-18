import type { BossMinigameKind, BossState } from '../../rules/bossRules';
import { hitPillar, hitTurret, TURRET_FIRE_EVERY_MS, type PillarStage, type PillarsMinigameState, type TurretsMinigameState } from '../../rules/miniBossRules';
import { ROOM_CENTER_X, ROOM_CENTER_Y, ROOM_INNER_H, ROOM_INNER_W, ROOM_INNER_X, ROOM_INNER_Y } from '../room/layout';
import type { BossMinigameDef, MinigameHost, SimBoss } from './types';

/**
 * v0.27.0: EL DEGOLLADOR DE CHAVÍN (piso I a III, 1200 de vida base). Depredador de emboscada.
 *
 * - Fase 1 (100–75 %): acecha a media distancia, abanicos de 3 huesos y una embestida telegrafiada.
 * - Fase 2 (75–50 %): suma el Salto de Emboscada (desaparece 1 s y cae sobre el jugador con una onda).
 * - Fase 3 (50–25 %): se encienden las Cabezas Clavas de las paredes (chorros horizontales).
 * - Fase 4 (25–0 %): encadena salto + embestida sin descanso.
 *
 * Minijuegos: 75 % Torretas Alternas; 50 % Pilares de Emboscada; 25 % Pilares con saltos.
 */

export const DEGOLLADOR_PLAN: BossMinigameKind[] = ['TORRETAS', 'PILARES', 'PILARES_SALTOS'];

/** Fase del Degollador según su vida (1 a 4). */
export function degolladorPhase(st: BossState): 1 | 2 | 3 | 4 {
  const r = st.hp / st.maxHp;
  return r > 0.75 ? 1 : r > 0.5 ? 2 : r > 0.25 ? 3 : 4;
}

/** Alto de las 3 Cabezas Clavas de cada pared. */
export const CLAVA_HEAD_YS = [ROOM_CENTER_Y - 150, ROOM_CENTER_Y, ROOM_CENTER_Y + 150];
export const CLAVA_LEFT_X = ROOM_INNER_X + 14;
export const CLAVA_RIGHT_X = ROOM_INNER_X + ROOM_INNER_W - 14;
/** Aviso antes de un chorro (las cabezas elegidas brillan). */
export const JET_WARN_MS = 750;

/** Dónde van las 4 torretas: 2 en la pared izquierda y 2 en la derecha. */
const TURRET_SPOTS = [
  { x: ROOM_INNER_X + 42, y: ROOM_CENTER_Y - 100 },
  { x: ROOM_INNER_X + 42, y: ROOM_CENTER_Y + 100 },
  { x: ROOM_INNER_X + ROOM_INNER_W - 42, y: ROOM_CENTER_Y - 100 },
  { x: ROOM_INNER_X + ROOM_INNER_W - 42, y: ROOM_CENTER_Y + 100 }
];
export const TURRET_R = 24;

/** Dónde brotan los pilares (3 o 4). */
const PILLAR_SPOTS = [
  { x: ROOM_CENTER_X - 230, y: ROOM_CENTER_Y - 50 },
  { x: ROOM_CENTER_X + 230, y: ROOM_CENTER_Y - 50 },
  { x: ROOM_CENTER_X - 140, y: ROOM_CENTER_Y + 140 },
  { x: ROOM_CENTER_X + 140, y: ROOM_CENTER_Y + 140 }
];
export const PILLAR_R = 28;

const CHARGE_SPEED = 610;
const CHARGE_MS = 460;
const CHARGE_DAMAGE = 16;
const JUMP_HIDDEN_MS = 1000;
/** El punto de caída sigue al jugador hasta que faltan estos ms; después queda fijo. */
const JUMP_LOCK_MS = 380;
export const JUMP_WAVE_R = 95;
const JUMP_DAMAGE = 18;
const BONE_DAMAGE_SPREAD = 0.22;

/** ¿Está oculto en el aire (salto de emboscada)? No se le puede pegar. */
export function degolladorHidden(b: SimBoss): boolean {
  return b.pattern === 'AMBUSH_JUMP' && b.subStep === 0;
}

function setVel(b: SimBoss, vx: number, vy: number): void {
  b.body.vx = vx;
  b.body.vy = vy;
}

/** ¿El cuerpo está contra una pared de la sala? (fin de la embestida). */
function atWall(b: SimBoss): boolean {
  const { x, y, r } = b.body;
  const m = r + 14;
  return x <= ROOM_INNER_X + m || x >= ROOM_INNER_X + ROOM_INNER_W - m || y <= ROOM_INNER_Y + m || y >= ROOM_INNER_Y + ROOM_INNER_H - m;
}

// ---------------------------------------------------------------- piezas comunes

export function startCharge(b: SimBoss, angle: number, telegraphMs: number, chain: number): void {
  b.pattern = 'DASH';
  b.subStep = 0;
  b.dashActive = false;
  b.dashChainRemaining = chain;
  b.dashDirX = Math.cos(angle);
  b.dashDirY = Math.sin(angle);
  b.patternTimerMs = telegraphMs;
  setVel(b, 0, 0);
}

function startJump(b: SimBoss, px: number, py: number): void {
  b.pattern = 'AMBUSH_JUMP';
  b.subStep = 0;
  b.patternTimerMs = JUMP_HIDDEN_MS;
  b.mark = { x: px, y: py };
  setVel(b, 0, 0);
}

/**
 * Avanza la embestida. Devuelve 'running' mientras sigue, 'chain' si empieza otra, o 'end'.
 * `onMove` se llama en cada paso de la carrera (los pilares miran ahí si los tocó).
 */
export function stepCharge(b: SimBoss, host: MinigameHost, angleToPlayer: number, onMove?: () => boolean): 'running' | 'end' {
  if (!b.dashActive) {
    setVel(b, 0, 0);
    // Apunta al jugador hasta poco antes de salir; después la línea queda fija
    if (b.patternTimerMs > 220) {
      b.dashDirX = Math.cos(angleToPlayer);
      b.dashDirY = Math.sin(angleToPlayer);
    }
    if (b.patternTimerMs <= 0) {
      b.dashActive = true;
      b.patternTimerMs = CHARGE_MS;
      host.fx({ k: 'sfx', name: 'dash' });
    }
    return 'running';
  }
  setVel(b, b.dashDirX * CHARGE_SPEED, b.dashDirY * CHARGE_SPEED);
  host.strikeWithin(CHARGE_DAMAGE, (x, y) => Math.hypot(x - b.body.x, y - b.body.y) < b.body.r + 20);
  if (onMove?.()) return 'end';
  if (b.patternTimerMs <= 0 || atWall(b)) {
    setVel(b, 0, 0);
    b.dashActive = false;
    if (b.dashChainRemaining > 0) {
      b.dashChainRemaining--;
      b.dashDirX = Math.cos(angleToPlayer);
      b.dashDirY = Math.sin(angleToPlayer);
      b.patternTimerMs = 380;
      return 'running';
    }
    return 'end';
  }
  return 'running';
}

/** Avanza el salto. Devuelve 'end' al terminar la caída y la recuperación. */
function stepJump(b: SimBoss, host: MinigameHost, px: number, py: number): 'running' | 'end' {
  setVel(b, 0, 0);
  if (b.subStep === 0) {
    if (b.patternTimerMs > JUMP_LOCK_MS && b.mark) {
      b.mark.x = px;
      b.mark.y = py;
    }
    if (b.patternTimerMs > 0 || !b.mark) return 'running';
    // Cae: aparece en la marca con una onda corta
    const r = b.body.r + 12;
    b.body.x = Math.min(ROOM_INNER_X + ROOM_INNER_W - r, Math.max(ROOM_INNER_X + r, b.mark.x));
    b.body.y = Math.min(ROOM_INNER_Y + ROOM_INNER_H - r, Math.max(ROOM_INNER_Y + r, b.mark.y));
    b.prevX = b.body.x;
    b.prevY = b.body.y;
    const cx = b.body.x;
    const cy = b.body.y;
    host.strikeWithin(JUMP_DAMAGE, (x, y) => Math.hypot(x - cx, y - cy) <= JUMP_WAVE_R);
    host.fx({ k: 'boom', x: cx, y: cy, color: 0xf59e0b });
    host.fx({ k: 'shake', ms: 160, intensity: 0.01 });
    host.fx({ k: 'sfx', name: 'enemyHit' });
    b.mark = null;
    b.subStep = 1;
    b.patternTimerMs = 420;
    return 'running';
  }
  return b.patternTimerMs <= 0 ? 'end' : 'running';
}

/** Chorros de las Cabezas Clavas (fases 3 y 4): en cada pared, una de sus 3 cabezas dispara un chorro horizontal. */
export function stepClavaJets(b: SimBoss, host: MinigameHost, dtMs: number): void {
  const phase = degolladorPhase(b.state);
  if (phase < 3) {
    b.jetLanes = [];
    return;
  }
  b.jetMs -= dtMs;
  if (b.jetLanes.length === 0 && b.jetMs <= JET_WARN_MS) {
    b.jetLanes = [Math.floor(host.random() * 3), Math.floor(host.random() * 3)];
  }
  if (b.jetMs > 0) return;
  const [l, r] = b.jetLanes;
  for (const speed of [300, 345, 390, 435]) {
    host.fireBullet(CLAVA_LEFT_X + 10, CLAVA_HEAD_YS[l ?? 1], 0, speed);
    host.fireBullet(CLAVA_RIGHT_X - 10, CLAVA_HEAD_YS[r ?? 1], Math.PI, speed);
  }
  host.fx({ k: 'sfx', name: 'bossShot' });
  b.jetLanes = [];
  b.jetMs = phase === 4 ? 2100 : 2700;
}

// ---------------------------------------------------------------- combate

const ORDER: Record<1 | 2 | 3 | 4, ('BONE_FAN' | 'DASH' | 'AMBUSH_JUMP')[]> = {
  1: ['BONE_FAN', 'DASH'],
  2: ['BONE_FAN', 'AMBUSH_JUMP', 'DASH'],
  3: ['AMBUSH_JUMP', 'BONE_FAN', 'DASH'],
  4: ['AMBUSH_JUMP', 'DASH']
};
const IDLE_MS: Record<1 | 2 | 3 | 4, number> = { 1: 1100, 2: 950, 3: 850, 4: 260 };

/** Un paso del Degollador en combate (también mientras se resuelven las Torretas). */
export function stepDegolladorCombat(b: SimBoss, host: MinigameHost, dtMs: number, px: number, py: number): void {
  const body = b.body;
  const phase = degolladorPhase(b.state);
  const angle = Math.atan2(py - body.y, px - body.x);
  const dist = Math.hypot(px - body.x, py - body.y);
  b.aimAngle = angle;
  b.patternTimerMs -= dtMs;
  if (b.state.phase === 'COMBAT') stepClavaJets(b, host, dtMs);

  switch (b.pattern) {
    case 'BONE_FAN': {
      setVel(b, 0, 0);
      if (b.patternTimerMs > 0) return;
      for (let i = -1; i <= 1; i++) host.fireBullet(body.x, body.y, angle + i * BONE_DAMAGE_SPREAD, b.profile.bulletSpeed);
      host.fx({ k: 'sfx', name: 'bossShot' });
      b.subStep++;
      if (b.subStep >= 2) toIdle(b, phase);
      else b.patternTimerMs = 380;
      return;
    }
    case 'DASH':
      if (stepCharge(b, host, angle) === 'end') toIdle(b, phase);
      return;
    case 'AMBUSH_JUMP':
      if (stepJump(b, host, px, py) === 'end') {
        // Fase 4: del salto pasa directo a la embestida
        if (phase === 4) startCharge(b, angle, 480, 1);
        else toIdle(b, phase);
      }
      return;
    case 'IDLE':
      break;
    default:
      toIdle(b, phase);
      return;
  }

  // Acecha a media distancia: se acerca si está lejos, retrocede si está cerca, y si no rodea
  const speed = b.profile.chaseSpeed;
  const cx = Math.cos(angle);
  const cy = Math.sin(angle);
  if (dist > 270) setVel(b, cx * speed, cy * speed);
  else if (dist < 180) setVel(b, -cx * speed * 0.8, -cy * speed * 0.8);
  else setVel(b, -cy * speed * 0.6, cx * speed * 0.6);
  if (b.patternTimerMs > 0) return;

  const order = ORDER[phase];
  const next = order[b.patternCycleIdx % order.length];
  b.patternCycleIdx++;
  b.subStep = 0;
  if (next === 'BONE_FAN') {
    b.pattern = 'BONE_FAN';
    b.patternTimerMs = 260;
    setVel(b, 0, 0);
  } else if (next === 'DASH') {
    startCharge(b, angle, phase === 4 ? 520 : 820, phase === 4 ? 1 : 0);
  } else {
    startJump(b, px, py);
    host.fx({ k: 'sfx', name: 'dash' });
  }
}

function toIdle(b: SimBoss, phase: 1 | 2 | 3 | 4): void {
  b.pattern = 'IDLE';
  b.subStep = 0;
  b.dashActive = false;
  b.mark = null;
  b.patternTimerMs = IDLE_MS[phase];
}

// ---------------------------------------------------------------- minijuego: Torretas Alternas

export const turretsMinigame: BossMinigameDef<TurretsMinigameState> = {
  final: false,
  inPlace: true,
  keepsAttacking: true,

  build(mg) {
    mg.turrets.forEach((t, i) => {
      const spot = TURRET_SPOTS[i] ?? TURRET_SPOTS[0];
      t.x = spot.x;
      t.y = spot.y;
      t.side = i < 2 ? 'L' : 'R';
    });
  },

  update(mg, host, f) {
    mg.fireTimerMs -= f.dtMs;
    if (mg.armed.length === 0 && mg.fireTimerMs <= 650) {
      // En cada pared se elige 1 de sus 2 torretas (las que siguen en pie)
      for (const side of ['L', 'R'] as const) {
        const alive = mg.turrets.map((t, i) => ({ t, i })).filter(({ t }) => t.side === side && !t.destroyed);
        if (alive.length) mg.armed.push(alive[Math.floor(host.random() * alive.length)].i);
      }
    }
    if (mg.fireTimerMs > 0) return;
    for (const i of mg.armed) {
      const t = mg.turrets[i];
      if (!t || t.destroyed) continue;
      const dir = t.side === 'L' ? 0 : Math.PI;
      for (const off of [-0.09, 0, 0.09]) host.fireBullet(t.x, t.y, dir + off, 270);
    }
    if (mg.armed.length) host.fx({ k: 'sfx', name: 'bossShot' });
    mg.armed = [];
    mg.fireTimerMs = TURRET_FIRE_EVERY_MS;
  },

  hit(mg, host, x, y, r) {
    const b = host.boss;
    if (b.orbSwingGuard) return false;
    let best = -1;
    let bestD = Infinity;
    mg.turrets.forEach((t, i) => {
      if (t.destroyed) return;
      const d = Math.hypot(x - t.x, y - t.y);
      if (d <= r + TURRET_R && d < bestD) {
        best = i;
        bestD = d;
      }
    });
    if (best < 0) return false;
    b.orbSwingGuard = true;
    const t = mg.turrets[best];
    const res = hitTurret(mg, best);
    host.fx({ k: 'sfx', name: 'enemyHit' });
    b.mgVersion++;
    if (!res.destroyed) return true;
    host.fx({ k: 'boom', x: t.x, y: t.y, color: t.glyph.colorHex });
    if (res.wrong) {
      host.fail(`❌ La cabeza de ${t.glyph.shortName} no había que romperla.`);
    } else if (res.done) {
      host.succeed('⚡ ¡Destruiste las cabezas correctas! El escudo estalla: ¡pégale ahora (x2,25)!');
    } else {
      const left = mg.turrets.filter((q) => q.valid && !q.destroyed).length;
      host.fx({ k: 'sfx', name: 'puzzleStepOk' });
      host.fx({ k: 'toast', msg: `✔ Cabeza de ${t.glyph.shortName} destruida. ${left === 1 ? 'Falta 1.' : `Faltan ${left}.`}` });
    }
    return true;
  }
};

// ---------------------------------------------------------------- minijuego: Pilares de Emboscada

export const pillarsMinigame: BossMinigameDef<PillarsMinigameState> = {
  final: false,
  inPlace: true,

  build(mg) {
    mg.pillars.forEach((p, i) => {
      const spot = PILLAR_SPOTS[i] ?? PILLAR_SPOTS[0];
      p.x = spot.x;
      p.y = spot.y;
    });
  },

  update(mg, host, f) {
    const b = host.boss;
    stepClavaJets(b, host, f.dtMs);
    const angle = Math.atan2(f.playerY - b.body.y, f.playerX - b.body.x);
    b.aimAngle = angle;
    b.patternTimerMs -= f.dtMs;

    if (mg.stage === 'aim' || mg.stage === 'dash') {
      if (mg.stage === 'aim' && b.pattern !== 'DASH') startCharge(b, angle, 1050, 0);
      mg.stage = b.dashActive ? 'dash' : 'aim';
      const res = stepCharge(b, host, angle, () => {
        for (let i = 0; i < mg.pillars.length; i++) {
          const p = mg.pillars[i];
          if (p.broken || Math.hypot(p.x - b.body.x, p.y - b.body.y) > PILLAR_R + b.body.r) continue;
          onPillar(mg, host, i);
          return true;
        }
        return false;
      });
      if (res === 'end' && b.state.activeMinigame === mg) {
        setVel(b, 0, 0);
        b.dashActive = false;
        b.pattern = 'IDLE';
        if ((mg.stage as PillarStage) !== 'stun') {
          mg.stage = 'stun';
          b.patternTimerMs = 380;
        }
      }
      return;
    }

    if (mg.stage === 'stun') {
      setVel(b, 0, 0);
      if (b.patternTimerMs > 0) return;
      mg.cycle++;
      if (mg.jumps && mg.cycle % 2 === 0) {
        mg.stage = 'jump';
        startJump(b, f.playerX, f.playerY);
        host.fx({ k: 'sfx', name: 'dash' });
      } else {
        mg.stage = 'aim';
        startCharge(b, angle, 1050, 0);
      }
      return;
    }

    if (mg.stage === 'jump' && stepJump(b, host, f.playerX, f.playerY) === 'end') {
      mg.stage = 'aim';
      startCharge(b, angle, 1050, 0);
    }
  }
};

function onPillar(mg: PillarsMinigameState, host: MinigameHost, idx: number): void {
  const b = host.boss;
  const p = mg.pillars[idx];
  setVel(b, 0, 0);
  b.dashActive = false;
  b.pattern = 'IDLE';
  mg.stage = 'stun';
  b.patternTimerMs = 750;
  host.fx({ k: 'shake', ms: 200, intensity: 0.012 });
  host.fx({ k: 'boom', x: p.x, y: p.y, color: p.glyph.colorHex });
  const res = hitPillar(mg, idx);
  b.mgVersion++;
  if (res === 'done') {
    host.succeed('⚡ ¡Derribó los pilares en orden! El escudo estalla: ¡pégale ahora (x2,25)!');
  } else if (res === 'ok') {
    host.fx({ k: 'sfx', name: 'puzzleStepOk' });
    host.fx({ k: 'toast', msg: `✔ Pilar de ${p.glyph.shortName} derribado (${mg.next}/${mg.order.length}).` });
  } else if (res === 'reset') {
    host.fx({ k: 'sfx', name: 'puzzleFail' });
    host.fx({ k: 'toast', msg: `✖ ${p.glyph.shortName} no iba ahora: los pilares se levantan de nuevo. Del más antiguo al más reciente.` });
  }
}

/** v0.27.4: el jefe no se ve ni se le puede pegar: en el aire (Degollador) o bajo tierra (Amaru). */
export function bossHidden(b: SimBoss): boolean {
  return b.hidden || degolladorHidden(b);
}
