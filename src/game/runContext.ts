import { DEFAULT_CLASS, type ClassId } from '../data/classCatalog';
import { clearTelemetry } from '../rules/telemetry';
import { gameEvents } from './gameEvents';

/**
 * v0.11.6: solo guarda la CLASE elegida en la pantalla de personaje. El estado de la run ya no
 * es global: vive en la partida (`sim/match.ts`), que es de la escena de juego.
 */
let chosen: ClassId = DEFAULT_CLASS;

/** v0.9.0: fija la clase elegida (antes de crear el juego). */
export function chooseClass(classId: ClassId): void {
  chosen = classId;
}

export function chosenClass(): ClassId {
  return chosen;
}

/** Empieza una run: limpia la telemetría y lo anuncia (la run nueva la crea la partida). */
export function announceNewRun(seed: string): void {
  clearTelemetry();
  gameEvents.emit('run-started', { seed });
}
