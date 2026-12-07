import type { FinalMinigameKind, FinalMinigameState } from '../../rules/finalBossRules';
import { sfx } from '../soundFx';
import type { BossMinigameDef, MinigameHost } from './types';

/**
 * Minijuegos del Amaru (jefe final). Su lógica y objetos viven en FinalBossArena; aquí solo
 * va la presión ("bajo fuego") que mete el jefe mientras el jugador los resuelve.
 */
type FinalDef<K extends FinalMinigameKind> = BossMinigameDef<Extract<FinalMinigameState, { kind: K }>>;

/** Una marca de impacto sobre el jugador. */
const impactPressure = (host: MinigameHost, px: number, py: number): number => {
  host.spawnImpactMarks(px, py, 1, 1100);
  return 2600;
};

/** 6 balas en abanico desde el jefe. */
const bulletRingPressure = (host: MinigameHost): number => {
  const b = host.bossSprite;
  for (let i = 0; i < 6; i++) {
    host.fireBullet(b.x, b.y, (i * Math.PI * 2) / 6 + Math.random(), 150);
  }
  sfx.bossShot();
  return 2200;
};

export const finalStoneMinigame: FinalDef<'FINAL_STONE'> = {
  final: true,
  pressure(mg, host, px, py) {
    if (mg.stage !== 'SURVIVE') return 2000;
    // Frenesí: marcas sobre el jugador y ráfagas radiales
    host.spawnImpactMarks(px, py, 2, 800);
    const offset = host.advanceSpiral(0.4);
    const b = host.bossSprite;
    for (let i = 0; i < 10; i++) {
      host.fireBullet(b.x, b.y, offset + (i * Math.PI * 2) / 10, 190);
    }
    sfx.bossShot();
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
