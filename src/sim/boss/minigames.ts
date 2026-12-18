import type { ActiveBossMinigame } from '../../rules/bossRules';
import type { BossMinigameDef, BossMinigameRegistry } from './types';
import { derrumbeMinigame, emboscadaMinigame, reensamblajeMinigame } from './amaru';
import { pillarsMinigame, turretsMinigame } from './degollador';
import { intiMinigame, magmaTidesMinigame } from './kuntur';
import { orbitMinigame } from './apaec';
import { laserMinigame, opticsMinigame } from './inca';
import { spheresMinigame } from './spheres';
import { lanesMinigame } from './tejedora';

/**
 * v0.11.5: minijuegos del jefe en la simulación (antes `game/bossMinigames/`). Un minijuego
 * nuevo = su `kind` en `bossRules`, su definición aquí y su dibujo en la vista.
 */

export const BOSS_MINIGAMES: BossMinigameRegistry = {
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
  LASER: laserMinigame,
  // v0.27.4: Amaru de Piedra
  DERRUMBE: derrumbeMinigame,
  EMBOSCADA: emboscadaMinigame,
  REENSAMBLAJE: reensamblajeMinigame,
  // v0.27.5: Kuntur Solar
  MAREAS_MAGMA: magmaTidesMinigame,
  RENACIMIENTO_INTI: intiMinigame
};

/** La definición del minijuego activo (con el tipo general, para llamarla sin `switch`). */
export function minigameDef(mg: ActiveBossMinigame): BossMinigameDef {
  return BOSS_MINIGAMES[mg.kind] as BossMinigameDef;
}
