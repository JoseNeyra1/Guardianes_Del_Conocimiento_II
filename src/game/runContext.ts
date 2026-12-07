import { createRunState, type RunState } from '../rules/runState';
import { clearTelemetry } from '../rules/telemetry';
import { gameEvents } from './gameEvents';

/**
 * Contenedor ÚNICO del estado de la run en el navegador.
 * Las escenas y los modales DOM leen/escriben aquí; las reglas puras reciben `runCtx.run`.
 * Solo vive en memoria (se pierde al recargar, por decisión de diseño).
 */
export const runCtx: { run: RunState } = {
  run: createRunState()
};

export function resetRun(seed: string): RunState {
  clearTelemetry();
  runCtx.run = createRunState();
  gameEvents.emit('run-started', { seed });
  return runCtx.run;
}

Object.assign(globalThis, { runCtx });
