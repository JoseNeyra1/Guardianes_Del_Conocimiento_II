import { parseWallTemplate } from '../rules/puzzles/muro';
import type { PuzzleKind } from '../rules/puzzles/types';
import type { CodexEntity, CodexEra, CodexRegion, CodexZone } from './codexEntities';

/**
 * v0.25.2: CONTENIDO DEL PROFESOR. Bloques y fichas del Códice que el profesor carga en el panel
 * (tablas `codex_blocks`, `codex_entities` y `class_blocks`). Una ficha tiene los mismos campos que
 * las 10 culturas de prueba (`codexEntities.ts`), más su texto del Códice, la pista poética y la frase
 * del Muro del Cronista. Las listas y los topes son los de `server/content.mjs` (una prueba lo comprueba).
 */

/** Los 10 glifos de prueba más un juego base (la librería de glifos llega en la etapa 7). */
export const GLYPHS: readonly string[] = [
  '■', '◆', '▲', '✚', '●', '◈', '★', '◉', '✿', '✦',
  '☽', '⬢', '✧', '❖', '☀', '▼', '◐', '✶', '⬟', '✺', '◇', '○'
];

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
  position: number;
}

export interface TeacherBlock {
  id: number;
  name: string;
  description: string;
  /** Formatos de sala permitidos; vacío = todos. */
  formats: PuzzleKind[];
  entities: TeacherEntity[];
}

/** Lo que se edita de una ficha (sin id, bloque ni posición). */
export type EntityDraft = Omit<TeacherEntity, 'id' | 'blockId' | 'position' | 'status'>;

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
