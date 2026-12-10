/**
 * v0.25.2: CONTENIDO DEL PROFESOR (bloques y fichas del Códice). Limpia lo que llega del panel antes
 * de guardarlo. Las listas y los topes son los mismos que `src/data/codexContent.ts` (una prueba lo
 * comprueba): el juego lee estas fichas igual que las 10 culturas de prueba.
 */

/** Los 10 glifos de prueba más un juego base (la librería de glifos llega en la etapa 7). */
export const GLYPHS = [
  '■', '◆', '▲', '✚', '●', '◈', '★', '◉', '✿', '✦',
  '☽', '⬢', '✧', '❖', '☀', '▼', '◐', '✶', '⬟', '✺', '◇', '○'
];

export const PUZZLE_KINDS = ['INTERRUPTORES', 'ANTORCHAS', 'PEDESTALES', 'ALTAR', 'NAZCA', 'BALANZAS', 'MURO', 'HACES', 'INTIHUATANA'];
export const REGIONS = ['COSTA', 'SIERRA'];
export const ZONES = ['NORTE', 'CENTRO', 'SUR'];
export const ERAS = ['AC', 'DC'];
export const STATUSES = ['borrador', 'revision', 'aprobada'];

/** v0.26.0: grados de una clase (el admin enciende o apaga bloques por grado). */
export const GRADES = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'S1', 'S2', 'S3', 'S4', 'S5'];
export const gradeOf = (v) => (GRADES.includes(v) ? v : null);
/** Hasta que exista el admin (etapa 5) publicar aprueba directo. */
export const PUBLISH_STATUS = 'aprobada';

export const LIMITS = {
  blockName: 60,
  blockDescription: 300,
  name: 60,
  shortName: 20,
  periodName: 40,
  yearLabel: 20,
  tag: 24,
  tags: 8,
  relicName: 60,
  relicIcon: 4,
  hito: 120,
  summary: 300,
  codexText: 2000,
  hint: 200,
  wall: 240,
  entitiesPerBlock: 40,
  blocksPerTeacher: 60
};

const str = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
/** Texto largo: conserva los saltos de línea (párrafos del Códice). */
const text = (v, max) =>
  typeof v === 'string'
    ? v
        .replace(/\r\n?/g, '\n')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
        .slice(0, max)
    : '';
const oneOf = (v, list) => (list.includes(v) ? v : null);
const int = (v, min, max) => (Number.isInteger(v) && v >= min && v <= max ? v : null);

/** Un color «#rrggbb» o el ámbar del Códice. */
const color = (v) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : '#f59e0b');

/** Etiquetas en MAYÚSCULAS sin espacios («HORIZONTE_TEMPRANO»), sin repetir. */
export function cleanTags(v) {
  if (!Array.isArray(v)) return [];
  const out = [];
  for (const t of v) {
    const tag = str(t, LIMITS.tag)
      .toUpperCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    if (tag && !out.includes(tag)) out.push(tag);
    if (out.length >= LIMITS.tags) break;
  }
  return out;
}

/** Bloque: nombre, descripción y formatos permitidos (vacío = todos). Lanza un mensaje si falta el nombre. */
export function cleanBlock(body) {
  const name = str(body?.name, LIMITS.blockName);
  if (!name) return { error: 'Escribe el nombre del bloque.' };
  const formats = Array.isArray(body?.formats) ? [...new Set(body.formats.filter((f) => PUZZLE_KINDS.includes(f)))] : [];
  return { block: { name, description: text(body?.description, LIMITS.blockDescription), formats } };
}

/**
 * Ficha. Obligatorios: nombre y glifo. El año va de -10000 a 2100 (negativo = a.C.) y el orden de 1 a 99.
 * Devuelve `{ entity }` o `{ error }` con el mensaje para el profesor.
 */
export function cleanEntity(body) {
  const e = body ?? {};
  const name = str(e.name, LIMITS.name);
  if (!name) return { error: 'Escribe el nombre de la ficha.' };
  const symbol = oneOf(e.symbol, GLYPHS);
  if (!symbol) return { error: 'Elige un glifo para la ficha.' };
  const year = int(e.year, -10000, 2100);
  const order = int(e.order, 1, 99) ?? 1;
  const yearLabel = str(e.yearLabel, LIMITS.yearLabel) || (year === null ? '' : year < 0 ? `${-year} a.C.` : `${year} d.C.`);
  return {
    entity: {
      name,
      shortName: str(e.shortName, LIMITS.shortName) || name.slice(0, LIMITS.shortName),
      symbol,
      color: color(e.color),
      order,
      periodName: str(e.periodName, LIMITS.periodName),
      year,
      yearLabel,
      region: oneOf(e.region, REGIONS),
      zona: oneOf(e.zona, ZONES),
      era: oneOf(e.era, ERAS) ?? (year !== null && year < 0 ? 'AC' : 'DC'),
      tags: cleanTags(e.tags),
      relicName: str(e.relicName, LIMITS.relicName),
      relicIcon: str(e.relicIcon, LIMITS.relicIcon),
      hito: str(e.hito, LIMITS.hito),
      summary: str(e.summary, LIMITS.summary),
      codexText: text(e.codexText, LIMITS.codexText),
      hint: str(e.hint, LIMITS.hint),
      wall: str(e.wall, LIMITS.wall),
      status: e.publish === true ? PUBLISH_STATUS : 'borrador'
    }
  };
}

/** Columnas de `codex_entities` en el orden de `entityParams`. */
export const ENTITY_COLUMNS = [
  'name', 'short_name', 'symbol', 'color', 'ord', 'period_name', 'year', 'year_label', 'region', 'zona', 'era',
  'tags', 'relic_name', 'relic_icon', 'hito', 'summary', 'codex_text', 'hint', 'wall', 'status'
];

export function entityParams(e) {
  return [
    e.name, e.shortName, e.symbol, e.color, e.order, e.periodName, e.year, e.yearLabel, e.region, e.zona, e.era,
    e.tags, e.relicName, e.relicIcon, e.hito, e.summary, e.codexText, e.hint, e.wall, e.status
  ];
}

/** Una fila de la base → la ficha que ve el panel (mismos nombres que `cleanEntity`). */
export function entityFromRow(r) {
  return {
    id: r.id,
    blockId: r.block_id,
    name: r.name,
    shortName: r.short_name,
    symbol: r.symbol,
    color: r.color,
    order: r.ord,
    periodName: r.period_name,
    year: r.year,
    yearLabel: r.year_label,
    region: r.region,
    zona: r.zona,
    era: r.era,
    tags: r.tags,
    relicName: r.relic_name,
    relicIcon: r.relic_icon,
    hito: r.hito,
    summary: r.summary,
    codexText: r.codex_text,
    hint: r.hint,
    wall: r.wall,
    status: r.status,
    reviewNote: r.review_note ?? '',
    position: r.position,
    updatedAt: r.updated_at
  };
}
