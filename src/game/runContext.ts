import { DEFAULT_CLASS, type ClassId } from '../data/classCatalog';
import { clearTelemetry } from '../rules/telemetry';
import { gameEvents } from './gameEvents';

/**
 * v0.11.6: solo guarda la CLASE elegida en la pantalla de personaje. El estado de la run ya no
 * es global: vive en la partida (`sim/match.ts`), que es de la escena de juego.
 */
let chosen: ClassId = DEFAULT_CLASS;
/** v0.12.3: semilla de la primera run (la elige el servidor al empezar la partida del lobby). */
let seed = 'ISAAC-0001';

/** v0.9.0: fija la clase elegida (antes de crear el juego). */
export function chooseClass(classId: ClassId): void {
  chosen = classId;
}

export function chosenClass(): ClassId {
  return chosen;
}

export function chooseSeed(s: string): void {
  seed = s;
}

export function chosenSeed(): string {
  return seed;
}

/** v0.12.6: cómo se juega la partida del servidor. */
export interface NetPlay {
  /** El jugador que juega en el servidor (el anfitrión): su id en la partida. */
  playerId: string;
  /** Este navegador solo mira (no es el anfitrión) hasta el cooperativo de la 0.13. */
  spectator: boolean;
  /** v0.12.8: la partida ya estaba en curso (recargó la página): se retoma, no es una run nueva. */
  resumed: boolean;
}

let netPlay: NetPlay | null = null;

/** Juega por el servidor (null: partida local de depuración, sin servidor). */
export function chooseNet(play: NetPlay | null): void {
  netPlay = play;
}

export function chosenNet(): NetPlay | null {
  return netPlay;
}

/** Empieza una run: limpia la telemetría y lo anuncia (la run nueva la crea la partida). */
export function announceNewRun(seed: string): void {
  clearTelemetry();
  gameEvents.emit('run-started', { seed });
}
