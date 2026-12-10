import { PUZZLE_FORMATS, type PuzzleKind } from '../rules/puzzleRules';
import { chronologyPageHtml, regionsPageHtml, relicsPageHtml } from './codexKeyPages';

/**
 * EL LIBRO DEL CÓDICE (v0.6) — estilo Patchouli: el libro empieza VACÍO y cada hoja se encuentra
 * en cofres. Las secciones culturales alimentan la afinidad de las habilidades; la Guía del
 * Guardián contiene las HOJAS CLAVE que piden los acertijos y los jefes.
 */

export type CodexSectionId = 'guia' | 'chavin' | 'paracas' | 'mochica' | 'inca' | 'final';

export type CodexArtRef =
  | 'cover'
  | 'cultures'
  | 'puzzles'
  | 'seals'
  | 'guardian'
  | 'relic:chavin'
  | 'relic:paracas'
  | 'relic:mochica'
  | 'relic:inca';

export interface CodexSection {
  id: CodexSectionId;
  title: string;
  icon: string;
  color: string;
  description: string;
}

export interface CodexPage {
  id: string;
  section: CodexSectionId;
  title: string;
  /** Hoja clave: la pide un acertijo o un jefe. */
  isKey?: boolean;
  art?: CodexArtRef;
  /** HTML simple (párrafos, tablas) que se pinta en la página del libro. */
  html: string;
}

export const CODEX_SECTIONS: CodexSection[] = [
  {
    id: 'guia',
    title: 'Guía del Guardián',
    icon: '🗝️',
    color: '#b45309',
    description: 'Hojas clave para resolver acertijos y vencer a los jefes.'
  },
  {
    id: 'chavin',
    title: 'Cultura Chavín',
    icon: '◆',
    color: '#b45309',
    description: 'Afinidad: Embiste Lineal [Q].'
  },
  {
    id: 'paracas',
    title: 'Cultura Paracas',
    icon: '▲',
    color: '#0f766e',
    description: 'Afinidad: Sierra Remota [R].'
  },
  {
    id: 'mochica',
    title: 'Cultura Mochica',
    icon: '●',
    color: '#be123c',
    description: 'Afinidad: Tajo de Onda Cargada [F].'
  },
  {
    id: 'inca',
    title: 'Imperio Inca',
    icon: '✦',
    color: '#6b21a8',
    description: 'Afinidad: Juicio de Sobrecarga [X].'
  },
  {
    id: 'final',
    title: 'Crónica Final',
    icon: '🐍',
    color: '#7c2d12',
    description: 'La Hoja Única del Amaru (Piso IV).'
  }
];

/** v0.22.0: la hoja clave de cada formato la dice el registro (`rules/puzzles/registry.ts`). */
export const KEY_PAGE_FOR_PUZZLE: Record<PuzzleKind, string> = Object.fromEntries(
  Object.values(PUZZLE_FORMATS).map((f) => [f.kind, f.keyPageId])
) as Record<PuzzleKind, string>;
export const KEY_PAGE_SEALS = 'hoja_sellos';
export const KEY_PAGE_FINAL = 'hoja_unica';

export const CODEX_PAGES: CodexPage[] = [
  // ======================= GUÍA DEL GUARDIÁN (HOJAS CLAVE) =======================
  {
    id: 'hoja_cronologia',
    section: 'guia',
    title: 'Línea del Tiempo',
    isKey: true,
    art: 'cultures',
    html: chronologyPageHtml()
  },
  {
    id: 'hoja_regiones',
    section: 'guia',
    title: 'Mapa de Regiones y Eras',
    isKey: true,
    html: regionsPageHtml()
  },
  {
    id: 'hoja_reliquias',
    section: 'guia',
    title: 'Reliquias y sus Culturas',
    isKey: true,
    art: 'puzzles',
    html: relicsPageHtml()
  },
  {
    id: 'hoja_sellos',
    section: 'guia',
    title: 'Sellos Arcanos y Guardianes',
    isKey: true,
    art: 'seals',
    html: `
      <p class="codex-p">Al bajar la vida de un Jefe al <strong>75%, 50% y 25%</strong> se protege con un escudo hasta superar su prueba:</p>
      <p class="codex-p"><strong>Prueba de los 4 Orbes:</strong> ante el <em>Escudo del Eclipse</em> golpea <strong>☽ Eclipse</strong>; ante el <em>Escudo Solar</em>, <strong>✧ Aurora</strong>.</p>
      <p class="codex-p"><strong>Cataclismo (3 rondas):</strong> ante el <em>Fuego Telúrico</em> párate en <strong>⬢ Obsidiana</strong>; ante el <em>Vacío Astral</em>, en <strong>✧ Aurora</strong>. En la 3.ª ronda destruye el <strong>Orbe de Ruptura</strong> con tu espada.</p>
      <p class="codex-p">❖ <strong>Ceniza</strong> es un sello trampa: nunca es seguro y cura al Jefe.</p>
    `
  },

  // ======================= CULTURA CHAVÍN =======================
  {
    id: 'chavin_templo',
    section: 'chavin',
    title: 'Chavín de Huántar',
    art: 'relic:chavin',
    html: `<p class="codex-p">Gran centro ceremonial levantado en la sierra de Áncash, donde se juntan los ríos Mosna y Huachecsa. Peregrinos de lugares lejanos llegaban a consultar a sus dioses. Hoy es Patrimonio de la Humanidad (UNESCO, 1985).</p>`
  },
  {
    id: 'chavin_lanzon',
    section: 'chavin',
    title: 'El Lanzón Monolítico',
    html: `<p class="codex-p">Escultura de granito de unos 4,5 metros, escondida en el centro de oscuras galerías subterráneas del templo. Representa a una divinidad con colmillos de felino y cabellos de serpiente. Solo los sacerdotes podían verla.</p>`
  },
  {
    id: 'chavin_cabezas',
    section: 'chavin',
    title: 'Las Cabezas Clavas',
    html: `<p class="codex-p">Cabezas de piedra empotradas en los muros exteriores del templo. Muestran rostros que se transforman de humano a felino o ave, quizá sacerdotes en trance. Hoy solo una permanece en su lugar original.</p>`
  },
  {
    id: 'chavin_tello',
    section: 'chavin',
    title: 'Tello y la “cultura matriz”',
    html: `<p class="codex-p">El arqueólogo peruano Julio C. Tello estudió Chavín desde 1919 y la llamó la “cultura matriz” de la civilización andina, porque su arte y su religión influyeron en muchos pueblos posteriores.</p>`
  },

  // ======================= CULTURA PARACAS =======================
  {
    id: 'paracas_peninsula',
    section: 'paracas',
    title: 'La Península de Paracas',
    art: 'relic:paracas',
    html: `<p class="codex-p">Desierto de la costa sur, en Ica, frente al mar. Allí floreció la cultura Paracas (aprox. 700 a.C. – 200 d.C.), que aprovechó la pesca y los valles cercanos para cultivar.</p>`
  },
  {
    id: 'paracas_necropolis',
    section: 'paracas',
    title: 'Cavernas y Necrópolis',
    html: `<p class="codex-p">Julio C. Tello descubrió sus cementerios en 1925. Distinguió dos fases: <em>Cavernas</em>, con tumbas en forma de copa invertida, y <em>Necrópolis</em> (Wari Kayan), con cientos de fardos funerarios.</p>`
  },
  {
    id: 'paracas_mantos',
    section: 'paracas',
    title: 'Los Mantos Bordados',
    html: `<p class="codex-p">Los fardos funerarios se envolvían en mantos de algodón y lana de camélidos, bordados con figuras de colores intensos. Son considerados de los mejores textiles del mundo antiguo.</p>`
  },
  {
    id: 'paracas_trepanaciones',
    section: 'paracas',
    title: 'Trepanaciones Craneanas',
    html: `<p class="codex-p">Los Paracas practicaron cirugías en el cráneo con instrumentos de obsidiana. Muchos cráneos muestran hueso cicatrizado: ¡los pacientes sobrevivieron a la operación!</p>`
  },

  // ======================= CULTURA MOCHICA =======================
  {
    id: 'mochica_valles',
    section: 'mochica',
    title: 'Valles de la Costa Norte',
    art: 'relic:mochica',
    html: `<p class="codex-p">Los Mochicas (aprox. 100 – 800 d.C.) habitaron los valles de La Libertad y Lambayeque. Construyeron canales de irrigación para cultivar en pleno desierto.</p>`
  },
  {
    id: 'mochica_huacos',
    section: 'mochica',
    title: 'Los Huacos Retrato',
    html: `<p class="codex-p">Fueron grandes ceramistas: sus huacos retrato muestran rostros de personas reales con gestos y rasgos únicos. Otras vasijas narran la vida diaria, la guerra y los rituales.</p>`
  },
  {
    id: 'mochica_huacas',
    section: 'mochica',
    title: 'Huacas del Sol y de la Luna',
    html: `<p class="codex-p">Cerca de Trujillo levantaron enormes templos de adobe. La Huaca de la Luna conserva murales de colores con el rostro del dios Ai Apaec.</p>`
  },
  {
    id: 'mochica_sipan',
    section: 'mochica',
    title: 'El Señor de Sipán',
    html: `<p class="codex-p">En 1987 el arqueólogo Walter Alva halló en Lambayeque la tumba intacta de un gobernante mochica, enterrado con joyas de oro, plata y cobre. Es uno de los grandes hallazgos de América.</p>`
  },

  // ======================= IMPERIO INCA =======================
  {
    id: 'inca_cusco',
    section: 'inca',
    title: 'Cusco y Pachacútec',
    art: 'relic:inca',
    html: `<p class="codex-p">Desde el Cusco, en la sierra sur, el inca Pachacútec inició en 1438 d.C. la gran expansión del imperio tras vencer a los chancas.</p>`
  },
  {
    id: 'inca_tahuantinsuyo',
    section: 'inca',
    title: 'El Tahuantinsuyo',
    html: `<p class="codex-p">“Las cuatro regiones unidas”: Chinchaysuyo, Collasuyo, Antisuyo y Contisuyo, con el Cusco en el centro. Llegó a abarcar territorios de seis países actuales.</p>`
  },
  {
    id: 'inca_caminos',
    section: 'inca',
    title: 'Qhapaq Ñan y Quipus',
    html: `<p class="codex-p">Una red de caminos de miles de kilómetros (Qhapaq Ñan) unía el imperio; los <em>chasquis</em> corrían por ellos llevando mensajes. Las cantidades se registraban en <em>quipus</em>: cuerdas con nudos.</p>`
  },
  {
    id: 'inca_inti',
    section: 'inca',
    title: 'Inti Raymi y Machu Picchu',
    html: `<p class="codex-p">El Inti Raymi era la gran fiesta del Sol en el solsticio de invierno (junio). Machu Picchu, construida en tiempos de Pachacútec, combina templos y andenes sobre la montaña.</p>`
  },

  // ======================= CRÓNICA FINAL =======================
  {
    id: 'hoja_unica',
    section: 'final',
    title: 'La Hoja Única: el Amaru',
    isKey: true,
    art: 'guardian',
    html: `
      <p class="codex-p">El <strong>Amaru</strong>, serpiente de las eras, rompe 5 sellos al 83%, 66%, 50%, 33% y 16% de su vida:</p>
      <p class="codex-p"><strong>1. Tótems:</strong> enciende con tu espada solo los tótems que cumplan la condición (Sierra, Costa, a.C., d.C.) y golpea el sello central.<br/>
      <strong>2. Cuadrantes:</strong> pisa los 4 cuadrantes en el orden cronológico pedido.<br/>
      <strong>3. Orbes y pilares:</strong> lleva cada reliquia al pilar de su cultura. ¡Una reliquia en el pilar equivocado lo cura!<br/>
      <strong>4. Polaridad:</strong> absorbe solo los orbes verdaderos y esquiva los falsos.<br/>
      <strong>5. La piedra:</strong> sobrevive y lánzale la piedra tallada por <em>la cultura que esculpió el Lanzón</em>.</p>
    `
  }
];

export const PAGE_BY_ID: Record<string, CodexPage> = Object.fromEntries(CODEX_PAGES.map((p) => [p.id, p]));

export const CULTURE_SECTION_IDS: CodexSectionId[] = ['chavin', 'paracas', 'mochica', 'inca'];

export function pagesOfSection(section: CodexSectionId): CodexPage[] {
  return CODEX_PAGES.filter((p) => p.section === section);
}
