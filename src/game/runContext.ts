import { DEFAULT_CLASS, type ClassId } from '../data/classCatalog';
import { createRunState, type RunState } from '../rules/runState';
import { clearTelemetry } from '../rules/telemetry';
import { gameEvents } from './gameEvents';

/**
 * Contenedor ÚNICO del estado de la run en el navegador.
 * Las escenas y los modales DOM leen/escriben aquí; las reglas puras reciben `runCtx.run`.
 * Solo vive en memoria (se pierde al recargar, por decisión de diseño).
 */
export const runCtx: { run: RunState; classId: ClassId } = {
  run: createRunState(),
  /** v0.9.0: clase elegida en la pantalla de personaje (la usa cada partida nueva). */
  classId: DEFAULT_CLASS
};

/** v0.9.0: fija la clase y empieza su estado de run (antes de crear el juego). */
export function chooseClass(classId: ClassId): void {
  runCtx.classId = classId;
  runCtx.run = createRunState(classId);
}

export function resetRun(seed: string): RunState {
  clearTelemetry();
  runCtx.run = createRunState(runCtx.classId);
  gameEvents.emit('run-started', { seed });
  return runCtx.run;
}

Object.assign(globalThis, { runCtx });
