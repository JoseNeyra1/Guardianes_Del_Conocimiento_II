export type RomanSlot = 'I' | 'II' | 'III' | 'IV';
export const ROMAN_SLOTS: RomanSlot[] = ['I', 'II', 'III', 'IV'];

export interface GlyphConcept {
  id: string;
  symbol: string;
  name: string;
  color: string;
  colorHex: number;
  year: number; // negativo = a.C., positivo = d.C.
  yearLabel: string;
  region: 'COSTA' | 'SIERRA';
  relicName: string;
  relicIcon: string;
  summary: string;
}

export interface BossSealConcept {
  id: string;
  symbol: string;
  name: string;
  color: string;
  colorHex: number;
  roleDescription: string;
}

export interface CodexChapter {
  id: string;
  title: string;
  subtitle: string;
  chronicleParagraphs: string[];
  tableHeaders: string[];
  tableRows: string[][];
}

export const CULTURE_GLYPHS: GlyphConcept[] = [
  {
    id: 'chavin',
    symbol: '◆',
    name: 'Cultura Chavín',
    color: '#f59e0b',
    colorHex: 0xf59e0b,
    year: -1200,
    yearLabel: '1200 a.C.',
    region: 'SIERRA',
    relicName: 'Lanzón de Piedra',
    relicIcon: '🗿',
    summary: 'Templo de Chavín de Huántar en la Sierra de Áncash (1200 a.C.). Su escultura sagrada es el Lanzón de Piedra.'
  },
  {
    id: 'paracas',
    symbol: '▲',
    name: 'Cultura Paracas',
    color: '#2dd4bf',
    colorHex: 0x2dd4bf,
    year: -700,
    yearLabel: '700 a.C.',
    region: 'COSTA',
    relicName: 'Manto Ritual',
    relicIcon: '🧶',
    summary: 'Península desértica en la Costa Sur (700 a.C.). Célebres por su textilería funeraria: el Manto Ritual.'
  },
  {
    id: 'mochica',
    symbol: '●',
    name: 'Cultura Mochica',
    color: '#fb7185',
    colorHex: 0xfb7185,
    year: 150,
    yearLabel: '150 d.C.',
    region: 'COSTA',
    relicName: 'Huaco Retrato',
    relicIcon: '🏺',
    summary: 'Valles de la Costa Norte (150 d.C.). Maestros ceramistas creadores del expresivo Huaco Retrato.'
  },
  {
    id: 'inca',
    symbol: '✦',
    name: 'Imperio Inca',
    color: '#c084fc',
    colorHex: 0xc084fc,
    year: 1438,
    yearLabel: '1438 d.C.',
    region: 'SIERRA',
    relicName: 'Cetro de Inti',
    relicIcon: '☀️',
    summary: 'Expansión imperial desde el Cusco en la Sierra Sur (1438 d.C.). Veneraban al Sol con el Cetro de Inti.'
  }
];

export const BOSS_SEALS: BossSealConcept[] = [
  {
    id: 'seal_eclipse',
    symbol: '☽',
    name: 'Sello del Eclipse',
    color: '#60a5fa',
    colorHex: 0x60a5fa,
    roleDescription: 'Único sello capaz de quebrar los Orbes de Escudo Lunar cuando el Guardián invoca el eclipse.'
  },
  {
    id: 'seal_obsidiana',
    symbol: '⬢',
    name: 'Sello de Obsidiana',
    color: '#34d399',
    colorHex: 0x34d399,
    roleDescription: 'Absorbe el magma primordial: marca la zona segura ante el Fuego Telúrico.'
  },
  {
    id: 'seal_aurora',
    symbol: '✧',
    name: 'Sello de la Aurora',
    color: '#facc15',
    colorHex: 0xfacc15,
    roleDescription: 'Repele la tormenta oscura: marca la zona segura ante el Vacío Astral y rompe el escudo solar.'
  },
  {
    id: 'seal_ceniza',
    symbol: '❖',
    name: 'Sello de Ceniza',
    color: '#f87171',
    colorHex: 0xf87171,
    roleDescription: 'Sello corrupto engañoso: nunca es seguro y alimenta la sangre del Guardián.'
  }
];

export const CODEX_CHAPTERS: CodexChapter[] = [
  {
    id: 'cap_culturas',
    title: 'I. Las Cuatro Eras',
    subtitle: 'Guía base para Salas de Acertijos (Secuencia, Antorchas y Pedestales)',
    chronicleParagraphs: [
      'En las cámaras antiguas encontrarás cuatro espacios numerados (I, II, III y IV) alrededor de un cofre sellado y una Nota en el muro norte.',
      'La Nota indica qué condición aplicar, mientras que esta tabla revela el significado exacto de cada glifo: su antigüedad cronológica, su región geográfica y su reliquia sagrada.'
    ],
    tableHeaders: ['Glifo', 'Cultura', 'Época', 'Región', 'Reliquia Asociada'],
    tableRows: [
      ['◆', 'Chavín', '1200 a.C. (1.ª más antigua)', 'SIERRA', '🗿 Lanzón de Piedra'],
      ['▲', 'Paracas', '700 a.C. (2.ª)', 'COSTA', '🧶 Manto Ritual'],
      ['●', 'Mochica', '150 d.C. (3.ª)', 'COSTA', '🏺 Huaco Retrato'],
      ['✦', 'Imperio Inca', '1438 d.C. (4.ª más reciente)', 'SIERRA', '☀️ Cetro de Inti']
    ]
  },
  {
    id: 'cap_jefe',
    title: 'II. Los Guardianes de Piso',
    subtitle: 'Guía para los 3 Bloqueos de cada jefe (75%, 50% y 25% de vida)',
    chronicleParagraphs: [
      'Al bajar a un jefe al 75%, 50% y 25% de su vida, se escuda y te pone una prueba mientras sigue atacando. Si la superas, el escudo estalla y recibe daño x2,25 durante 3 s; si fallas, te castiga y se cura. Las pruebas usan las culturas de tu Códice.',
      '• Prueba de los 4 Orbes: Golpea con tu espada ÚNICAMENTE el orbe cuyo sello coincida con el conjuro anunciado. Si aciertas, romperás su escudo y quedará Vulnerable (daño x2.25); si golpeas otro, el Guardián absorberá la energía y se curará.',
      '• Prueba del Cataclismo (3 fases): Dos veces cubrirá toda la sala salvo una de las 4 zonas en el suelo (Obsidiana ante el Fuego Telúrico; Aurora ante el Vacío Astral). ¡A la 3.ª vez atacará TODO el suelo, pero arrojará un Orbe de Ruptura: golpéalo con tu espada para aturdirlo!'
    ],
    tableHeaders: ['Sello', 'Nombre', 'Efecto frente al Guardián'],
    tableRows: [
      ['☽', 'Sello del Eclipse', 'Rompe el bloqueo cuando el Jefe conjura el "Escudo del Eclipse".'],
      ['⬢', 'Sello de Obsidiana', 'Zona segura en el suelo cuando desciende el "Fuego Telúrico".'],
      ['✧', 'Sello de la Aurora', 'Zona segura ante el "Vacío Astral" y rompe el "Escudo Solar".'],
      ['❖', 'Sello de Ceniza', 'Trampa: cura al Jefe en orbes y recibe daño letal en el suelo.']
    ]
  }
];
