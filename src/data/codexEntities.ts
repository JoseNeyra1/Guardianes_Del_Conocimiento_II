import { glyphChar } from './glyphs';

/**
 * v0.22.0: ENTIDADES DEL CÓDICE (`mejoras/sistema_de_cuartos_de_acertijo_y_c_dice_modular.md`, Parte III).
 *
 * Cada ficha del Códice es una «entidad genérica»: glifo, nombre, orden, etiquetas y vínculos. Los
 * formatos de las salas de acertijo (`rules/puzzles/`) solo leen estos campos, así que mañana pueden
 * venir del profesor en vez de esta lista. Las 10 culturas de aquí son datos de PRUEBA, revisables.
 *
 * - `orden`: periodo de la cronología andina (1 = más antiguo). Las culturas del mismo periodo
 *   comparten orden y nunca se piden ordenar entre sí.
 * - Dimensiones de filtro (`region`, `zona`, `era`): si una cultura no tiene valor claro en una
 *   dimensión (p. ej. Caral no es claramente «norte» ni «centro»), queda fuera de esos acertijos.
 */

export type CodexRegion = 'COSTA' | 'SIERRA';
export type CodexZone = 'NORTE' | 'CENTRO' | 'SUR';
export type CodexEra = 'AC' | 'DC';

export interface CodexEntity {
  id: string;
  /** Glifo que se ve en la sala (un carácter de la librería, `glyphs.ts`). */
  symbol: string;
  name: string;
  /** Nombre corto para notas y tablas. */
  shortName: string;
  color: string;
  colorHex: number;
  /** Periodo (1 = más antiguo). Mismo orden = mismo periodo. */
  order: number;
  periodName: string;
  /** Año aproximado de inicio (negativo = a.C.); solo para mostrar. */
  year: number;
  yearLabel: string;
  region?: CodexRegion;
  zona?: CodexZone;
  era: CodexEra;
  /** Etiquetas libres (las que escribirá el profesor). */
  tags: string[];
  /** Vínculo 1:1 (reliquia u obra). */
  relicName: string;
  relicIcon: string;
  hito: string;
  summary: string;
  /** v0.25.3: fichas del profesor: su texto del Códice, la pista poética y la frase del Muro. */
  codexText?: string;
  hint?: string;
  wall?: string;
}

export const CODEX_ENTITIES: CodexEntity[] = [
  {
    id: 'caral',
    symbol: glyphChar('piramide'),
    name: 'Civilización Caral',
    shortName: 'Caral',
    color: '#a3e635',
    colorHex: 0xa3e635,
    order: 1,
    periodName: 'Arcaico',
    year: -3000,
    yearLabel: '3000 a.C.',
    region: 'COSTA',
    era: 'AC',
    tags: ['COSTA', 'PREINCA', 'ARCAICO'],
    relicName: 'Flautas de hueso',
    relicIcon: '🎵',
    hito: 'La ciudad más antigua de América',
    summary: 'Ciudad sagrada del valle de Supe (3000 a.C.). Es la civilización más antigua de América; sus músicos tocaban flautas de hueso.'
  },
  {
    id: 'chavin',
    symbol: glyphChar('felino'),
    name: 'Cultura Chavín',
    shortName: 'Chavín',
    color: '#f59e0b',
    colorHex: 0xf59e0b,
    order: 2,
    periodName: 'Horizonte Temprano',
    year: -1200,
    yearLabel: '1200 a.C.',
    region: 'SIERRA',
    era: 'AC',
    tags: ['SIERRA', 'PREINCA', 'HORIZONTE_TEMPRANO'],
    relicName: 'Lanzón de Piedra',
    relicIcon: '🗿',
    hito: 'Templo de Chavín de Huántar',
    summary: 'Templo de Chavín de Huántar en la sierra de Áncash (1200 a.C.). Su escultura sagrada es el Lanzón de Piedra.'
  },
  {
    id: 'paracas',
    symbol: glyphChar('candelabro'),
    name: 'Cultura Paracas',
    shortName: 'Paracas',
    color: '#2dd4bf',
    colorHex: 0x2dd4bf,
    order: 3,
    periodName: 'Horizonte Temprano (final)',
    year: -700,
    yearLabel: '700 a.C.',
    region: 'COSTA',
    zona: 'SUR',
    era: 'AC',
    tags: ['COSTA', 'SUR', 'PREINCA', 'TEXTILERIA'],
    relicName: 'Manto Ritual',
    relicIcon: '🧶',
    hito: 'Fardos funerarios y trepanaciones craneanas',
    summary: 'Península desértica en la costa sur (700 a.C.). Célebres por su textilería funeraria: el Manto Ritual.'
  },
  {
    id: 'nazca',
    symbol: glyphChar('colibri'),
    name: 'Cultura Nazca',
    shortName: 'Nazca',
    color: '#fb923c',
    colorHex: 0xfb923c,
    order: 4,
    periodName: 'Intermedio Temprano',
    year: 100,
    yearLabel: '100 d.C.',
    region: 'COSTA',
    zona: 'SUR',
    era: 'DC',
    tags: ['COSTA', 'SUR', 'PREINCA', 'CERAMICA'],
    relicName: 'Cerámica polícroma',
    relicIcon: '🎨',
    hito: 'Las Líneas de Nazca',
    summary: 'Desierto de la costa sur (100 d.C.). Trazaron las Líneas de Nazca y pintaron cerámica de muchos colores.'
  },
  {
    id: 'mochica',
    symbol: glyphChar('cangrejo'),
    name: 'Cultura Mochica',
    shortName: 'Mochica',
    color: '#fb7185',
    colorHex: 0xfb7185,
    order: 4,
    periodName: 'Intermedio Temprano',
    year: 100,
    yearLabel: '100 d.C.',
    region: 'COSTA',
    zona: 'NORTE',
    era: 'DC',
    tags: ['COSTA', 'NORTE', 'PREINCA', 'CERAMICA'],
    relicName: 'Huaco Retrato',
    relicIcon: '🏺',
    hito: 'El Señor de Sipán',
    summary: 'Valles de la costa norte (100 d.C.). Maestros ceramistas creadores del expresivo Huaco Retrato.'
  },
  {
    id: 'lima',
    symbol: glyphChar('serpiente'),
    name: 'Cultura Lima',
    shortName: 'Lima',
    color: '#94a3b8',
    colorHex: 0x94a3b8,
    order: 4,
    periodName: 'Intermedio Temprano',
    year: 200,
    yearLabel: '200 d.C.',
    region: 'COSTA',
    zona: 'CENTRO',
    era: 'DC',
    tags: ['COSTA', 'CENTRO', 'PREINCA', 'ADOBITOS'],
    relicName: 'Huaca Pucllana',
    relicIcon: '🧱',
    hito: 'Pirámides de adobitos',
    summary: 'Valles de la costa central (200 d.C.). Levantaron pirámides con pequeños adobes, como la Huaca Pucllana.'
  },
  {
    id: 'tiahuanaco',
    symbol: glyphChar('chakana'),
    name: 'Cultura Tiahuanaco',
    shortName: 'Tiahuanaco',
    color: '#38bdf8',
    colorHex: 0x38bdf8,
    order: 5,
    periodName: 'Horizonte Medio',
    year: 500,
    yearLabel: '500 d.C.',
    zona: 'SUR',
    era: 'DC',
    tags: ['ALTIPLANO', 'SUR', 'PREINCA', 'HORIZONTE_MEDIO'],
    relicName: 'Puerta del Sol',
    relicIcon: '🚪',
    hito: 'Ciudad junto al lago Titicaca',
    summary: 'Altiplano del lago Titicaca (500 d.C.). Tallaron en una sola piedra la Puerta del Sol.'
  },
  {
    id: 'wari',
    symbol: glyphChar('gorro'),
    name: 'Cultura Wari',
    shortName: 'Wari',
    color: '#e879f9',
    colorHex: 0xe879f9,
    order: 5,
    periodName: 'Horizonte Medio',
    year: 600,
    yearLabel: '600 d.C.',
    region: 'SIERRA',
    era: 'DC',
    tags: ['SIERRA', 'PREINCA', 'HORIZONTE_MEDIO', 'URBANISMO'],
    relicName: 'Ciudad de Pikillacta',
    relicIcon: '🏘️',
    hito: 'Primer imperio andino',
    summary: 'Desde Ayacucho (600 d.C.) formaron el primer imperio andino y planificaron ciudades como Pikillacta.'
  },
  {
    id: 'chimu',
    symbol: glyphChar('luna'),
    name: 'Cultura Chimú',
    shortName: 'Chimú',
    color: '#facc15',
    colorHex: 0xfacc15,
    order: 6,
    periodName: 'Intermedio Tardío',
    year: 900,
    yearLabel: '900 d.C.',
    region: 'COSTA',
    zona: 'NORTE',
    era: 'DC',
    tags: ['COSTA', 'NORTE', 'PREINCA', 'ORFEBRERIA'],
    relicName: 'Ciudadela de Chan Chan',
    relicIcon: '🏰',
    hito: 'La ciudad de barro más grande de América',
    summary: 'Costa norte (900 d.C.). Construyeron Chan Chan, la ciudad de barro más grande de América.'
  },
  {
    id: 'inca',
    symbol: glyphChar('muro'),
    name: 'Imperio Inca',
    shortName: 'Inca',
    color: '#c084fc',
    colorHex: 0xc084fc,
    order: 7,
    periodName: 'Horizonte Tardío',
    year: 1438,
    yearLabel: '1438 d.C.',
    region: 'SIERRA',
    zona: 'SUR',
    era: 'DC',
    tags: ['SIERRA', 'SUR', 'INCA', 'TAWANTINSUYO'],
    relicName: 'Cetro de Inti',
    relicIcon: '☀️',
    hito: 'El Tawantinsuyo',
    summary: 'Expansión imperial desde el Cusco, en la sierra sur (1438 d.C.). Veneraban al Sol con el Cetro de Inti.'
  }
];

export const ENTITY_BY_ID: Record<string, CodexEntity> = Object.fromEntries(CODEX_ENTITIES.map((e) => [e.id, e]));

/** Criterio de filtro de las salas booleanas: una dimensión de la ficha y el valor pedido. */
export interface CodexCriterion {
  id: string;
  dimension: 'region' | 'zona' | 'era';
  value: string;
  /** Texto para la nota: «Enciende SOLO las antorchas de culturas …». */
  phrase: string;
  /** Texto corto para la hoja clave. */
  label: string;
  icon: string;
}

export const CODEX_CRITERIA: CodexCriterion[] = [
  { id: 'costa', dimension: 'region', value: 'COSTA', phrase: 'de la COSTA', label: 'COSTA', icon: '🌊' },
  { id: 'sierra', dimension: 'region', value: 'SIERRA', phrase: 'de la SIERRA', label: 'SIERRA', icon: '⛰️' },
  { id: 'norte', dimension: 'zona', value: 'NORTE', phrase: 'del NORTE del Perú', label: 'NORTE', icon: '⬆️' },
  { id: 'sur', dimension: 'zona', value: 'SUR', phrase: 'del SUR del Perú', label: 'SUR', icon: '⬇️' },
  { id: 'ac', dimension: 'era', value: 'AC', phrase: 'anteriores a nuestra era (a.C.)', label: 'Era a.C.', icon: '⏳' },
  { id: 'dc', dimension: 'era', value: 'DC', phrase: 'de nuestra era (d.C.)', label: 'Era d.C.', icon: '☀️' }
];

/** Valor de la ficha en la dimensión del criterio, o `undefined` si no tiene uno claro. */
export function entityDimension(e: CodexEntity, dim: CodexCriterion['dimension']): string | undefined {
  return e[dim];
}

/** ¿La ficha cumple el criterio? `null` si no tiene valor en esa dimensión (no entra al acertijo). */
export function entityMatches(e: CodexEntity, c: CodexCriterion): boolean | null {
  const v = entityDimension(e, c.dimension);
  return v === undefined ? null : v === c.value;
}
