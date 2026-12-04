import type { EquipSlot } from './balanceConfig';

/** Estadísticas que una pieza de equipo puede aportar (sumas planas sobre el pipeline). */
export interface ItemStats {
  damage?: number;
  maxHp?: number;
  defense?: number;
  moveSpeed?: number;
  /** Solo escudos: % de daño bloqueado dentro del arco (0..100). */
  blockPct?: number;
  /** Solo escudos: amplitud del arco de bloqueo en grados. */
  arcDeg?: number;
}

/** Estadísticas sobre las que actúa la regla de mejora tipo Ornn (Tier II). */
export const ORNN_ELIGIBLE_ITEM_STATS: (keyof ItemStats)[] = ['damage', 'maxHp', 'defense', 'blockPct'];

export type Tier3AttributeId = 'ONDA_FINAL' | 'MANA_AL_GOLPE' | 'GUARDIA_DE_DESCARGA';

export interface ItemDef {
  id: string;
  slot: EquipSlot;
  name: string;
  icon: string;
  description: string;
  stats: ItemStats;
  /** Pieza maestra: solo se obtiene en la forja; su rareza depende de la calidad del recurso. */
  master?: boolean;
  /** Atributo que añade el Tier III (solo piezas maestras Épicas). */
  tier3Attribute?: Tier3AttributeId;
}

export const TIER3_ATTRIBUTE_TEXT: Record<Tier3AttributeId, string> = {
  ONDA_FINAL: 'El 3.er golpe del combo lanza una onda corta que atraviesa enemigos.',
  MANA_AL_GOLPE: 'Al recibir un golpe recuperas 10 de maná.',
  GUARDIA_DE_DESCARGA: 'Un bloqueo perfecto libera una descarga que aturde a los enemigos cercanos.'
};

/**
 * Catálogo provisional v0.6: 5 diseños estándar por tipo (Común o Raro) + 1 pieza maestra por tipo.
 * Los nombres usan referencias andinas para mantener la temática educativa.
 */
export const ITEM_CATALOG: ItemDef[] = [
  // ---------------- ESPADAS ----------------
  {
    id: 'sword_bronce',
    slot: 'sword',
    name: 'Espada de Bronce',
    icon: '🗡️',
    description: 'Hoja sencilla de bronce arsenical. Equilibrada y fiable.',
    stats: { damage: 4 }
  },
  {
    id: 'sword_tumi',
    slot: 'sword',
    name: 'Tumi Ceremonial',
    icon: '🔪',
    description: 'Cuchillo ritual de hoja semicircular. Corta y protege al portador.',
    stats: { damage: 6, maxHp: 10 }
  },
  {
    id: 'sword_macana',
    slot: 'sword',
    name: 'Macana de Chonta',
    icon: '🏏',
    description: 'Maza de madera dura con cabeza estrellada. Golpea fuerte pero pesa.',
    stats: { damage: 10, moveSpeed: -15 }
  },
  {
    id: 'sword_obsidiana',
    slot: 'sword',
    name: 'Filo de Obsidiana',
    icon: '🗡️',
    description: 'Vidrio volcánico tallado: el filo más agudo del sector.',
    stats: { damage: 8 }
  },
  {
    id: 'sword_plata',
    slot: 'sword',
    name: 'Espada de Plata Chimú',
    icon: '⚔️',
    description: 'Orfebrería costeña. Su guarda desvía golpes leves.',
    stats: { damage: 6, defense: 1 }
  },
  {
    id: 'sword_maestra',
    slot: 'sword',
    name: 'Espada Maestra del Inti',
    icon: '☀️',
    description: 'Forjada con el recurso de los cofres de acertijo. Brilla como el sol.',
    stats: { damage: 12 },
    master: true,
    tier3Attribute: 'ONDA_FINAL'
  },

  // ---------------- ARMADURAS ----------------
  {
    id: 'armor_algodon',
    slot: 'armor',
    name: 'Túnica de Algodón Acolchado',
    icon: '👘',
    description: 'Algodón prensado en capas, ligero y fresco.',
    stats: { maxHp: 15 }
  },
  {
    id: 'armor_cobre',
    slot: 'armor',
    name: 'Cota de Placas de Cobre',
    icon: '🦺',
    description: 'Placas de cobre cosidas. Resiste bien los golpes.',
    stats: { maxHp: 10, defense: 2 }
  },
  {
    id: 'armor_cuero',
    slot: 'armor',
    name: 'Peto de Cuero de Llama',
    icon: '🧥',
    description: 'Cuero curtido, muy resistente pero algo rígido.',
    stats: { maxHp: 25, moveSpeed: -10 }
  },
  {
    id: 'armor_plumas',
    slot: 'armor',
    name: 'Manto de Plumas',
    icon: '🪶',
    description: 'Arte plumario amazónico: aligera el paso.',
    stats: { maxHp: 8, moveSpeed: 15 }
  },
  {
    id: 'armor_escamas',
    slot: 'armor',
    name: 'Coraza de Escamas',
    icon: '🛡️',
    description: 'Escamas de concha superpuestas.',
    stats: { maxHp: 12, defense: 3, moveSpeed: -8 }
  },
  {
    id: 'armor_maestra',
    slot: 'armor',
    name: 'Armadura Maestra del Kuntur',
    icon: '🦅',
    description: 'Forjada con el recurso de los acertijos. Ligera como el cóndor.',
    stats: { maxHp: 30, defense: 3 },
    master: true,
    tier3Attribute: 'MANA_AL_GOLPE'
  },

  // ---------------- ESCUDOS ----------------
  {
    id: 'shield_cana',
    slot: 'shield',
    name: 'Rodela de Caña',
    icon: '🛡️',
    description: 'Escudo redondo de caña trenzada. Bloquea poco, pero pesa menos.',
    stats: { blockPct: 55, arcDeg: 95 }
  },
  {
    id: 'shield_cuero',
    slot: 'shield',
    name: 'Escudo de Cuero',
    icon: '🛡️',
    description: 'Cuero tensado sobre un aro de madera.',
    stats: { blockPct: 65, arcDeg: 100 }
  },
  {
    id: 'shield_madera',
    slot: 'shield',
    name: 'Pavés de Madera',
    icon: '🪵',
    description: 'Escudo alto que cubre un arco amplio.',
    stats: { blockPct: 60, arcDeg: 130, moveSpeed: -10 }
  },
  {
    id: 'shield_cobre',
    slot: 'shield',
    name: 'Broquel de Cobre',
    icon: '🥏',
    description: 'Pequeño y firme: bloquea casi todo lo que cubre.',
    stats: { blockPct: 80, arcDeg: 80 }
  },
  {
    id: 'shield_tejido',
    slot: 'shield',
    name: 'Escudo Tejido Paracas',
    icon: '🧶',
    description: 'Fibras teñidas con diseños ancestrales. Protege y da vida.',
    stats: { blockPct: 60, arcDeg: 100, maxHp: 10 }
  },
  {
    id: 'shield_maestro',
    slot: 'shield',
    name: 'Escudo Maestro del Rayo',
    icon: '⚡',
    description: 'Forjado con el recurso de los acertijos. Retumba al bloquear.',
    stats: { blockPct: 85, arcDeg: 115, defense: 2 },
    master: true,
    tier3Attribute: 'GUARDIA_DE_DESCARGA'
  }
];

export const ITEM_BY_ID: Record<string, ItemDef> = Object.fromEntries(
  ITEM_CATALOG.map((d) => [d.id, d])
);

export const STANDARD_ITEM_POOL: ItemDef[] = ITEM_CATALOG.filter((d) => !d.master);

export const MASTER_ITEM_BY_SLOT: Record<EquipSlot, ItemDef> = {
  sword: ITEM_BY_ID.sword_maestra,
  armor: ITEM_BY_ID.armor_maestra,
  shield: ITEM_BY_ID.shield_maestro
};

export const STARTING_EQUIPMENT: { defId: string; slot: EquipSlot }[] = [
  { defId: 'sword_bronce', slot: 'sword' },
  { defId: 'shield_cana', slot: 'shield' }
];

export const SLOT_LABEL: Record<EquipSlot, string> = {
  sword: 'Espada',
  armor: 'Armadura',
  shield: 'Escudo'
};
