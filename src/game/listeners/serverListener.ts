import type { EventBus, GameEventMap } from '../gameEvents';
import { chosenClass, chosenNet } from '../runContext';
import { LOCAL_PLAYER, type PlayerId } from '../../scenes/rooms/types';
import { flushCodexReading } from '../../ui/codexModal';
import {
  closePartida,
  notePartidaFloor,
  reportAnswers,
  reportCronica,
  reportEvent,
  reportFloor,
  setBeforeLeave,
  setPartidaInfo,
  startRunOnServer
} from '../session';

/** v0.25.0: ¿el evento lo causó el jugador de este navegador? */
function isLocal(by: PlayerId): boolean {
  return by === LOCAL_PLAYER || by === chosenNet()?.playerId;
}

/**
 * Reportes al servidor del aula (progreso, Crónica y respuestas).
 * v0.25.0: también la telemetría del aula (tabla `game_events`). En el cooperativo cada alumno
 * manda lo suyo desde su navegador: los acertijos, las hojas y los sellos son del grupo (todos los
 * registran, con `self` si lo hizo él); la muerte, el Códice y la partida son de cada uno.
 */
export function installServerListener(bus: EventBus<GameEventMap>): Array<() => void> {
  let floor = 1;
  setBeforeLeave(flushCodexReading);
  setPartidaInfo(() => {
    const net = chosenNet();
    const me = net?.playerId;
    return { classId: chosenClass(), partners: (net?.heroes ?? []).filter((h) => h.id !== me).map((h) => h.name) };
  });
  return [
    bus.on('run-started', (e) => {
      // Lo que quedó del Códice abierto es de la partida anterior
      flushCodexReading();
      floor = 1;
      startRunOnServer(e.seed);
    }),
    bus.on('floor-entered', (e) => {
      floor = e.floor;
      notePartidaFloor(e.floor);
      // El Piso 1 de una run nueva ya lo registra /api/run/start
      if (!e.newRun) reportFloor(e.floor);
    }),
    bus.on('cronica-pages', (e) => reportCronica(e.topics)),
    bus.on('question-answered', (e) => reportAnswers([e.answer])),
    bus.on('boss-defeated', (e) => {
      if (!e.final) return;
      reportFloor(e.floor, true);
      closePartida('victoria');
    }),
    // ── v0.25.0: telemetría del aula ──
    bus.on('puzzle-solved', (e) =>
      reportEvent('acertijo', {
        kind: e.kind,
        pieces: e.pieces,
        mistakes: e.mistakes,
        distractors: e.distractors,
        fallback: e.fallback,
        quality: e.quality,
        self: isLocal(e.by),
        floor
      })
    ),
    bus.on('page-found', (e) => reportEvent('hoja', { page: e.pageId, source: e.source ?? 'cofre', self: isLocal(e.by), floor })),
    bus.on('boss-seal', (e) =>
      reportEvent('sello', { boss: e.boss, seal: e.seal, of: e.of, threshold: e.threshold, minigame: e.minigame, ok: e.ok, floor })
    ),
    bus.on('player-downed', (e) => {
      if (isLocal(e.by)) reportEvent('muerte', { floor: e.floor, room: e.room, cause: e.cause, level: e.level });
    }),
    bus.on('codex-closed', (e) => {
      // Abrir y cerrar sin leer nada no cuenta
      if (e.ms >= 500) reportEvent('codice', { ms: e.ms, pages: e.spreads });
    })
  ];
}
