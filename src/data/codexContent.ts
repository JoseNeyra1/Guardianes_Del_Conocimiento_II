import { parseWallTemplate } from '../rules/puzzles/muro';
import type { PuzzleKind } from '../rules/puzzles/types';
import type { CodexEntity, CodexEra, CodexRegion, CodexZone } from './codexEntities';
import { GLYPH_LIBRARY, currentGlyph, glyphOf } from './glyphs';

/**
 * v0.25.2: CONTENIDO DEL PROFESOR. Bloques y fichas del Códice que el profesor carga en el panel
 * (tablas `codex_blocks`, `codex_entities` y `class_blocks`). Una ficha tiene los mismos campos que
 * las 10 culturas de prueba (`codexEntities.ts`), más su texto del Códice, la pista poética y la frase
 * del Muro del Cronista. Las listas y los topes son los de `server/content.mjs` (una prueba lo comprueba).
 */

/** v0.28.0: los glifos que puede llevar una ficha (la librería entera). */
export const GLYPHS: readonly string[] = GLYPH_LIBRARY.map((g) => g.char);

/**
 * v0.28.0: el glifo es de la ENTIDAD, no de la ficha: «Cultura Paracas» en un tema y «paracas» en otro
 * son la misma y llevan el mismo glifo. Igual que `entityKey` de `server/content.mjs`.
 */
export function entityKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/^(la |el |los |las )?(cultura |civilizacion |imperio )?/, '');
}

/** Pone a las fichas de una misma entidad el glifo y el color de la primera. */
export function shareGlyphs<T extends { name: string; symbol: string; color: string }>(list: readonly T[]): T[] {
  const first = new Map<string, T>();
  return list.map((e) => {
    const k = entityKey(e.name);
    const f = first.get(k);
    if (!f) first.set(k, e);
    return f && k ? { ...e, symbol: f.symbol, color: f.color } : e;
  });
}

export const CONTENT_LIMITS = {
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
} as const;

export type ContentStatus = 'borrador' | 'revision' | 'aprobada';

export interface TeacherEntity {
  id: number;
  blockId: number;
  name: string;
  shortName: string;
  symbol: string;
  color: string;
  order: number;
  periodName: string;
  year: number | null;
  yearLabel: string;
  region: CodexRegion | null;
  zona: CodexZone | null;
  era: CodexEra;
  tags: string[];
  relicName: string;
  relicIcon: string;
  hito: string;
  summary: string;
  codexText: string;
  hint: string;
  wall: string;
  status: ContentStatus;
  /** v0.26.0: por qué el admin la devolvió a borrador (vacío si no). */
  reviewNote?: string;
  position: number;
}

export interface TeacherBlock {
  id: number;
  name: string;
  description: string;
  /** Formatos de sala permitidos; vacío = todos. */
  formats: PuzzleKind[];
  /** v0.26.0: grados para los que el admin apagó el bloque. */
  gradesOff?: string[];
  entities: TeacherEntity[];
}

/** Lo que se edita de una ficha (sin id, bloque ni posición). */
export type EntityDraft = Omit<TeacherEntity, 'id' | 'blockId' | 'position' | 'status' | 'reviewNote'>;

/** v0.26.0: los grados de una clase (Primaria 1–6, Secundaria 1–5). Igual que en el servidor. */
export const GRADES = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'S1', 'S2', 'S3', 'S4', 'S5'] as const;
export type Grade = (typeof GRADES)[number];
export function gradeLabel(g: string | null | undefined): string {
  if (!g) return 'Sin grado';
  return `${g.slice(1)}.º de ${g[0] === 'P' ? 'Primaria' : 'Secundaria'}`;
}

export function emptyEntity(): EntityDraft {
  return {
    name: '',
    shortName: '',
    symbol: GLYPHS[0],
    color: '#f59e0b',
    order: 1,
    periodName: '',
    year: null,
    yearLabel: '',
    region: null,
    zona: null,
    era: 'DC',
    tags: [],
    relicName: '',
    relicIcon: '',
    hito: '',
    summary: '',
    codexText: '',
    hint: '',
    wall: ''
  };
}

// ───────────────────────────── Avisos ─────────────────────────────
/** Un bloque se puede publicar con avisos; el juego rellena con repaso (0.25.3). */
export const MIN_ENTITIES = 7;
/** Una etiqueta «compartida» la tienen al menos 3 fichas; conviene que haya 2 o más. */
export const SHARED_TAG_MIN = 3;
export const MIN_SHARED_TAGS = 2;

export interface ContentWarning {
  level: 'aviso' | 'error';
  text: string;
}

/** Problemas de una ficha (el Muro con llaves sin cerrar es un error; lo demás, avisos). */
export function entityWarnings(e: EntityDraft): ContentWarning[] {
  const out: ContentWarning[] = [];
  if (e.wall) {
    const parsed = parseWallTemplate(e.wall);
    if (!parsed) out.push({ level: 'error', text: 'La frase del Muro tiene llaves sin cerrar: escribe cada hueco así, {palabra}.' });
    else if (parsed.gaps.length === 0) out.push({ level: 'aviso', text: 'La frase del Muro no tiene huecos: marca las palabras escondidas con llaves, {así}.' });
  }
  if (!e.codexText.trim() && !e.summary.trim()) out.push({ level: 'aviso', text: 'Sin texto del Códice: el alumno no tendrá qué leer.' });
  if (e.year === null) out.push({ level: 'aviso', text: 'Sin año: no entra a los acertijos de cronología.' });
  if (!e.region) out.push({ level: 'aviso', text: 'Sin región: no entra a los acertijos de costa o sierra.' });
  return out;
}

/** Etiquetas que comparten al menos `SHARED_TAG_MIN` fichas del bloque. */
export function sharedTags(entities: readonly Pick<EntityDraft, 'tags'>[]): string[] {
  const count = new Map<string, number>();
  for (const e of entities) for (const t of new Set(e.tags)) count.set(t, (count.get(t) ?? 0) + 1);
  return [...count].filter(([, n]) => n >= SHARED_TAG_MIN).map(([t]) => t).sort();
}

/** Avisos del bloque entero (dejan publicar). */
export function blockWarnings(block: Pick<TeacherBlock, 'entities'>): ContentWarning[] {
  const out: ContentWarning[] = [];
  const live = block.entities.filter((e) => e.status !== 'borrador');
  const drafts = block.entities.length - live.length;
  if (live.length < MIN_ENTITIES) {
    out.push({
      level: 'aviso',
      text: `Tiene ${live.length} ficha${live.length === 1 ? '' : 's'} publicada${live.length === 1 ? '' : 's'}: conviene al menos ${MIN_ENTITIES}. El juego completará las salas con fichas de bloques anteriores (repaso).`
    });
  }
  const shared = sharedTags(live);
  if (live.length > 0 && shared.length < MIN_SHARED_TAGS) {
    out.push({
      level: 'aviso',
      text: `Pocas etiquetas compartidas (${shared.length}): conviene que al menos ${MIN_SHARED_TAGS} etiquetas las tengan ${SHARED_TAG_MIN} fichas o más, para armar distractores.`
    });
  }
  const byGlyph = new Map<string, Map<string, string>>();
  for (const e of block.entities) {
    const names = byGlyph.get(e.symbol) ?? new Map<string, string>();
    names.set(entityKey(e.name), e.name);
    byGlyph.set(e.symbol, names);
  }
  for (const [symbol, names] of byGlyph) {
    if (names.size < 2) continue;
    out.push({ level: 'aviso', text: `El glifo «${glyphOf(symbol)?.name ?? symbol}» lo comparten ${[...names.values()].join(', ').replace(/, ([^,]*)$/, ' y $1')}: dale uno distinto a cada una para que no se confundan en las salas.` });
  }
  const orders = new Set(live.map((e) => e.order));
  if (live.length >= 3 && orders.size < 3) out.push({ level: 'aviso', text: 'Hay menos de 3 periodos (orden) distintos: los acertijos de ordenar quedarán cortos.' });
  if (drafts > 0) out.push({ level: 'aviso', text: `${drafts} ficha${drafts === 1 ? '' : 's'} en borrador: no entra${drafts === 1 ? '' : 'n'} al juego hasta publicarla${drafts === 1 ? '' : 's'}.` });
  return out;
}

// ───────────────────────────── Al juego ─────────────────────────────
/** La ficha del profesor como ficha del Códice del juego (id `t<n>` para no chocar con las de prueba). */
export function toCodexEntity(e: TeacherEntity): CodexEntity {
  return {
    id: `t${e.id}`,
    symbol: e.symbol,
    name: e.name,
    shortName: e.shortName || e.name,
    color: e.color,
    colorHex: parseInt(e.color.slice(1), 16) || 0xf59e0b,
    order: e.order,
    periodName: e.periodName,
    year: e.year ?? 0,
    yearLabel: e.yearLabel,
    region: e.region ?? undefined,
    zona: e.zona ?? undefined,
    era: e.era,
    tags: e.tags,
    relicName: e.relicName,
    relicIcon: e.relicIcon,
    hito: e.hito,
    summary: e.summary || e.codexText.split('\n')[0].slice(0, CONTENT_LIMITS.summary)
  };
}

// ───────────────────────────── La partida (v0.25.3) ─────────────────────────────
/**
 * El contenido de la clase con el que se arma la partida. Lo lee el servidor al empezar (bloques
 * activos de la clase del anfitrión) y viaja al navegador dentro de la partida, así el Códice dice
 * lo mismo que piden las salas. `null` = invitado o clase sin bloques activos: las 10 culturas de prueba.
 */
export interface MatchContent {
  /** Fichas publicadas de los bloques activos (las de esta semana). */
  entities: CodexEntity[];
  /** Fichas de bloques que estuvieron activos antes (repaso para rellenar). */
  review: CodexEntity[];
  /** Formatos permitidos (unión de los bloques activos); vacío = todos. */
  formats: PuzzleKind[];
  /** Huella para saber si cambió sin compararlo entero. */
  key: string;
}

/** Lo que manda el servidor (`server.mjs` → `studentContent`): fichas como las da la base. */
export interface RawMatchContent {
  entities: unknown[];
  review: unknown[];
  formats: unknown[];
}

const REGIONS = new Set(['COSTA', 'SIERRA']);
const ZONES = new Set(['NORTE', 'CENTRO', 'SUR']);
const isStr = (v: unknown): v is string => typeof v === 'string';

/** Valida una ficha que llega de la base y la pasa a ficha del juego (o null si no sirve). */
export function teacherEntityFrom(raw: unknown): CodexEntity | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const symbol = isStr(r.symbol) ? currentGlyph(r.symbol) : null;
  if (!Number.isInteger(r.id) || !isStr(r.name) || !r.name || !symbol) return null;
  const s = (v: unknown, max: number) => (isStr(v) ? v.slice(0, max) : '');
  const e: TeacherEntity = {
    id: r.id as number,
    blockId: Number.isInteger(r.blockId) ? (r.blockId as number) : 0,
    position: 0,
    name: s(r.name, CONTENT_LIMITS.name),
    shortName: s(r.shortName, CONTENT_LIMITS.shortName),
    symbol,
    color: isStr(r.color) && /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : '#f59e0b',
    order: Number.isInteger(r.order) ? Math.min(99, Math.max(1, r.order as number)) : 1,
    periodName: s(r.periodName, CONTENT_LIMITS.periodName),
    year: Number.isInteger(r.year) ? (r.year as number) : null,
    yearLabel: s(r.yearLabel, CONTENT_LIMITS.yearLabel),
    region: REGIONS.has(r.region as string) ? (r.region as TeacherEntity['region']) : null,
    zona: ZONES.has(r.zona as string) ? (r.zona as TeacherEntity['zona']) : null,
    era: r.era === 'AC' ? 'AC' : 'DC',
    tags: Array.isArray(r.tags) ? r.tags.filter(isStr).slice(0, CONTENT_LIMITS.tags) : [],
    relicName: s(r.relicName, CONTENT_LIMITS.relicName),
    relicIcon: s(r.relicIcon, CONTENT_LIMITS.relicIcon),
    hito: s(r.hito, CONTENT_LIMITS.hito),
    summary: s(r.summary, CONTENT_LIMITS.summary),
    codexText: s(r.codexText, CONTENT_LIMITS.codexText),
    hint: s(r.hint, CONTENT_LIMITS.hint),
    wall: s(r.wall, CONTENT_LIMITS.wall),
    status: 'aprobada'
  };
  return { ...toCodexEntity(e), codexText: e.codexText, hint: e.hint, wall: e.wall };
}

const KINDS = new Set<string>(['INTERRUPTORES', 'ANTORCHAS', 'PEDESTALES', 'ALTAR', 'NAZCA', 'BALANZAS', 'MURO', 'HACES', 'INTIHUATANA']);

/** El contenido que llega del servidor, validado. Sin fichas publicadas activas: null (culturas de prueba). */
export function matchContentFrom(raw: RawMatchContent | null | undefined): MatchContent | null {
  if (!raw || !Array.isArray(raw.entities)) return null;
  const active = raw.entities.map(teacherEntityFrom).filter((e): e is CodexEntity => e !== null);
  if (active.length === 0) return null;
  const ids = new Set(active.map((e) => e.id));
  const old = (Array.isArray(raw.review) ? raw.review : [])
    .map(teacherEntityFrom)
    .filter((e): e is CodexEntity => e !== null && !ids.has(e.id));
  // v0.28.0: la misma entidad en dos temas (o en el repaso) lleva el mismo glifo
  const shared = shareGlyphs([...active, ...old]).map((e) => ({ ...e, colorHex: parseInt(e.color.slice(1), 16) || 0xf59e0b }));
  const entities = shared.slice(0, active.length);
  const review = shared.slice(active.length);
  const formats = (Array.isArray(raw.formats) ? raw.formats : []).filter((f): f is PuzzleKind => isStr(f) && KINDS.has(f));
  const base = { entities, review, formats: [...new Set(formats)] };
  return { ...base, key: JSON.stringify(base) };
}

// ───────────────────────────── Hojas del Códice ─────────────────────────────
/** El texto del profesor va a una hoja HTML: siempre escapado. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Id de la hoja de una ficha del profesor en el Códice (la telemetría la usa para la matriz). */
export const fichaPageId = (entityId: string): string => `ficha_${entityId}`;

/** La hoja de una ficha del profesor: lo que escribió para que el alumno lea. */
export function fichaPageHtml(e: CodexEntity): string {
  const esc = escapeHtml;
  const meta = [e.periodName, e.yearLabel].filter(Boolean).map(esc).join(' · ');
  const paras = (e.codexText ?? '')
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p class="codex-p">${esc(p)}</p>`)
    .join('');
  const tags = [e.region, e.zona, e.era === 'AC' ? 'a.C.' : 'd.C.', ...e.tags].filter(Boolean).map((t) => esc(String(t))).join(' · ');
  return `
    <p class="codex-p" style="font-size:26px;text-align:center;margin:4px 0"><strong>${esc(e.symbol)}</strong></p>
    ${meta ? `<p class="codex-p" style="text-align:center"><em>${meta}</em></p>` : ''}
    ${e.summary ? `<p class="codex-p"><strong>${esc(e.summary)}</strong></p>` : ''}
    ${paras}
    ${e.relicName ? `<p class="codex-p">${esc(e.relicIcon || '🏺')} <strong>${esc(e.relicName)}</strong>${e.hito ? ` — ${esc(e.hito)}` : ''}</p>` : ''}
    ${e.hint ? `<p class="codex-p"><em>«${esc(e.hint)}»</em></p>` : ''}
    ${tags ? `<p class="codex-p" style="font-size:12px;opacity:.75">${tags}</p>` : ''}`;
}

/** v0.25.3: el contenido tal como llega en la foto del servidor (ya validado allá): se revisa la forma. */
export function matchContentFromWire(w: unknown): MatchContent | null {
  if (typeof w !== 'object' || w === null) return null;
  const o = w as Partial<MatchContent>;
  const okEntity = (e: unknown): e is CodexEntity =>
    typeof e === 'object' && e !== null && isStr((e as CodexEntity).id) && isStr((e as CodexEntity).name) && isStr((e as CodexEntity).symbol);
  if (!Array.isArray(o.entities) || !o.entities.every(okEntity) || o.entities.length === 0) return null;
  const review = Array.isArray(o.review) ? o.review.filter(okEntity) : [];
  const formats = Array.isArray(o.formats) ? o.formats.filter((f): f is PuzzleKind => isStr(f) && KINDS.has(f)) : [];
  return { entities: o.entities, review, formats, key: isStr(o.key) ? o.key : JSON.stringify([o.entities, review, formats]) };
}
