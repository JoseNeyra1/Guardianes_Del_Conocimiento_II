/**
 * TELEMETRÍA MÍNIMA v0.6 (en memoria, sin red ni almacenamiento persistente).
 * Permite cruzar nivel, equipo y % del Códice con el rendimiento en la ronda de balance.
 * En el navegador: `window.telemetry.events()` o `window.telemetry.exportJson()`.
 */

export type TelemetryEventName =
  | 'run_start'
  | 'floor_enter'
  | 'level_up'
  | 'skill_chosen'
  | 'skill_cast'
  | 'enemy_killed'
  | 'player_death'
  | 'chest_opened'
  | 'page_found'
  | 'page_read'
  | 'codex_pct'
  | 'puzzle_solved'
  | 'item_equipped'
  | 'purchase'
  | 'forge'
  | 'consumable_used'
  | 'shield_block'
  | 'boss_lock'
  | 'boss_defeated'
  | 'final_boss_defeated'
  | 'cronica_pages'
  | 'question_answered';

export interface TelemetryEvent {
  t: number;
  name: TelemetryEventName;
  data: Record<string, unknown>;
}

const MAX_EVENTS = 5000;
const events: TelemetryEvent[] = [];
const startedAt = Date.now();

export function track(name: TelemetryEventName, data: Record<string, unknown> = {}): void {
  try {
    events.push({ t: Date.now() - startedAt, name, data });
    if (events.length > MAX_EVENTS) events.shift();
  } catch {
    // La telemetría nunca debe afectar al juego.
  }
}

export function getTelemetryEvents(): readonly TelemetryEvent[] {
  return events;
}

export function clearTelemetry(): void {
  events.length = 0;
}

export function exportTelemetryJson(): string {
  return JSON.stringify(events, null, 2);
}

export function summarizeTelemetry(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of events) out[e.name] = (out[e.name] ?? 0) + 1;
  return out;
}

if (typeof window !== 'undefined') {
  Object.assign(window, {
    telemetry: {
      events: getTelemetryEvents,
      exportJson: exportTelemetryJson,
      summary: summarizeTelemetry,
      clear: clearTelemetry
    }
  });
}
