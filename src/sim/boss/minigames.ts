import { ROMAN_SLOTS, type RomanSlot } from '../../data/codexData';
import {
  resolveSafeZoneDetonation,
  type ActiveBossMinigame,
  type OrbsMinigameState,
  type SafeZonesMinigameState
} from '../../rules/bossRules';
import type { FinalMinigameKind, FinalMinigameState } from '../../rules/finalBossRules';
import { ROOM_CENTER_X, ROOM_CENTER_Y, getRomanSlotWorldPos } from '../room/layout';
import type { BossMinigameDef, BossMinigameRegistry, MinigameHost } from './types';
import { pillarsMinigame, turretsMinigame } from './degollador';
import { orbitMinigame } from './apaec';
import { laserMinigame, opticsMinigame } from './inca';
import { spheresMinigame } from './spheres';
import { lanesMinigame } from './tejedora';

/**
 * v0.11.5: minijuegos del jefe en la simulación (antes `game/bossMinigames/`). Un minijuego
 * nuevo = su `kind` en `bossRules`/`finalBossRules`, su definición aquí y su dibujo en la vista.
 */

/** Dónde flotan los 4 Orbes. */
export const ORB_COORDS: Record<RomanSlot, { x: number; y: number }> = {
  I: { x: ROOM_CENTER_X - 180, y: ROOM_CENTER_Y - 10 },
  II: { x: ROOM_CENTER_X + 180, y: ROOM_CENTER_Y - 10 },
  III: { x: ROOM_CENTER_X - 140, y: ROOM_CENTER_Y + 135 },
  IV: { x: ROOM_CENTER_X + 140, y: ROOM_CENTER_Y + 135 }
};

/** Lugares posibles del Orbe de Ruptura (fuera de los pilares). */
export const RUPTURE_SPOTS = [
  { x: ROOM_CENTER_X - 180, y: ROOM_CENTER_Y },
  { x: ROOM_CENTER_X + 180, y: ROOM_CENTER_Y },
  { x: ROOM_CENTER_X, y: ROOM_CENTER_Y + 95 }
];

/** Radio de una zona segura. */
export const SAFE_ZONE_R = 62;

/** 4 Orbes: golpea con la espada el orbe con el sello correcto (lo resuelve el golpe del jugador). */
export const orbs4Minigame: BossMinigameDef<OrbsMinigameState> = {
  final: false,
  build(mg, host) {
    for (const opt of mg.options) {
      const p = ORB_COORDS[opt.slot];
      host.addOrb(opt.slot, p.x, p.y);
    }
  }
};

/** Fracción de la cuenta atrás de una ronda de zonas seguras (0 → 1). */
export function safeZoneProgress(mg: SafeZonesMinigameState): number {
  const total = mg.step === 3 ? 6000 : 5200;
  return Math.min(1, Math.max(0, 1 - mg.stepTimerMs / total));
}

/**
 * Zonas seguras en 3 pasos: pasos 1 y 2, pararse en la zona con el sello correcto antes de
 * que explote la arena; paso 3, golpear el Orbe de Ruptura.
 */
export const safeZonesMinigame: BossMinigameDef<SafeZonesMinigameState> = {
  final: false,

  build(mg, host) {
    if (mg.step === 3 && mg.ruptureOrbActive) {
      const spot = RUPTURE_SPOTS[Math.floor(host.random() * RUPTURE_SPOTS.length)];
      host.addOrb('RUPTURE', spot.x, spot.y);
    }
  },

  update(mg, host, f) {
    mg.stepTimerMs -= f.dtMs;
    if (mg.stepTimerMs > 0) return;

    let currentZone: RomanSlot | null = null;
    if (mg.step === 1 || mg.step === 2) {
      for (const s of ROMAN_SLOTS) {
        const pos = getRomanSlotWorldPos(s);
        if (Math.hypot(f.playerX - pos.x, f.playerY - pos.y) <= SAFE_ZONE_R) {
          currentZone = s;
          break;
        }
      }
    }

    const det = resolveSafeZoneDetonation(host.state, currentZone);
    host.fx({ k: 'shake', ms: 240, intensity: 0.014 });

    if (det.playerTookHeavyDamage) {
      host.fx({ k: 'sfx', name: 'playerHurt' });
      host.strike(28);
      host.fx({ k: 'toast', msg: '💥 ¡Impacto cataclísmico! No estabas en la zona segura (-28 Vida).' });
    } else {
      host.fx({ k: 'sfx', name: 'puzzleStepOk' });
      host.fx({ k: 'toast', msg: '✨ ¡Zona correcta! Esquivaste todo el daño.' });
    }

    if (det.nextStep === 'ENDED') host.clearOrbs();
    else host.rebuild();
  }
};

// ---------------------------------------------------------------- Amaru (jefe final)

type FinalDef<K extends FinalMinigameKind> = BossMinigameDef<Extract<FinalMinigameState, { kind: K }>>;

/** Una marca de impacto sobre el jugador. */
const impactPressure = (host: MinigameHost, px: number, py: number): number => {
  host.spawnImpactMarks(px, py, 1, 1100);
  return 2600;
};

/** 6 balas en abanico desde el jefe. */
const bulletRingPressure = (host: MinigameHost): number => {
  const b = host.bossBody;
  for (let i = 0; i < 6; i++) {
    host.fireBullet(b.x, b.y, (i * Math.PI * 2) / 6 + host.random(), 150);
  }
  host.fx({ k: 'sfx', name: 'bossShot' });
  return 2200;
};

export const finalStoneMinigame: FinalDef<'FINAL_STONE'> = {
  final: true,
  pressure(mg, host, px, py) {
    if (mg.stage !== 'SURVIVE') return 2000;
    // Frenesí: marcas sobre el jugador y ráfagas radiales
    host.spawnImpactMarks(px, py, 2, 800);
    const offset = host.advanceSpiral(0.4);
    const b = host.bossBody;
    for (let i = 0; i < 10; i++) {
      host.fireBullet(b.x, b.y, offset + (i * Math.PI * 2) / 10, 190);
    }
    host.fx({ k: 'sfx', name: 'bossShot' });
    return 1100;
  }
};

export const finalTotemsMinigame: FinalDef<'FINAL_TOTEMS'> = {
  final: true,
  pressure: (_mg, host, px, py) => impactPressure(host, px, py)
};

export const finalPolarityMinigame: FinalDef<'FINAL_POLARITY'> = {
  final: true,
  pressure: (_mg, host, px, py) => impactPressure(host, px, py)
};

export const finalQuadrantsMinigame: FinalDef<'FINAL_QUADRANTS'> = {
  final: true,
  pressure: (_mg, host) => bulletRingPressure(host)
};

export const finalOrbsPillarsMinigame: FinalDef<'FINAL_ORBS_PILLARS'> = {
  final: true,
  pressure: (_mg, host) => bulletRingPressure(host)
};

export const BOSS_MINIGAMES: BossMinigameRegistry = {
  ORBS_4: orbs4Minigame,
  SAFE_ZONES_3_STEPS: safeZonesMinigame,
  FINAL_STONE: finalStoneMinigame,
  FINAL_TOTEMS: finalTotemsMinigame,
  FINAL_POLARITY: finalPolarityMinigame,
  FINAL_QUADRANTS: finalQuadrantsMinigame,
  FINAL_ORBS_PILLARS: finalOrbsPillarsMinigame,
  // v0.27.0: Degollador de Chavín
  TORRETAS: turretsMinigame,
  PILARES: pillarsMinigame,
  // v0.27.1: Tejedora de Paracas
  ESFERAS: spheresMinigame,
  MAREAS: lanesMinigame,
  // v0.27.2: Ai Apaec
  ORBITA: orbitMinigame,
  // v0.27.3: Inca de Obsidiana
  OPTICA: opticsMinigame,
  LASER: laserMinigame
};

/** La definición del minijuego activo (con el tipo general, para llamarla sin `switch`). */
export function minigameDef(mg: ActiveBossMinigame): BossMinigameDef {
  return BOSS_MINIGAMES[mg.kind] as BossMinigameDef;
}
