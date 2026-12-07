import type { ActiveBossMinigame } from '../../rules/bossRules';
import {
  finalOrbsPillarsMinigame,
  finalPolarityMinigame,
  finalQuadrantsMinigame,
  finalStoneMinigame,
  finalTotemsMinigame
} from './finalMinigames';
import { orbs4Minigame } from './orbs4';
import { safeZonesMinigame } from './safeZones';
import type { BossMinigameDef, BossMinigameRegistry } from './types';

export type { BossMinigameDef, MinigameFrame, MinigameHost, MinigameOrbVisual } from './types';

/**
 * v0.8.10: registro de minijuegos del jefe. Un minijuego nuevo = un archivo en esta carpeta,
 * su `kind` en `bossRules`/`finalBossRules` y una línea aquí (TypeScript avisa si falta).
 */
export const BOSS_MINIGAMES: BossMinigameRegistry = {
  ORBS_4: orbs4Minigame,
  SAFE_ZONES_3_STEPS: safeZonesMinigame,
  FINAL_STONE: finalStoneMinigame,
  FINAL_TOTEMS: finalTotemsMinigame,
  FINAL_POLARITY: finalPolarityMinigame,
  FINAL_QUADRANTS: finalQuadrantsMinigame,
  FINAL_ORBS_PILLARS: finalOrbsPillarsMinigame
};

/** La definición del minijuego activo (con el tipo general, para llamarla sin `switch`). */
export function minigameDef(mg: ActiveBossMinigame): BossMinigameDef {
  return BOSS_MINIGAMES[mg.kind] as BossMinigameDef;
}
