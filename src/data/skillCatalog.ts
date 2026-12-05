/**
 * Las 4 habilidades de `mejoras/habilidades.md`, regidas por maná (100 máx.).
 * Tecla FIJA por habilidad. Cada una se vincula a una sección cultural del Códice (afinidad):
 * sus hojas dan +3% de daño cada una, Tier II al 50% de la sección y Tier III al 100%.
 */

export type SkillId = 'embiste' | 'sierra' | 'tajo' | 'juicio';
export type CultureSectionId = 'chavin' | 'paracas' | 'mochica' | 'inca';

export interface SkillBaseStats {
  damage: number;
  /** Alcance en px (distancia del avance, del lanzamiento o de la onda; radio en la definitiva). */
  range: number;
  /** Duración en ms (giro de la sierra, carga máxima, ráfaga de la definitiva). */
  durationMs: number;
  manaCost: number;
}

export interface SkillDef {
  id: SkillId;
  key: 'Q' | 'R' | 'F' | 'X';
  name: string;
  icon: string;
  role: string;
  description: string;
  affinity: CultureSectionId;
  cooldownMs: number;
  /** true = la elige el jugador en los niveles 3/5/8; false = se otorga sola (definitiva, nivel 10). */
  choosable: boolean;
  /** La definitiva exige la barra de maná LLENA y la vacía entera. */
  requiresFullMana: boolean;
  base: SkillBaseStats;
  tier3Text: string;
}

export const SKILL_CATALOG: SkillDef[] = [
  {
    id: 'embiste',
    key: 'Q',
    name: 'Embiste Lineal',
    icon: '💨',
    role: 'Acercamiento y derribo',
    description:
      'Te impulsas en línea recta y terminas con una estocada que empuja a los enemigos. Si fallas, quedas expuesto al final del recorrido.',
    affinity: 'chavin',
    cooldownMs: 1400,
    choosable: true,
    requiresFullMana: false,
    base: { damage: 34, range: 230, durationMs: 0, manaCost: 20 },
    tier3Text: 'Si el embiste mata a un enemigo, se reinicia gratis una vez.'
  },
  {
    id: 'sierra',
    key: 'R',
    name: 'Sierra Remota',
    icon: '🌀',
    role: 'Control y daño continuo',
    description:
      'Lanzas tu arma: al chocar o llegar a su límite gira en el aire golpeando y ralentizando, luego vuelve. Sin arma no puedes atacar cuerpo a cuerpo.',
    affinity: 'paracas',
    cooldownMs: 2200,
    choosable: true,
    requiresFullMana: false,
    base: { damage: 9, range: 260, durationMs: 2200, manaCost: 25 },
    tier3Text: 'Al volver, atrae a los enemigos y los golpea en el camino.'
  },
  {
    id: 'tajo',
    key: 'F',
    name: 'Tajo de Onda Cargada',
    icon: '🌊',
    role: 'Daño pesado a distancia',
    description:
      'Mantén [F] para cargar quieto y suelta para lanzar una onda de energía a ras del suelo que atraviesa a todos los enemigos de su camino y se desvanece al final del recorrido. Más carga = más daño y más maná.',
    affinity: 'mochica',
    cooldownMs: 1800,
    choosable: true,
    requiresFullMana: false,
    base: { damage: 42, range: 620, durationMs: 1000, manaCost: 30 },
    tier3Text: 'La onda destruye los proyectiles enemigos que encuentra en su recorrido.'
  },
  {
    id: 'juicio',
    key: 'X',
    name: 'Juicio de Sobrecarga',
    icon: '⚡',
    role: 'Definitiva: área masiva y ejecución',
    description:
      'Clavas el arma y atraes a los enemigos; una ráfaga de cortes los castiga y una detonación final remata según la vida que les falta. Eres inmune mientras dura. Si la Sierra está en el campo, detona allí.',
    affinity: 'inca',
    cooldownMs: 1000,
    choosable: false,
    requiresFullMana: true,
    base: { damage: 14, range: 170, durationMs: 1400, manaCost: 100 },
    tier3Text: 'Si mata a alguien, devuelve 30 de maná.'
  }
];

export const SKILL_BY_ID: Record<SkillId, SkillDef> = Object.fromEntries(
  SKILL_CATALOG.map((s) => [s.id, s])
) as Record<SkillId, SkillDef>;

export const CHOOSABLE_SKILLS: SkillId[] = SKILL_CATALOG.filter((s) => s.choosable).map((s) => s.id);

/** Tajo: multiplicadores de daño y maná a carga completa (escalan linealmente desde 1). */
export const TAJO_FULL_CHARGE_DAMAGE_MULT = 1.8;
export const TAJO_FULL_CHARGE_MANA_MULT = 1.5;
export const TAJO_MIN_CHARGE_MS = 250;

/** Juicio: bonus de ejecución sobre la vida faltante del objetivo en la detonación final. */
export const JUICIO_EXECUTE_MISSING_HP_RATIO = 0.35;
export const JUICIO_TIER3_MANA_REFUND = 30;
