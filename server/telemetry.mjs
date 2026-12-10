/**
 * v0.25.0: TELEMETRÍA DEL AULA. Lo que el juego de un alumno manda a `/api/events` y se guarda en
 * `game_events` (por alumno y por run; en el cooperativo, cada alumno manda lo suyo).
 *
 * Cada tipo tiene su lista de campos permitidos: lo que no está en la lista se descarta y lo que
 * sí está se recorta a su tipo (número entero con tope, texto corto, sí/no, lista corta). Así nada
 * que mande un cliente puede llenar la base de datos ni romper las consultas del panel.
 */

/** Campos de cada tipo de evento. */
export const EVENT_SPECS = {
  // Sala de acertijo resuelta: formato, fichas, errores, distractores. `self`: abrió el cofre él.
  acertijo: {
    kind: ['str', 20],
    pieces: ['strs', 8, 40],
    mistakes: ['int', 0, 999],
    distractors: ['int', 0, 20],
    fallback: ['bool'],
    quality: ['str', 12],
    self: ['bool'],
    floor: ['int', 0, 20]
  },
  // Lectura del Códice [TAB]: tiempo total abierto y tiempo en cada doble página
  codice: {
    ms: ['int', 0, 3_600_000],
    pages: ['spreads', 40]
  },
  // Hoja recogida (en el cooperativo las hojas son del grupo: `self` dice si la tomó él)
  hoja: {
    page: ['str', 40],
    source: ['str', 20],
    self: ['bool'],
    floor: ['int', 0, 20]
  },
  // Sello de jefe: jefe, número de sello (umbral), minijuego y si se superó
  sello: {
    boss: ['str', 40],
    seal: ['int', 0, 10],
    of: ['int', 0, 10],
    threshold: ['int', 0, 100],
    minigame: ['str', 30],
    ok: ['bool'],
    floor: ['int', 0, 20]
  },
  // Muerte (caer): dónde y por qué
  muerte: {
    floor: ['int', 0, 20],
    room: ['str', 20],
    cause: ['enum', ['jefe', 'sello', 'enemigo', 'trampa', 'otro']],
    level: ['int', 0, 99]
  },
  // Partida: clase, tiempo jugado, piso máximo, cómo terminó y compañeros del cooperativo
  partida: {
    classId: ['str', 20],
    ms: ['int', 0, 86_400_000],
    floor: ['int', 0, 20],
    result: ['enum', ['victoria', 'derrota', 'salida']],
    partners: ['strs', 3, 40]
  }
};

export const EVENT_TYPES = Object.keys(EVENT_SPECS);
export const MAX_EVENTS_PER_POST = 30;

function cleanValue(spec, v) {
  switch (spec[0]) {
    case 'int':
      return typeof v === 'number' && Number.isFinite(v) ? Math.max(spec[1], Math.min(spec[2], Math.round(v))) : undefined;
    case 'str':
      return typeof v === 'string' ? v.trim().slice(0, spec[1]) : undefined;
    case 'bool':
      return typeof v === 'boolean' ? v : undefined;
    case 'enum':
      return spec[1].includes(v) ? v : undefined;
    case 'strs':
      return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, spec[1]).map((x) => x.trim().slice(0, spec[2])) : undefined;
    case 'spreads':
      return Array.isArray(v)
        ? v
            .filter((x) => x && typeof x === 'object')
            .slice(0, spec[1])
            .map((x) => ({
              id: typeof x.id === 'string' ? x.id.slice(0, 40) : '',
              ms: typeof x.ms === 'number' && Number.isFinite(x.ms) ? Math.max(0, Math.min(3_600_000, Math.round(x.ms))) : 0,
              pages: Array.isArray(x.pages) ? x.pages.filter((p) => typeof p === 'string').slice(0, 2).map((p) => p.slice(0, 40)) : []
            }))
        : undefined;
    default:
      return undefined;
  }
}

/** Un evento del cliente, limpio; null si su tipo no existe. */
export function cleanEvent(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const spec = EVENT_SPECS[raw.type];
  if (!spec || !Object.hasOwn(EVENT_SPECS, raw.type)) return null;
  const src = raw.data && typeof raw.data === 'object' && !Array.isArray(raw.data) ? raw.data : {};
  const data = {};
  for (const [key, fieldSpec] of Object.entries(spec)) {
    const v = cleanValue(fieldSpec, src[key]);
    if (v !== undefined) data[key] = v;
  }
  return { type: raw.type, data };
}

/** La lista de eventos de una petición, limpia (los que no sirven se descartan). */
export function cleanEvents(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, MAX_EVENTS_PER_POST).map(cleanEvent).filter(Boolean);
}
