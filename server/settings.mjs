import { audit } from './audit.mjs';
import { hasDb, query, transaction } from './db.mjs';

/**
 * v0.26.1: AJUSTES DEL SERVIDOR (`app_settings`), con caché corto en memoria.
 * - `maintenance`: bloquea partidas nuevas en `gameServer.mjs`; las que están en curso terminan normal.
 * - `debug`: `on` | `off` | `school_off` (apagada en horario escolar, hora de Lima `America/Lima`).
 *   `GAME_DEBUG=1` sigue siendo el interruptor maestro: sin él, nunca hay depuración.
 */

export const SCHOOL_TIMEZONE = 'America/Lima';
export const DEFAULT_MAINTENANCE_MSG = 'El servidor está en mantenimiento. Las partidas nuevas vuelven en unos minutos.';
export const DEBUG_MODES = ['on', 'off', 'school_off'];
export const SETTINGS_CACHE_TTL_MS = 5_000;

export const DEFAULT_MAINTENANCE = Object.freeze({
  enabled: false,
  message: ''
});

export const DEFAULT_SCHOOL_SCHEDULE = Object.freeze({
  /** v0.26.1: 0 = domingo, 1 = lunes … 5 = viernes, 6 = sábado. Por defecto: lunes a viernes. */
  days: Object.freeze([1, 2, 3, 4, 5]),
  start: '07:30',
  end: '15:30',
  tz: SCHOOL_TIMEZONE
});

export const DEFAULT_DEBUG_SETTING = Object.freeze({
  mode: 'on',
  schedule: DEFAULT_SCHOOL_SCHEDULE
});

const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** v0.26.1: convierte 'HH:MM' en minutos desde medianoche (0..1439), o null si no es válido. */
export function parseHHMM(raw) {
  if (typeof raw !== 'string') return null;
  const m = HHMM_RE.exec(raw.trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

/** v0.26.1: limpia el ajuste de mantenimiento. */
export function cleanMaintenance(input, fallback = DEFAULT_MAINTENANCE) {
  if (!input || typeof input !== 'object') {
    return { value: { enabled: Boolean(fallback.enabled), message: String(fallback.message || '') } };
  }
  const enabled = input.enabled !== undefined ? Boolean(input.enabled) : Boolean(fallback.enabled);
  const message =
    input.message !== undefined
      ? (typeof input.message === 'string' ? input.message.replace(/\s+/g, ' ').trim().slice(0, 240) : '')
      : String(fallback.message || '');
  return { value: { enabled, message } };
}

/** v0.26.1: limpia y valida el ajuste de depuración y su horario escolar. */
export function cleanDebugSetting(input, fallback = DEFAULT_DEBUG_SETTING) {
  const base = fallback ?? DEFAULT_DEBUG_SETTING;
  if (!input || typeof input !== 'object') {
    return {
      value: {
        mode: DEBUG_MODES.includes(base.mode) ? base.mode : 'on',
        schedule: {
          days: [...base.schedule.days],
          start: base.schedule.start,
          end: base.schedule.end,
          tz: SCHOOL_TIMEZONE
        }
      }
    };
  }
  const mode = input.mode !== undefined ? input.mode : base.mode;
  if (!DEBUG_MODES.includes(mode)) return { error: 'Elige encendida, apagada o apagada en horario escolar.' };

  const schedIn = input.schedule && typeof input.schedule === 'object' ? input.schedule : {};
  let days = [...base.schedule.days];
  if (schedIn.days !== undefined) {
    if (!Array.isArray(schedIn.days)) return { error: 'Los días del horario no son válidos.' };
    const parsed = [];
    for (const d of schedIn.days) {
      if (!Number.isInteger(d) || d < 0 || d > 6) return { error: 'Los días del horario deben ir de domingo (0) a sábado (6).' };
      if (!parsed.includes(d)) parsed.push(d);
    }
    days = parsed.sort((a, b) => a - b);
  }
  const start = schedIn.start !== undefined ? String(schedIn.start).trim() : base.schedule.start;
  const end = schedIn.end !== undefined ? String(schedIn.end).trim() : base.schedule.end;
  const startMin = parseHHMM(start);
  const endMin = parseHHMM(end);
  if (startMin === null) return { error: 'La hora de inicio no es válida (usa HH:MM).' };
  if (endMin === null) return { error: 'La hora de fin no es válida (usa HH:MM).' };
  if (startMin >= endMin) return { error: 'La hora de fin debe ser posterior a la de inicio.' };

  return {
    value: {
      mode,
      schedule: { days, start, end, tz: SCHOOL_TIMEZONE }
    }
  };
}

const LIMA_FMT = new Intl.DateTimeFormat('en-US', {
  timeZone: SCHOOL_TIMEZONE,
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
});
const WEEKDAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** v0.26.1: día de la semana (0=Dom..6=Sáb) y hora actual en Lima (America/Lima). */
export function limaTimeParts(date = new Date()) {
  const parts = LIMA_FMT.formatToParts(date);
  const wk = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  const hhmm = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  return { day: WEEKDAYS[wk] ?? 1, hour, minute, minutes: hour * 60 + minute, hhmm };
}

/** v0.26.1: ¿la fecha dada cae dentro del horario escolar de Lima `[start, end)`? */
export function isInSchoolHours(schedule = DEFAULT_SCHOOL_SCHEDULE, date = new Date()) {
  const startMin = parseHHMM(schedule?.start);
  const endMin = parseHHMM(schedule?.end);
  if (startMin === null || endMin === null || !Array.isArray(schedule?.days)) return false;
  const now = limaTimeParts(date);
  return schedule.days.includes(now.day) && now.minutes >= startMin && now.minutes < endMin;
}

/**
 * v0.26.1: calcula si la depuración está permitida ahora mismo.
 * Sin `masterEnv` (`GAME_DEBUG=1`), nunca hay depuración.
 */
export function computeDebugAllowed({ masterEnv, debugSetting = DEFAULT_DEBUG_SETTING, now = new Date() }) {
  if (!masterEnv) return false;
  if (debugSetting.mode === 'off') return false;
  if (debugSetting.mode === 'school_off') return !isInSchoolHours(debugSetting.schedule, now);
  return true;
}

// ── v0.26.1: caché corto en memoria ──

let cache = {
  maintenance: { ...DEFAULT_MAINTENANCE },
  debug: { mode: DEFAULT_DEBUG_SETTING.mode, schedule: { ...DEFAULT_SCHOOL_SCHEDULE, days: [...DEFAULT_SCHOOL_SCHEDULE.days] } },
  updatedAt: { maintenance: null, debug: null },
  loadedAt: 0
};
let inflight = null;

function applyRows(rows) {
  let maint = { ...DEFAULT_MAINTENANCE };
  let dbg = { mode: DEFAULT_DEBUG_SETTING.mode, schedule: { ...DEFAULT_SCHOOL_SCHEDULE, days: [...DEFAULT_SCHOOL_SCHEDULE.days] } };
  const updatedAt = { maintenance: null, debug: null };
  for (const r of rows) {
    if (r.key === 'maintenance') {
      maint = cleanMaintenance(r.value).value;
      updatedAt.maintenance = r.updated_at ?? null;
    } else if (r.key === 'debug') {
      const cleaned = cleanDebugSetting(r.value);
      if (!cleaned.error) dbg = cleaned.value;
      updatedAt.debug = r.updated_at ?? null;
    }
  }
  cache = { maintenance: maint, debug: dbg, updatedAt, loadedAt: Date.now() };
}

/** v0.26.1: recarga los ajustes desde `app_settings` (sin romper el servidor si la base aún no está lista). */
export async function loadSettings() {
  if (!hasDb()) {
    cache.loadedAt = Date.now();
    return cache;
  }
  if (inflight) return inflight;
  inflight = query("SELECT key, value, updated_at FROM app_settings WHERE key IN ('maintenance', 'debug')")
    .then((r) => {
      applyRows(r.rows);
      return cache;
    })
    .catch((err) => {
      console.warn('[settings] No se pudieron leer los ajustes:', err?.message ?? err);
      cache.loadedAt = Date.now();
      return cache;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** v0.26.1: lee los ajustes (refresca el caché si pasaron más de 5 s). */
export async function getSettings() {
  if (hasDb() && Date.now() - cache.loadedAt > SETTINGS_CACHE_TTL_MS) {
    await loadSettings();
  }
  return cache;
}

/**
 * v0.26.1: lectura síncrona para el bucle del servidor de partidas (`gameServer.mjs`): devuelve el
 * último valor en caché y, si caducó, lanza el refresco en segundo plano sin reordenar mensajes WebSocket.
 */
export function peekSettings() {
  if (hasDb() && Date.now() - cache.loadedAt > SETTINGS_CACHE_TTL_MS && !inflight) {
    void loadSettings();
  }
  return cache;
}

/** v0.26.1: mensaje de mantenimiento si está activo, o `null` si se permiten partidas nuevas. */
export function maintenanceMessageSync() {
  const { maintenance } = peekSettings();
  if (!maintenance.enabled) return null;
  return maintenance.message || DEFAULT_MAINTENANCE_MSG;
}

/** v0.26.1: ¿el servidor de partidas acepta órdenes de depuración ahora mismo? */
export function isDebugAllowedSync(masterEnv = process.env.GAME_DEBUG === '1', now = new Date()) {
  const { debug } = peekSettings();
  return computeDebugAllowed({ masterEnv, debugSetting: debug, now });
}

/** v0.26.1: solo para pruebas: fija o limpia el caché en memoria. */
export function setSettingsCacheForTest(next) {
  cache = {
    maintenance: cleanMaintenance(next?.maintenance).value,
    debug: cleanDebugSetting(next?.debug).value ?? {
      mode: DEFAULT_DEBUG_SETTING.mode,
      schedule: { ...DEFAULT_SCHOOL_SCHEDULE, days: [...DEFAULT_SCHOOL_SCHEDULE.days] }
    },
    updatedAt: { maintenance: null, debug: null },
    loadedAt: next?.expired ? 0 : Date.now()
  };
}

/**
 * v0.26.1: guarda cambios de configuración en `app_settings`, audita cada cambio en la misma
 * transacción y actualiza el caché al instante (sin reiniciar el servidor).
 */
export async function saveSettings(adminId, patch) {
  const saved = await transaction(async (tq) => {
    const curRows = await tq("SELECT key, value, updated_at FROM app_settings WHERE key IN ('maintenance', 'debug') FOR UPDATE");
    let prevMaint = { ...DEFAULT_MAINTENANCE };
    let prevDebug = {
      mode: DEFAULT_DEBUG_SETTING.mode,
      schedule: { ...DEFAULT_SCHOOL_SCHEDULE, days: [...DEFAULT_SCHOOL_SCHEDULE.days] }
    };
    const updatedAt = { maintenance: null, debug: null };
    for (const r of curRows.rows) {
      if (r.key === 'maintenance') {
        prevMaint = cleanMaintenance(r.value).value;
        updatedAt.maintenance = r.updated_at;
      } else if (r.key === 'debug') {
        const c = cleanDebugSetting(r.value);
        if (!c.error) prevDebug = c.value;
        updatedAt.debug = r.updated_at;
      }
    }

    let nextMaint = prevMaint;
    let nextDebug = prevDebug;

    if (patch?.maintenance !== undefined) {
      nextMaint = cleanMaintenance(patch.maintenance, prevMaint).value;
      if (nextMaint.enabled !== prevMaint.enabled || nextMaint.message !== prevMaint.message) {
        const r = await tq(
          `INSERT INTO app_settings (key, value, updated_by, updated_at)
           VALUES ('maintenance', $1::jsonb, $2, now())
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()
           RETURNING updated_at`,
          [JSON.stringify(nextMaint), adminId]
        );
        updatedAt.maintenance = r.rows[0].updated_at;
        await audit(
          { kind: 'admin', id: adminId },
          'config.mantenimiento',
          { kind: 'settings', id: null },
          { prev: prevMaint, next: nextMaint },
          tq
        );
      }
    }

    if (patch?.debug !== undefined) {
      const cleaned = cleanDebugSetting(patch.debug, prevDebug);
      if (cleaned.error) return { error: cleaned.error };
      nextDebug = cleaned.value;
      const modeChanged = nextDebug.mode !== prevDebug.mode;
      const schedChanged = JSON.stringify(nextDebug.schedule) !== JSON.stringify(prevDebug.schedule);
      if (modeChanged || schedChanged) {
        const r = await tq(
          `INSERT INTO app_settings (key, value, updated_by, updated_at)
           VALUES ('debug', $1::jsonb, $2, now())
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()
           RETURNING updated_at`,
          [JSON.stringify(nextDebug), adminId]
        );
        updatedAt.debug = r.rows[0].updated_at;
        if (modeChanged) {
          await audit(
            { kind: 'admin', id: adminId },
            'config.depuracion',
            { kind: 'settings', id: null },
            { prevMode: prevDebug.mode, mode: nextDebug.mode },
            tq
          );
        }
        if (schedChanged) {
          await audit(
            { kind: 'admin', id: adminId },
            'config.horario',
            { kind: 'settings', id: null },
            { prev: prevDebug.schedule, next: nextDebug.schedule },
            tq
          );
        }
      }
    }

    return { maintenance: nextMaint, debug: nextDebug, updatedAt };
  });

  if (saved.error) return saved;
  cache = {
    maintenance: saved.maintenance,
    debug: saved.debug,
    updatedAt: saved.updatedAt,
    loadedAt: Date.now()
  };
  return { settings: cache };
}
