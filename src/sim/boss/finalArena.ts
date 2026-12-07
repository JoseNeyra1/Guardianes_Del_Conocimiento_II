import { CULTURE_GLYPHS, type RomanSlot } from '../../data/codexData';
import type { BossState } from '../../rules/bossRules';
import {
  absorbFinalPolarityOrb,
  conceptMatches,
  deliverFinalRelicOrb,
  finalStoneHitsBoss,
  finalStoneMissed,
  grabFinalStone,
  leaveFinalQuadrants,
  pickFinalRelicOrb,
  stepOnFinalQuadrant,
  toggleFinalTotem,
  validateFinalTotems,
  CRITERION_TEXT,
  type FinalResolution
} from '../../rules/finalBossRules';
import { allocId } from '../world';
import { ROOM_CENTER_X, ROOM_CENTER_Y, ROOM_INNER_H, ROOM_INNER_W, ROOM_INNER_X, ROOM_INNER_Y, getRomanSlotWorldPos } from '../room/layout';
import type { FinalArenaState, MinigameHost } from './types';

/**
 * v0.11.5: LÓGICA DE LA ARENA DEL AMARU (antes en `game/FinalBossArena.ts`). Las reglas de cada
 * minijuego viven en `rules/finalBossRules.ts`; aquí van distancias, orbes que vuelan y la piedra
 * lanzada. La vista (`game/FinalBossArenaView.ts`) dibuja leyendo este estado.
 *  1 Tótems (espada + sello central) · 2 Cuadrantes (pisar en orden) · 3 Reliquias → pilares (tocar)
 *  4 Polaridad (absorber orbes verdaderos) · 5 Sobrevivir + piedra (E agarrar, clic lanzar).
 */

export const SEAL_POS = { x: ROOM_CENTER_X, y: ROOM_CENTER_Y + 30 };
export const RELIC_SPOTS = [
  { x: ROOM_CENTER_X - 120, y: ROOM_CENTER_Y + 150 },
  { x: ROOM_CENTER_X, y: ROOM_CENTER_Y + 150 },
  { x: ROOM_CENTER_X + 120, y: ROOM_CENTER_Y + 150 }
];
export const QUADRANT_R = 62;
const STONE_SPEED = 620;

export type ResolvedFn = (res: FinalResolution) => void;

export function conceptLabel(id: string): string {
  const c = CULTURE_GLYPHS.find((g) => g.id === id);
  return c ? `${c.symbol} ${c.name.replace('Cultura ', '').replace('Imperio ', '')}` : id;
}

export function emptyArena(): FinalArenaState {
  return { builtFor: null, stoneStage: null, swingGuard: false, polarity: [], polaritySpawnMs: 0, thrown: null };
}

export function clearArena(a: FinalArenaState): void {
  a.builtFor = null;
  a.stoneStage = null;
  a.polarity = [];
  a.polaritySpawnMs = 0;
  a.thrown = null;
}

/** Clave del minijuego final activo: cuando cambia, la arena (y su dibujo) se rearma. */
export function arenaKey(state: BossState): string | null {
  const mg = state.activeMinigame;
  if (!mg || !mg.kind.startsWith('FINAL_')) return null;
  return `${mg.kind}#${state.triggeredThresholds.filter(Boolean).length}`;
}

/** Arma (una sola vez por minijuego) el estado del minijuego activo. */
export function ensureArena(a: FinalArenaState, state: BossState): void {
  const key = arenaKey(state);
  const mg = state.activeMinigame;
  if (!key || !mg) return;
  if (a.builtFor === key && !(mg.kind === 'FINAL_STONE' && a.stoneStage !== mg.stage)) return;
  clearArena(a);
  a.builtFor = key;
  if (mg.kind === 'FINAL_POLARITY') a.polaritySpawnMs = 400;
  if (mg.kind === 'FINAL_STONE') a.stoneStage = mg.stage;
}

/** Dónde está un orbe reliquia (en su sitio o en las manos del jugador). */
export function relicOrbPos(state: BossState, orbIndex: number, px: number, py: number): { x: number; y: number } {
  const mg = state.activeMinigame;
  if (mg?.kind === 'FINAL_ORBS_PILLARS' && mg.carriedOrbId === mg.orbs[orbIndex]?.id) return { x: px, y: py - 34 };
  return RELIC_SPOTS[orbIndex % RELIC_SPOTS.length];
}

export function isCarryingStone(a: FinalArenaState, state: BossState | null): boolean {
  const mg = state?.activeMinigame;
  return Boolean(mg && mg.kind === 'FINAL_STONE' && mg.carryingConceptId && !a.thrown);
}

// ----------------------------- golpes de espada -----------------------------
/** Devuelve true si el tajo interactuó con algo del minijuego. */
export function arenaSwordHit(host: MinigameHost, a: FinalArenaState, x: number, y: number, r: number, resolved: ResolvedFn): boolean {
  const state = host.state;
  const mg = state.activeMinigame;
  if (!mg || mg.kind !== 'FINAL_TOTEMS' || a.swingGuard) return false;
  for (const t of mg.totems) {
    const p = getRomanSlotWorldPos(t.slot);
    if (Math.hypot(x - p.x, y - p.y) <= r + 30) {
      a.swingGuard = true;
      toggleFinalTotem(state, t.slot);
      host.fx({ k: 'sfx', name: 'puzzleStepOk' });
      return true;
    }
  }
  if (Math.hypot(x - SEAL_POS.x, y - SEAL_POS.y) <= r + 26) {
    a.swingGuard = true;
    const res = validateFinalTotems(state);
    host.fx({ k: 'toast', msg: res.success ? '⚡ ¡Tótems correctos! El Amaru queda VULNERABLE.' : `❌ Tótems incorrectos: el Amaru se cura (+${res.healed}).` });
    resolved(res);
    return true;
  }
  return false;
}

// ----------------------------- tecla E -----------------------------
export function arenaInteract(host: MinigameHost, px: number, py: number): boolean {
  const state = host.state;
  const mg = state.activeMinigame;
  if (!mg || mg.kind !== 'FINAL_STONE' || mg.stage !== 'STONES' || mg.carryingConceptId) return false;
  for (const s of mg.stones) {
    if (s.crumbled) continue;
    const p = getRomanSlotWorldPos(s.slot);
    if (Math.hypot(px - p.x, py - p.y) > 70) continue;
    const r = grabFinalStone(state, s.slot);
    if (r.grabbed) {
      host.fx({ k: 'sfx', name: 'puzzleStepOk' });
      host.fx({ k: 'toast', msg: '🗿 ¡Piedra Chavín en mano! Apunta y haz CLIC para lanzarla al Amaru.' });
    } else {
      host.fx({ k: 'sfx', name: 'puzzleFail' });
      host.fx({ k: 'crumble', slot: s.slot });
      host.strike(10);
      host.fx({ k: 'toast', msg: `💥 La piedra ${conceptLabel(s.concept.id)} se desmorona. Pista: ¿qué cultura esculpió el Lanzón?` });
    }
    return true;
  }
  return false;
}

/** Lanza la piedra cargada en la dirección indicada. */
export function arenaThrowStone(host: MinigameHost, a: FinalArenaState, fromX: number, fromY: number, angle: number): void {
  if (!isCarryingStone(a, host.state)) return;
  a.thrown = { x: fromX, y: fromY, vx: Math.cos(angle) * STONE_SPEED, vy: Math.sin(angle) * STONE_SPEED, traveled: 0 };
  host.fx({ k: 'sfx', name: 'dash' });
}

// ----------------------------- paso -----------------------------
export function stepArena(host: MinigameHost, a: FinalArenaState, dtMs: number, px: number, py: number, resolved: ResolvedFn): void {
  const state = host.state;
  const mg = state.activeMinigame;
  if (!mg || !mg.kind.startsWith('FINAL_')) {
    if (a.builtFor) clearArena(a);
    return;
  }
  ensureArena(a, state);
  const boss = host.bossBody;

  if (mg.kind === 'FINAL_QUADRANTS') {
    let inside: RomanSlot | null = null;
    for (const q of mg.quadrants) {
      const p = getRomanSlotWorldPos(q.slot);
      if (Math.hypot(px - p.x, py - p.y) <= QUADRANT_R) inside = q.slot;
    }
    if (inside) {
      const r = stepOnFinalQuadrant(state, inside);
      if (!r.ignored) {
        if (r.success) {
          host.fx({ k: 'sfx', name: 'puzzleSolved' });
          host.fx({ k: 'toast', msg: '⚡ ¡Orden correcto! El Amaru queda VULNERABLE.' });
          resolved(r);
        } else if (r.failed) {
          host.fx({ k: 'sfx', name: 'puzzleFail' });
          host.fx({ k: 'toast', msg: `❌ Demasiados errores: el Amaru se cura (+${r.healed}).` });
          resolved(r);
        } else if (r.correctStep) {
          host.fx({ k: 'sfx', name: 'puzzleStepOk' });
        } else if (r.reset) {
          host.fx({ k: 'sfx', name: 'puzzleFail' });
          host.fx({ k: 'shake', ms: 120, intensity: 0.006 });
          host.fx({ k: 'toast', msg: `↩️ Orden incorrecto: la secuencia se reinicia (${mg.mistakes}/${mg.maxMistakes} errores).` });
        }
      }
    } else {
      leaveFinalQuadrants(state);
    }
  } else if (mg.kind === 'FINAL_ORBS_PILLARS') {
    // Recoger un orbe tocándolo
    if (!mg.carriedOrbId) {
      for (let i = 0; i < mg.orbs.length; i++) {
        const o = mg.orbs[i];
        if (o.delivered) continue;
        const spot = RELIC_SPOTS[i % RELIC_SPOTS.length];
        if (Math.hypot(px - spot.x, py - spot.y) < 30 && pickFinalRelicOrb(state, o.id)) {
          host.fx({ k: 'sfx', name: 'pickup' });
          host.fx({ k: 'toast', msg: `${o.relicIcon} Llevas: ${o.relicName}. ¿A qué cultura pertenece?` });
          break;
        }
      }
    }
    if (mg.carriedOrbId) {
      for (const pl of mg.pillars) {
        const p = getRomanSlotWorldPos(pl.slot);
        if (Math.hypot(px - p.x, py - p.y) < 52) {
          const carried = mg.orbs.find((o) => o.id === mg.carriedOrbId)!;
          const r = deliverFinalRelicOrb(state, pl.slot);
          if (r.correctDelivery) {
            host.fx({ k: 'sfx', name: 'puzzleStepOk' });
            host.fx({ k: 'toast', msg: `✔ ${carried.relicName} → ${conceptLabel(pl.concept.id)}. (${mg.delivered}/${mg.needed})` });
          } else {
            // El orbe vuelve a su sitio
            host.fx({ k: 'sfx', name: 'puzzleFail' });
            host.fx({ k: 'shake', ms: 150, intensity: 0.008 });
            host.fx({ k: 'toast', msg: `❌ ${carried.relicName} NO es de ${conceptLabel(pl.concept.id)}: el Amaru se cura (+${r.healedWrong}).` });
          }
          if (r.success) resolved(r);
          break;
        }
      }
    }
  } else if (mg.kind === 'FINAL_POLARITY') {
    a.polaritySpawnMs -= dtMs;
    if (a.polaritySpawnMs <= 0 && a.polarity.length < 7) {
      a.polaritySpawnMs = 850;
      // ~50% verdaderos para que siempre haya material suficiente
      const good = CULTURE_GLYPHS.filter((c) => conceptMatches(c, mg.criterion));
      const bad = CULTURE_GLYPHS.filter((c) => !conceptMatches(c, mg.criterion));
      const pool = host.random() < 0.5 ? good : bad;
      const concept = pool[Math.floor(host.random() * pool.length)];
      const ang = host.random() * Math.PI * 2;
      a.polarity.push({
        id: allocId(host.world),
        conceptId: concept.id,
        x: boss.x,
        y: boss.y + 20,
        r: 26,
        vx: Math.cos(ang) * 95,
        vy: Math.abs(Math.sin(ang)) * 95 + 25,
        lifeMs: 7000
      });
    }
    for (const o of [...a.polarity]) {
      o.lifeMs -= dtMs;
      o.x += (o.vx * dtMs) / 1000;
      o.y += (o.vy * dtMs) / 1000;
      if (o.x < ROOM_INNER_X + 20 || o.x > ROOM_INNER_X + ROOM_INNER_W - 20) o.vx *= -1;
      if (o.y < ROOM_INNER_Y + 20 || o.y > ROOM_INNER_Y + ROOM_INNER_H - 20) o.vy *= -1;
      let remove = o.lifeMs <= 0;
      if (!remove && Math.hypot(px - o.x, py - o.y) < 26) {
        remove = true;
        const r = absorbFinalPolarityOrb(state, o.conceptId);
        if (r.correctOrb) {
          host.fx({ k: 'sfx', name: 'pickup' });
        } else {
          host.fx({ k: 'sfx', name: 'puzzleFail' });
          host.strike(r.punishDamage);
          host.fx({ k: 'toast', msg: `❌ ${conceptLabel(o.conceptId)} no es una cultura ${CRITERION_TEXT[mg.criterion]}: pierdes una carga.` });
        }
        if (r.success) {
          host.fx({ k: 'toast', msg: '⚡ ¡Polaridad completa! El Amaru queda VULNERABLE.' });
          resolved(r);
          return;
        }
      }
      if (remove) a.polarity = a.polarity.filter((x) => x !== o);
    }
  } else if (mg.kind === 'FINAL_STONE') {
    const t = a.thrown;
    if (t) {
      const dx = (t.vx * dtMs) / 1000;
      const dy = (t.vy * dtMs) / 1000;
      t.x += dx;
      t.y += dy;
      t.traveled += Math.hypot(dx, dy);
      if (Math.hypot(t.x - boss.x, t.y - boss.y) < 50) {
        a.thrown = null;
        host.fx({ k: 'shake', ms: 300, intensity: 0.02 });
        const r = finalStoneHitsBoss(state);
        host.fx({ k: 'toast', msg: '🗿💥 ¡La piedra Chavín golpea al Amaru! ¡Último sello roto: VULNERABLE!' });
        resolved(r);
        return;
      }
      if (t.traveled > 700 || t.x < ROOM_INNER_X || t.x > ROOM_INNER_X + ROOM_INNER_W || t.y < ROOM_INNER_Y || t.y > ROOM_INNER_Y + ROOM_INNER_H) {
        // La piedra reaparece en su base
        a.thrown = null;
        finalStoneMissed(state);
        host.fx({ k: 'toast', msg: '🗿 Fallaste el lanzamiento: la piedra volvió a su base. ¡Otra vez [E]!' });
      }
    }
  }
}
