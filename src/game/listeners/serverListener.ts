import type { EventBus, GameEventMap } from '../gameEvents';
import { reportAnswers, reportCronica, reportFloor, startRunOnServer } from '../session';

/** Reportes al servidor del aula (progreso, Crónica y respuestas). */
export function installServerListener(bus: EventBus<GameEventMap>): Array<() => void> {
  return [
    bus.on('run-started', (e) => startRunOnServer(e.seed)),
    bus.on('floor-entered', (e) => {
      // El Piso 1 de una run nueva ya lo registra /api/run/start
      if (!e.newRun) reportFloor(e.floor);
    }),
    bus.on('cronica-pages', (e) => reportCronica(e.topics)),
    bus.on('question-answered', (e) => reportAnswers([e.answer])),
    bus.on('boss-defeated', (e) => {
      if (e.final) reportFloor(e.floor, true);
    })
  ];
}
