import { gameEvents } from '../gameEvents';
import { installServerListener } from './serverListener';
import { installSoundListener } from './soundListener';
import { installTelemetryListener } from './telemetryListener';

let installed: Array<() => void> | null = null;

/** Se llama una vez al arrancar el juego (llamarla de nuevo no duplica oyentes). */
export function installGameListeners(): void {
  if (installed) return;
  installed = [
    ...installTelemetryListener(gameEvents),
    ...installSoundListener(gameEvents),
    ...installServerListener(gameEvents)
  ];
}

export function uninstallGameListeners(): void {
  for (const off of installed ?? []) off();
  installed = null;
}
