import { describe, expect, it } from 'vitest';
import { EVENT_TYPES, MAX_EVENTS_PER_POST, cleanEvent, cleanEvents } from '../telemetry.mjs';

/** v0.25.0: lo que el servidor acepta de la telemetría del aula. */
describe('telemetría del aula (v0.25.0)', () => {
  it('los 6 tipos del plan', () => {
    expect(EVENT_TYPES).toEqual(['acertijo', 'codice', 'hoja', 'sello', 'muerte', 'partida']);
  });

  it('se queda solo con los campos de cada tipo, recortados a su tipo', () => {
    const e = cleanEvent({
      type: 'acertijo',
      data: { kind: 'NAZCA', pieces: ['chavin_1', 'x'.repeat(90), 7], mistakes: 3.6, distractors: 99, fallback: false, self: 'sí', hack: 'DROP TABLE' }
    });
    expect(e).toEqual({ type: 'acertijo', data: { kind: 'NAZCA', pieces: ['chavin_1', 'x'.repeat(40)], mistakes: 4, distractors: 20, fallback: false } });
  });

  it('las causas y resultados fuera de la lista se descartan', () => {
    expect(cleanEvent({ type: 'muerte', data: { cause: 'meteorito', floor: 2 } })).toEqual({ type: 'muerte', data: { floor: 2 } });
    expect(cleanEvent({ type: 'muerte', data: { cause: 'sello' } })?.data.cause).toBe('sello');
    expect(cleanEvent({ type: 'partida', data: { result: 'empate' } })?.data).toEqual({});
  });

  it('el Códice guarda el tiempo de cada doble página', () => {
    const e = cleanEvent({ type: 'codice', data: { ms: 4200, pages: [{ id: 'chavin_0', pages: ['a', 'b', 'c'], ms: 3100 }, 'basura'] } });
    expect(e?.data).toEqual({ ms: 4200, pages: [{ id: 'chavin_0', pages: ['a', 'b'], ms: 3100 }] });
  });

  it('tipos desconocidos (o heredados de Object) y listas demasiado largas', () => {
    expect(cleanEvent({ type: 'toString', data: {} })).toBeNull();
    expect(cleanEvent({ type: 'nota', data: {} })).toBeNull();
    expect(cleanEvents('no')).toEqual([]);
    const many = Array.from({ length: 50 }, () => ({ type: 'hoja', data: { page: 'p' } }));
    expect(cleanEvents(many)).toHaveLength(MAX_EVENTS_PER_POST);
  });
});
