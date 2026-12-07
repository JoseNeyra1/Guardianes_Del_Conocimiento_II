import { afterEach, describe, expect, it, vi } from 'vitest';
import { EVENT_SCOPE, EventBus, MAX_EVENT_DEPTH, gameEvents } from '../game/gameEvents';
import { installGameListeners, uninstallGameListeners } from '../game/listeners';
import { clearTelemetry, getTelemetryEvents } from '../rules/telemetry';

type TestMap = { ping: { n: number }; pong: { n: number } };

describe('eventos del juego (v0.8.7)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    uninstallGameListeners();
  });

  it('entrega en orden de suscripción', () => {
    const bus = new EventBus<TestMap>();
    const seen: string[] = [];
    bus.on('ping', (e) => seen.push(`a${e.n}`));
    bus.on('ping', (e) => seen.push(`b${e.n}`));
    bus.on('pong', () => seen.push('pong'));
    bus.emit('ping', { n: 1 });
    expect(seen).toEqual(['a1', 'b1']);
  });

  it('desuscribirse quita solo a ese oyente, también durante un emit', () => {
    const bus = new EventBus<TestMap>();
    const seen: string[] = [];
    const offA = bus.on('ping', () => {
      seen.push('a');
      offA();
    });
    bus.on('ping', () => seen.push('b'));
    bus.emit('ping', { n: 1 });
    bus.emit('ping', { n: 2 });
    expect(seen).toEqual(['a', 'b', 'b']);
    expect(bus.listenerCount('ping')).toBe(1);
  });

  it('corta las cadenas de eventos demasiado profundas', () => {
    const bus = new EventBus<TestMap>();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let calls = 0;
    bus.on('ping', (e) => {
      calls++;
      bus.emit('ping', { n: e.n + 1 }); // se llama a sí mismo sin fin
    });
    bus.emit('ping', { n: 0 });
    expect(calls).toBe(MAX_EVENT_DEPTH);
    expect(warn).toHaveBeenCalledTimes(1);
    // Tras cortar, la profundidad vuelve a cero
    calls = 0;
    bus.emit('ping', { n: 0 });
    expect(calls).toBe(MAX_EVENT_DEPTH);
  });

  it('un oyente que falla no impide a los demás', () => {
    const bus = new EventBus<TestMap>();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const seen: number[] = [];
    bus.on('ping', () => {
      throw new Error('falla');
    });
    bus.on('ping', (e) => seen.push(e.n));
    bus.emit('ping', { n: 7 });
    expect(seen).toEqual([7]);
  });

  it('cada evento declara si es de juego o cosmético', () => {
    expect(EVENT_SCOPE['enemy-killed']).toBe('game');
    expect(EVENT_SCOPE['page-read']).toBe('cosmetic');
  });

  it('la telemetría guarda los mismos nombres y datos que antes', () => {
    installGameListeners();
    installGameListeners(); // no duplica
    clearTelemetry();
    gameEvents.emit('enemy-killed', { by: 'local', kind: 'BAT', x: 1, y: 2, floor: 2, level: 3 });
    gameEvents.emit('boss-defeated', { floor: 4, level: 9, codexPct: 80, final: true });
    gameEvents.emit('page-found', { by: 'local', pageId: 'p1', source: 'atril' });
    const ev = getTelemetryEvents().map((e) => [e.name, e.data]);
    expect(ev).toEqual([
      ['enemy_killed', { kind: 'BAT', floor: 2, level: 3 }],
      ['final_boss_defeated', { floor: 4, level: 9, codexPct: 80 }],
      ['page_found', { pageId: 'p1', source: 'atril' }]
    ]);
  });
});
