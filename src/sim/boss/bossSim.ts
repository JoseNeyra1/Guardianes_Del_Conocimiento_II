import { BALANCE } from '../../data/balanceConfig';
import { STATUS } from '../../data/statusCatalog';
import { applyHit, type Damageable } from '../../rules/applyHit';
import type { DamageModifier } from '../../rules/damage';
import { STATUS_TAG, StatusSet, statusDamageModifiers } from '../../rules/status';
import {
  applyBossHpLoss,
  brokenLockCount,
  createBossState,
  enterBossVulnerable,
  stepBossTimers,
  type BossState
} from '../../rules/bossRules';
import type { FloorBossProfile } from '../../rules/dungeonGenerator';
import { FINAL_PLAN } from '../../rules/amaruRules';
import { FINAL_HEAL_BY_LOCK, FINAL_THRESHOLDS } from '../../rules/kunturRules';
import { bossName, kunturDue, startKuntur, stepFinalCombat, stepKunturArena } from './kuntur';
import { fireEnemyBullet } from '../enemySim';
import { emit } from '../events';
import { moveBody, type Bounds, type SimGeometry } from '../physics';
import type { SimPlayer } from '../player/playerSim';
import { ROOM_CENTER_X, ROOM_CENTER_Y, ROOM_INNER_H, ROOM_INNER_W, ROOM_INNER_X, ROOM_INNER_Y } from '../room/layout';
import type { SimWorld } from '../world';
import { amaruEmerge, amaruPartAt, carriedRock, derrumbeOf, grabRock, isAmaru, isTargetPart, resetSnake, stepAmaruBody, throwRock } from './amaru';
import { minigameDef } from './minigames';
import { DEGOLLADOR_PLAN, bossHidden, stepDegolladorCombat } from './degollador';
import { INCA_PLAN, MAGMA_WARN_MS, hitWalls, stepIncaCombat } from './inca';
import { APAEC_PLAN, clawsBlock, stepApaecCombat } from './apaec';
import { BORDER_WARN_MS, TEJEDORA_PLAN, cutThreads, stepTejedoraCombat } from './tejedora';
import type { CodexEntity } from '../../data/codexEntities';
import { failBossMinigame } from '../../rules/bossRules';
import type { BossAttackPattern, BossFx, MinigameFrame, MinigameHost, SimBoss } from './types';

/**
 * v0.11.5: EL JEFE EN LA SIMULACIÓN (antes `game/BossSystem.ts`). Patrones de ataque, zonas de
 * peligro, escudos de bloqueo, minijuegos y la arena del Amaru corren aquí con pasos fijos; sus
 * balas son balas enemigas de la simulación. Lo que se ve y se oye sale como eventos `bossFx`;
 * el daño al jugador como `bossStrike` y la derrota como `bossDefeated`.
 */

/** Daño de una bala del jefe. */
export const BOSS_BULLET_DAMAGE = 14;
const BOSS_BULLET_RADIUS = 8;
/** Distancia extra al cuerpo del jefe para que un golpe cuente. */
export const BOSS_HIT_REACH = 34;
const SWORD_TAGS: readonly string[] = ['espada'];


/** El jefe se queda 10 px dentro de la sala (contando su radio). */
const BOSS_BOUNDS: Bounds = {
  minX: ROOM_INNER_X + 10,
  minY: ROOM_INNER_Y + 10,
  maxX: ROOM_INNER_X + ROOM_INNER_W - 10,
  maxY: ROOM_INNER_Y + ROOM_INNER_H - 10
};
const bossGeo: SimGeometry = { bounds: BOSS_BOUNDS, solids: [] };

// ---------------------------------------------------------------- creación

/**
 * v0.18.1: aturde al jefe `ms` (corta el ataque en curso y vuelve a esperar). El jefe final no se
 * aturde. Devuelve si lo aturdió.
 */
export function stunBoss(world: SimWorld, ms: number): boolean {
  const b = bossAlive(world);
  if (!b || b.profile.isFinal || b.state.phase !== 'COMBAT') return false;
  b.status.add(STATUS.aturdido, ms);
  b.pattern = 'IDLE';
  b.patternTimerMs = Math.max(b.patternTimerMs, 600);
  b.dashActive = false;
  b.dashChainRemaining = 0;
  b.subStep = 0;
  b.mark = null;
  b.tides = [];
  b.beams = [];
  setVelocity(b, 0, 0);
  return true;
}

/**
 * v0.18.5: atrae al jefe hacia (x, y) hasta quedar a `stopDist`, como mucho `maxDist` px, en
 * `ms` (desliza como en el bloqueo). Solo en combate; también al jefe final.
 */
export function pullBoss(world: SimWorld, x: number, y: number, stopDist: number, maxDist: number, ms: number): boolean {
  const b = bossAlive(world);
  if (!b || b.state.phase !== 'COMBAT' || b.glide) return false;
  const dx = x - b.body.x;
  const dy = y - b.body.y;
  const d = Math.hypot(dx, dy);
  const move = Math.min(maxDist, d - stopDist);
  if (move <= 1) return false;
  b.glide = { fromX: b.body.x, fromY: b.body.y, toX: b.body.x + (dx / d) * move, toY: b.body.y + (dy / d) * move, durMs: ms, elapsedMs: 0 };
  setVelocity(b, 0, 0);
  return true;
}

/** v0.18.2: provoca al jefe `ms`: va por `playerId` (también el jefe final). */
export function tauntBoss(world: SimWorld, playerId: string, ms: number): boolean {
  const b = bossAlive(world);
  if (!b) return false;
  b.status.add(STATUS.provocado, ms);
  b.tauntedBy = playerId;
  return true;
}

/** v0.18.2: a quién persigue el jefe provocado ('' si no lo está). */
export function bossTaunter(b: SimBoss): string {
  return b.status.has(STATUS_TAG.taunted) ? b.tauntedBy : '';
}

/** v0.27.1: un ataque en área corta los hilos de la Tejedora que toca; v0.27.3: y golpea fuerte los muros del Inca. */
export function bossAreaHit(world: SimWorld, x: number, y: number, r: number): void {
  const b = bossAlive(world);
  cutThreads(b, x, y, r);
  hitWalls(b, x, y, r, 2);
}

/** v0.18.1: el jefe recibe más daño `ms` (también el final). */
export function makeBossVulnerable(world: SimWorld, ms: number): void {
  const b = bossAlive(world);
  if (b) b.status.add(STATUS.vulnerable, ms);
}

/** v0.27.0: fichas para los íconos de los minijuegos de los minijefes. */
export interface BossGlyphSource {
  pool: readonly CodexEntity[];
  fill: readonly CodexEntity[];
}

/** v0.27.1: lo propio de cada jefe: sus minijuegos y su paso de combate. */
const MINI_BOSSES: Record<FloorBossProfile['archetypeId'], { plan: typeof DEGOLLADOR_PLAN; combat: typeof stepDegolladorCombat }> = {
  DEGOLLADOR_CHAVIN: { plan: DEGOLLADOR_PLAN, combat: stepDegolladorCombat },
  TEJEDORA_PARACAS: { plan: TEJEDORA_PLAN, combat: stepTejedoraCombat },
  AI_APAEC: { plan: APAEC_PLAN, combat: stepApaecCombat },
  INCA_OBSIDIANA: { plan: INCA_PLAN, combat: stepIncaCombat },
  // v0.27.4: el jefe final usa las reglas comunes (con sus propios umbrales y curación)
  // v0.27.5: con sus dos formas (Amaru de Piedra y Kuntur Solar)
  AMARU_FINAL: { plan: FINAL_PLAN as typeof DEGOLLADOR_PLAN, combat: stepFinalCombat }
};

/** v0.27.0: en cooperativo el jefe tiene un 10 % más de vida por cada jugador de más. */
export function coopBossHp(maxHp: number, players: number): number {
  return Math.round(maxHp * (1 + BALANCE.miniBoss.coopHpPerPlayer * Math.max(0, players - 1)));
}

export function spawnBoss(world: SimWorld, profile: FloorBossProfile, glyphs: BossGlyphSource | null = null): SimBoss {
  const hp = coopBossHp(profile.maxHp, world.players.filter((p) => !p.away).length);
  const mb = BALANCE.miniBoss;
  const mini = MINI_BOSSES[profile.archetypeId];
  const fin = profile.isFinal ? BALANCE.finalBoss : null;
  const state: BossState = createBossState(hp, {
        thresholds: fin ? FINAL_THRESHOLDS : undefined,
        healRatioByLock: fin ? FINAL_HEAL_BY_LOCK : undefined,
        minigamePlan: mini.plan,
        healRatioOnFail: fin?.healRatioOnFail ?? mb.healRatioOnFail,
        vulnerableDurationMs: fin?.vulnerableMs ?? mb.vulnerableMs,
        vulnerableDamageMultiplier: mb.vulnerableMult,
        seedBase: `${profile.archetypeId}-${world.seed}-${world.rng.combat.int(0, 999_999)}`,
        pool: glyphs?.pool ?? [],
        fillPool: glyphs?.fill ?? [],
        cultureId: profile.miniBoss?.cultureId ?? null
      });
  const x = ROOM_CENTER_X;
  const y = ROOM_CENTER_Y - 60;
  const boss: SimBoss = {
    profile,
    state,
    body: { x, y, r: profile.isFinal ? 40 : 32, vx: 0, vy: 0, immovable: true },
    prevX: x,
    prevY: y,
    pattern: 'IDLE',
    patternTimerMs: 1100,
    subStep: 0,
    dashDirX: 0,
    dashDirY: 0,
    dashActive: false,
    dashChainRemaining: 0,
    spiralOffsetRad: 0,
    patternCycleIdx: 0,
    aimAngle: 0,
    swingHit: false,
    orbSwingGuard: false,
    hazards: [],
    pressureMs: 0,
    glide: null,
    orbs: [],
    mgVersion: 0,
    defeated: false,
    sealSeen: null,
    status: new StatusSet(),
    tauntedBy: '',
    mark: null,
    jetMs: 2200,
    jetLanes: [],
    webs: [],
    borderMs: profile.archetypeId === 'INCA_OBSIDIANA' ? MAGMA_WARN_MS : BORDER_WARN_MS,
    hoverMs: 0,
    stance: 'cangrejo',
    stanceMs: 6000,
    facing: Math.PI / 2,
    tides: [],
    guardToastMs: 0,
    walls: [],
    beams: [],
    beamWarnMs: 0,
    snake: [],
    hidden: false,
    mud: [],
    holeIdx: 0,
    form: 1,
    magma: [],
    nodes: [],
    gust: null,
    tornados: [],
    burns: [],
    kMs: 0,
    kIdx: 0
  };
  if (profile.isFinal) resetSnake(boss, x, y);
  world.boss = boss;
  return boss;
}

/** Quita al jefe y sus balas (al salir de la sala). */
export function clearBoss(world: SimWorld): void {
  if (!world.boss) return;
  world.boss = null;
  world.enemyBullets = world.enemyBullets.filter((b) => b.look !== 'boss');
}

/** ¿Hay un jefe vivo al que se le pueda pegar? */
export function bossAlive(world: SimWorld): SimBoss | null {
  const b = world.boss;
  return b && !b.defeated && b.state.phase !== 'DEFEATED' ? b : null;
}

/** ¿El círculo (x, y, r) toca el cuerpo del jefe? */
export function bossOverlaps(world: SimWorld, x: number, y: number, r: number): boolean {
  const b = bossAlive(world);
  if (!b || bossHidden(b)) return false;
  // v0.27.4: el Amaru solo recibe daño en sus segmentos en pie
  if (isAmaru(b)) return amaruPartAt(b, x, y, r, BOSS_HIT_REACH - 10) >= 0;
  return Math.hypot(x - b.body.x, y - b.body.y) <= r + BOSS_HIT_REACH;
}

// ---------------------------------------------------------------- utilidades

function fx(world: SimWorld, f: BossFx): void {
  emit(world.events, { type: 'bossFx', fx: f });
}

/** Castigos del minijuego (al más cercano): v0.25.0 cuentan como daño de un sello. */
function strike(world: SimWorld, b: SimBoss, damage: number): void {
  emit(world.events, { type: 'bossStrike', damage, fromX: b.body.x, fromY: b.body.y, seal: true });
}

/**
 * v0.13.4: el golpe le llega a CADA jugador (no caído) que cumpla `hits`: tajos, embestidas y
 * zonas alcanzan a todos los que están dentro, no solo al que el jefe persigue.
 */
function strikeAll(world: SimWorld, b: SimBoss, damage: number, hits: (x: number, y: number) => boolean): void {
  for (const p of world.players) {
    if (p.downed || p.away || !hits(p.body.x, p.body.y)) continue;
    emit(world.events, { type: 'bossStrike', damage, fromX: b.body.x, fromY: b.body.y, playerId: p.id, seal: b.state.phase === 'SHIELDED_MINIGAME' });
  }
}

const withinOf = (b: SimBoss, r: number) => (x: number, y: number) => Math.hypot(x - b.body.x, y - b.body.y) < r;

function fireBullet(world: SimWorld, b: SimBoss, x: number, y: number, angle: number, speed: number): void {
  fireEnemyBullet(world, x, y, angle, { speed, damage: BOSS_BULLET_DAMAGE, look: 'boss', radius: BOSS_BULLET_RADIUS, tint: b.profile.accentHex });
}

function setVelocity(b: SimBoss, vx: number, vy: number): void {
  b.body.vx = vx;
  b.body.vy = vy;
}

function clearOrbs(b: SimBoss): void {
  b.orbs = [];
  b.mgVersion++;
}

function addCircleHazard(b: SimBoss, x: number, y: number, r: number, delayMs: number, damage: number, lingerMs = 0, color = 0xef4444): void {
  b.hazards.push({ shape: 'circle', x, y, r, w: 0, h: 0, delayMs, lingerMs, damage, detonated: false, color });
}

function addRectHazard(b: SimBoss, x: number, y: number, w: number, h: number, delayMs: number, damage: number, color = 0xf97316): void {
  b.hazards.push({ shape: 'rect', x, y, r: 0, w, h, delayMs, lingerMs: 0, damage, detonated: false, color });
}

function randomArenaPoint(world: SimWorld, margin = 60): { x: number; y: number } {
  const rng = world.rng.combat;
  return {
    x: rng.int(ROOM_INNER_X + margin, ROOM_INNER_X + ROOM_INNER_W - margin),
    y: rng.int(ROOM_INNER_Y + margin, ROOM_INNER_Y + ROOM_INNER_H - margin)
  };
}

function spawnImpactMarks(world: SimWorld, b: SimBoss, px: number, py: number, count: number, delayMs = 950): void {
  addCircleHazard(b, px, py, 62, delayMs, 18);
  for (let i = 1; i < count; i++) {
    const p = randomArenaPoint(world);
    addCircleHazard(b, p.x, p.y, 62, delayMs + i * 120, 18);
  }
  fx(world, { k: 'sfx', name: 'bossShieldLock' });
}

/** Lo que los minijuegos pueden usar del jefe. */
function hostFor(world: SimWorld, b: SimBoss): MinigameHost {
  return {
    world,
    boss: b,
    state: b.state,
    bossBody: b.body,
    addOrb: (slot, x, y) => {
      b.orbs.push({ slot, x, y });
      b.mgVersion++;
    },
    clearOrbs: () => clearOrbs(b),
    rebuild: () => rebuildMinigame(world, b),
    fireBullet: (x, y, a, speed) => fireBullet(world, b, x, y, a, speed),
    spawnImpactMarks: (px, py, count, delayMs) => spawnImpactMarks(world, b, px, py, count, delayMs),
    hazardRect: (x, y, w, h, delayMs, damage, color) => addRectHazard(b, x, y, w, h, delayMs, damage, color),
    hazardCircle: (x, y, r, delayMs, damage, color) => addCircleHazard(b, x, y, r, delayMs, damage, 0, color),
    advanceSpiral: (step) => (b.spiralOffsetRad += step),
    random: () => world.rng.combat.next(),
    fx: (f) => fx(world, f),
    strike: (n) => strike(world, b, n),
    strikeWithin: (n, hits) => strikeAll(world, b, n, hits),
    succeed: (msg) => miniSucceed(world, b, msg),
    fail: (msg) => miniFail(world, b, msg)
  };
}

/** v0.27.0: minijuego de un minijefe superado: estalla el escudo, se limpian las balas y queda vulnerable 3 s. */
function miniSucceed(world: SimWorld, b: SimBoss, msg: string): void {
  enterBossVulnerable(b.state);
  afterMiniGame(world, b);
  fx(world, { k: 'sfx', name: 'bossVulnerable' });
  fx(world, { k: 'shake', ms: 220, intensity: 0.012 });
  fx(world, { k: 'boom', x: b.body.x, y: b.body.y, color: 0x38bdf8 });
  fx(world, { k: 'toast', msg });
}

/** v0.27.0: minijuego fallado (golpe equivocado): castigo en área y el jefe se cura (con techo). */
function miniFail(world: SimWorld, b: SimBoss, msg: string): void {
  const heal = failBossMinigame(b.state);
  miniPunish(world, b, `${msg} ${bossName(b)} se curó +${heal}.`);
}

/** El castigo del fallo: una onda grande alrededor del jefe y un anillo de balas. */
function miniPunish(world: SimWorld, b: SimBoss, msg: string): void {
  afterMiniGame(world, b);
  const mb = BALANCE.miniBoss;
  addCircleHazard(b, b.body.x, b.body.y, mb.punishRadius, 700, mb.punishDamage, 0, 0xdc2626);
  for (let i = 0; i < 16; i++) fireBullet(world, b, b.body.x, b.body.y, (i * Math.PI * 2) / 16, 210);
  fx(world, { k: 'sfx', name: 'puzzleFail' });
  fx(world, { k: 'shake', ms: 220, intensity: 0.012 });
  fx(world, { k: 'toast', msg });
}

function afterMiniGame(world: SimWorld, b: SimBoss): void {
  clearOrbs(b);
  world.enemyBullets = world.enemyBullets.filter((x) => x.look !== 'boss');
  b.pattern = 'IDLE';
  b.subStep = 0;
  b.dashActive = false;
  b.mark = null;
  b.tides = [];
  b.beams = [];
  b.patternTimerMs = 900;
  setVelocity(b, 0, 0);
  // v0.27.4: el Amaru sale de la tierra al terminar la Emboscada
  if (isAmaru(b) && b.hidden) amaruEmerge(b);
}

function rebuildMinigame(world: SimWorld, b: SimBoss): void {
  clearOrbs(b);
  const mg = b.state.activeMinigame;
  if (!mg) return;
  minigameDef(mg).build?.(mg, hostFor(world, b));
}

// ---------------------------------------------------------------- golpes del jugador

/** Cada tajo nuevo del jugador puede volver a golpear al jefe, sus orbes y los tótems. */
export function resetBossSwing(world: SimWorld): void {
  const b = world.boss;
  if (!b) return;
  b.swingHit = false;
  b.orbSwingGuard = false;
}

/**
 * Tajo de espada en (x, y) con radio r. Devuelve true si golpeó algo del jefe. `from`: desde dónde
 * pega el jugador (v0.27.2: las tenazas de Ai Apaec solo paran lo que viene de frente).
 */
export function bossSwordArc(world: SimWorld, x: number, y: number, radius: number, damage: number, from: { x: number; y: number } = { x, y }): boolean {
  const b = bossAlive(world);
  if (!b) return false;
  const st = b.state;

  // v0.27.1: el golpe corta los hilos que toca (y sigue su camino); v0.27.3: y daña los muros
  cutThreads(b, x, y, radius);
  hitWalls(b, x, y, radius);

  // v0.27.0: objetos de los minijuegos de los minijefes (torretas)
  const mgNow = st.activeMinigame;
  if (st.phase === 'SHIELDED_MINIGAME' && mgNow && minigameDef(mgNow).hit?.(mgNow, hostFor(world, b), x, y, radius, from)) return true;
  // v0.27.0: en el aire (salto de emboscada) no se le puede pegar; v0.27.4: ni bajo tierra
  if (bossHidden(b)) return false;

  // v0.27.4: el Amaru: la cabeza y la cola son de piedra; solo los segmentos en pie reciben daño
  if (isAmaru(b)) {
    if (b.swingHit) return false;
    const part = amaruPartAt(b, x, y, radius, BOSS_HIT_REACH - 10);
    if (part < 0) return false;
    b.swingHit = true;
    if (st.phase === 'SHIELDED_MINIGAME' || isTargetPart(b, part)) {
      damageBoss(world, damage, true);
      return true;
    }
    fx(world, { k: 'sfx', name: 'puzzleStepOk' });
    fx(world, { k: 'boom', x, y, color: 0x94a3b8 });
    if (b.guardToastMs <= 0) fx(world, { k: 'toast', msg: '🐍 La cabeza y la cola son de piedra: pégale a los segmentos que brillan.' });
    b.guardToastMs = 2600;
    return true;
  }

  // 2. Golpe directo al jefe
  if (!b.swingHit && Math.hypot(x - b.body.x, y - b.body.y) <= radius + BOSS_HIT_REACH) {
    b.swingHit = true;
    if (clawsBlock(b, from.x, from.y)) {
      fx(world, { k: 'sfx', name: 'puzzleStepOk' });
      fx(world, { k: 'boom', x, y, color: 0x94a3b8 });
      if (b.guardToastMs <= 0) fx(world, { k: 'toast', msg: '🦀 Las tenazas paran los golpes de frente: rodéalo y pégale por la espalda.' });
      b.guardToastMs = 2600;
      return true;
    }
    damageBoss(world, damage, true);
    return true;
  }
  return false;
}

/** Una bala del jugador: golpea tótems, sellos, orbes o al jefe como un tajo pequeño. */
export function bossProjectile(world: SimWorld, x: number, y: number, radius: number, damage: number): boolean {
  resetBossSwing(world);
  return bossSwordArc(world, x, y, radius, damage);
}

// v0.8.8: el jefe como objetivo del pipeline de daño. El escudo de bloqueo y la fase
// vulnerable son modificadores; los umbrales los resuelve applyBossHpLoss.
let hitWorld: SimWorld | null = null;
let hitLanded = false;
const damageable: Damageable<SimBoss> = {
  team: 'hostil',
  modifiers: (b, _intent, out) => {
    const st = b.state;
    if (st.phase === 'DEFEATED') out.push({ kind: 'inmune', id: 'derrotado' });
    else if (st.phase === 'SHIELDED_MINIGAME') out.push({ kind: 'escudado', id: 'escudo-de-bloqueo' });
    else if (st.phase === 'VULNERABLE') out.push({ kind: 'multiplicador', id: 'vulnerable', value: st.vulnerableDamageMultiplier });
    // v0.18.1: vulnerable por estado (mazazo en línea del guerrero)
    if (st.phase !== 'DEFEATED' && st.phase !== 'SHIELDED_MINIGAME') statusDamageModifiers(b.status, out);
  },
  receive: (b, result, intent) => receiveHit(hitWorld!, b, result.finalAmount, intent.tags?.includes('espada') ?? false)
};

/** v0.24.2: el multiplicador del daño que recibe ahora el jefe (fase vulnerable y estados). 1 si no hay. */
export function bossDamageMult(world: SimWorld): number {
  const b = bossAlive(world);
  if (!b) return 1;
  const out: DamageModifier[] = [];
  damageable.modifiers(b, { amount: 1, sourceTeam: 'jugador' }, out);
  return out.reduce((m, x) => (x.kind === 'multiplicador' ? m * x.value : m), 1);
}

/**
 * Daño directo al jefe (espada, habilidades, bombas). Respeta escudos de bloqueo y umbrales.
 * Devuelve true si el daño se aplicó.
 */
export function damageBoss(world: SimWorld, amount: number, sword = false): boolean {
  const b = bossAlive(world);
  if (!b || bossHidden(b)) return false;
  hitWorld = world;
  hitLanded = false;
  applyHit(damageable, b, { amount, sourceTeam: 'jugador', tags: sword ? SWORD_TAGS : undefined });
  hitWorld = null;
  return hitLanded;
}

function receiveHit(world: SimWorld, b: SimBoss, amount: number, announceShield: boolean): void {
  const st = b.state;
  if (st.phase === 'SHIELDED_MINIGAME') {
    if (announceShield) {
      fx(world, { k: 'sfx', name: 'puzzleStepOk' });
      fx(world, { k: 'toast', msg: '🛡️ ¡El Jefe tiene Escudo de Bloqueo! Completa el minijuego para dañarlo.' });
    }
    return;
  }
  const res = applyBossHpLoss(st, amount);
  hitLanded = true;
  fx(world, { k: 'sfx', name: 'enemyHit' });
  fx(world, { k: 'hit', amount: res.dealtDamage, vulnerable: st.phase === 'VULNERABLE' });

  if (res.triggeredLockIndex !== null) {
    enterMinigame(world, b);
  } else if (res.defeatedNow) {
    fx(world, { k: 'sfx', name: 'puzzleSolved' });
    b.defeated = true;
    setVelocity(b, 0, 0);
    b.hazards = [];
    b.webs = [];
    b.tides = [];
    b.walls = [];
    b.beams = [];
    b.orbs = [];
    b.mud = [];
    b.magma = [];
    b.nodes = [];
    b.gust = null;
    b.tornados = [];
    b.burns = [];
    world.enemyBullets = world.enemyBullets.filter((x) => x.look !== 'boss');
    emit(world.events, { type: 'bossDefeated' });
  }
}

/** Empieza un bloqueo: el jefe se desliza arriba, limpia sus balas y arma el minijuego. */
function enterMinigame(world: SimWorld, b: SimBoss): void {
  if (!b.state.activeMinigame) return;
  fx(world, { k: 'sfx', name: 'bossShieldLock' });
  b.pattern = 'IDLE';
  b.dashActive = false;
  b.mark = null;
  b.subStep = 0;
  setVelocity(b, 0, 0);
  world.enemyBullets = world.enemyBullets.filter((x) => x.look !== 'boss');
  const def = minigameDef(b.state.activeMinigame);
  if (def.inPlace) {
    // v0.27.0: los minijefes no se van arriba: siguen peleando donde están
    b.hazards = [];
    b.webs = [];
    b.tides = [];
    b.walls = [];
    b.beams = [];
    b.patternTimerMs = 900;
    rebuildMinigame(world, b);
    fx(world, { k: 'toast', msg: `🛡️ ¡${bossName(b).toUpperCase()} SE ESCUDA! Lee la consigna y consulta el Códice [TAB]. Sigue atacando.` });
    return;
  }
  b.glide = { fromX: b.body.x, fromY: b.body.y, toX: ROOM_CENTER_X, toY: ROOM_INNER_Y + 86, elapsedMs: 0, durMs: 320 };
  b.hazards = [];
  b.pressureMs = 2500;
  rebuildMinigame(world, b);
  fx(world, { k: 'toast', msg: `🛡️ ¡BLOQUEO DE ${b.profile.name.toUpperCase()}! Consulta la consigna y el Códice [TAB].` });
}

// ---------------------------------------------------------------- rocas del Derrumbe y tecla E

/** v0.27.4: ¿este jugador lleva una roca del Derrumbe? (su clic la lanza en vez de atacar) */
export function bossCarryingStone(world: SimWorld, playerId: string): boolean {
  const mg = derrumbeOf(world);
  return Boolean(mg && carriedRock(mg, playerId));
}

export function bossThrowStone(world: SimWorld, playerId: string, x: number, y: number, angle: number): void {
  const mg = derrumbeOf(world);
  if (mg && throwRock(mg, playerId, x, y, angle)) fx(world, { k: 'sfx', name: 'swordSlash' });
}

/** Tecla E en el Derrumbe (agarrar una roca). Devuelve true si la consumió. */
export function bossInteract(world: SimWorld, p: SimPlayer): boolean {
  const mg = derrumbeOf(world);
  if (!mg || !grabRock(mg, p.id, p.body.x, p.body.y)) return false;
  fx(world, { k: 'sfx', name: 'pickup' });
  return true;
}

/** Depuración [F8]: fuerza el siguiente bloqueo (o resuelve el minijuego activo). */
export function debugForceNextLock(world: SimWorld): void {
  const b = bossAlive(world);
  if (!b) return;
  const st = b.state;
  if (st.phase === 'SHIELDED_MINIGAME') {
    clearOrbs(b);
    afterMiniGame(world, b);
    enterBossVulnerable(st);
    fx(world, { k: 'toast', msg: '🛠️ [F8] Minijuego resuelto (depuración).' });
    return;
  }
  st.phase = 'COMBAT';
  const next = st.triggeredThresholds.findIndex((t) => !t);
  if (next === -1) {
    damageBoss(world, st.hp);
    return;
  }
  const target = Math.round(st.maxHp * st.thresholds[next]);
  damageBoss(world, Math.max(1, st.hp - target + 1));
  fx(world, { k: 'toast', msg: `🛠️ [F8] Forzado el bloqueo ${next + 1}/${st.thresholds.length}.` });
}

// ---------------------------------------------------------------- paso

const frame: MinigameFrame = { dtMs: 0, playerX: 0, playerY: 0 };

/** Avanza al jefe un paso de `dtMs` frente al jugador `p`. */
/**
 * v0.25.0: avisa cuando termina un sello (el jefe sale de su minijuego): superado si queda
 * vulnerable o cae; fallado si vuelve al combate. Se mira al principio de cada paso, así cuenta
 * también lo que cambió entre pasos (un golpe al orbe, la derrota).
 */
function watchSeal(world: SimWorld, b: SimBoss): void {
  const st = b.state;
  const now = st.phase === 'SHIELDED_MINIGAME' ? (st.activeMinigame?.kind ?? 'SELLO') : null;
  if (b.sealSeen && now === null) {
    const seal = brokenLockCount(st);
    emit(world.events, {
      type: 'bossSeal',
      boss: b.profile.name,
      seal,
      of: st.thresholds.length,
      threshold: Math.round((st.thresholds[seal - 1] ?? 0) * 100),
      minigame: b.sealSeen,
      ok: st.phase === 'VULNERABLE' || st.phase === 'DEFEATED'
    });
  }
  b.sealSeen = now;
}

export function stepBoss(world: SimWorld, p: SimPlayer, dtMs: number): void {
  const last = world.boss;
  if (last) watchSeal(world, last);
  const b = bossAlive(world);
  if (!b) return;
  const st = b.state;
  const px = p.body.x;
  const py = p.body.y;
  b.prevX = b.body.x;
  b.prevY = b.body.y;

  if (b.status.size > 0) b.status.tick(dtMs);
  const timerRes = stepBossTimers(st, dtMs);
  if (timerRes.miniTimeoutHealed > 0) {
    miniPunish(world, b, `⏱️ Se acabó el tiempo: ${bossName(b)} se curó.`);
  } else if (timerRes.vulnerableEnded) {
    fx(world, { k: 'toast', msg: `${bossName(b)} recuperó la postura.` });
  }
  // v0.27.5: el Amaru se parte y se alza el Kuntur Solar
  if (kunturDue(b)) startKuntur(world, b, (f) => fx(world, f));
  if (b.form === 2) stepKunturArena(world, b, hostFor(world, b), dtMs);

  stepHazards(world, b, dtMs, px, py);

  if (st.phase === 'SHIELDED_MINIGAME') {
    const mg = st.activeMinigame;
    const def = mg ? minigameDef(mg) : null;
    if (mg && def?.update) {
      frame.dtMs = dtMs;
      frame.playerX = px;
      frame.playerY = py;
      def.update(mg, hostFor(world, b), frame);
    }
    // v0.27.0: el minijefe sigue atacando mientras se resuelve
    if (def?.keepsAttacking && st.phase === 'SHIELDED_MINIGAME') stepCombatPatterns(world, b, dtMs, px, py);
  } else if (st.phase === 'VULNERABLE') {
    setVelocity(b, 0, 0);
  } else if (st.phase === 'COMBAT' && b.status.has(STATUS_TAG.stunned)) {
    // v0.18.1: aturdido: quieto y sin atacar
    setVelocity(b, 0, 0);
  } else if (st.phase === 'COMBAT') {
    stepCombatPatterns(world, b, dtMs, px, py);
  }

  // Movimiento: el deslizamiento del bloqueo manda; si no, la velocidad contra los bordes
  if (b.glide) {
    const g = b.glide;
    g.elapsedMs += dtMs;
    const t = Math.min(1, g.elapsedMs / g.durMs);
    const e = 1 - Math.pow(1 - t, 3);
    b.body.x = g.fromX + (g.toX - g.fromX) * e;
    b.body.y = g.fromY + (g.toY - g.fromY) * e;
    if (t >= 1) b.glide = null;
  } else {
    moveBody(b.body, dtMs, bossGeo);
  }
  if (b.guardToastMs > 0 && b.profile.isFinal) b.guardToastMs -= dtMs;
  if (isAmaru(b)) stepAmaruBody(b, dtMs);
}

function stepHazards(world: SimWorld, b: SimBoss, dtMs: number, px: number, py: number): void {
  const list = b.hazards; // las bajas reemplazan la lista: se recorre la de este paso
  for (const z of list) {
    const inside = (x: number, y: number) => (z.shape === 'circle' ? Math.hypot(x - z.x, y - z.y) <= z.r : x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h);
    if (!z.detonated) {
      z.delayMs -= dtMs;
      if (z.delayMs <= 0) {
        z.detonated = true;
        if (z.lingerMs <= 0) {
          fx(world, { k: 'shake', ms: 90, intensity: 0.006 });
          fx(world, { k: 'boom', x: z.shape === 'circle' ? z.x : z.x + z.w / 2, y: z.shape === 'circle' ? z.y : z.y + z.h / 2, color: z.color });
          strikeAll(world, b, z.damage, inside);
          b.hazards = b.hazards.filter((h) => h !== z);
        }
      }
    } else {
      // Estela persistente: daña al pisarla
      z.lingerMs -= dtMs;
      strikeAll(world, b, z.damage, inside);
      if (z.lingerMs <= 0) b.hazards = b.hazards.filter((h) => h !== z);
    }
  }
}

/** v0.27.4: cada jefe tiene su propio paso de combate (ya no queda el jefe genérico). */
function stepCombatPatterns(world: SimWorld, b: SimBoss, dtMs: number, px: number, py: number): void {
  MINI_BOSSES[b.profile.archetypeId].combat(b, hostFor(world, b), dtMs, px, py);
}
