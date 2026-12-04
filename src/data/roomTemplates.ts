import { SeededRng } from '../rules/prng';
import { BALANCE } from './balanceConfig';

/**
 * Tipos de enemigo. Las CRIATURILLAS (melee y ranged) son las únicas que salen de arbustos.
 * Lobos y cuervos son enemigos de sala: aparecen de forma natural en cuartos "salvajes".
 */
export type CriaturillaKind = 'melee' | 'ranged';
export type EnemyKind = CriaturillaKind | 'wolf' | 'crow';

export type EnemyTag = 'criaturilla' | 'fauna';

export const ENEMY_TAGS: Record<EnemyKind, EnemyTag> = {
  melee: 'criaturilla',
  ranged: 'criaturilla',
  wolf: 'fauna',
  crow: 'fauna'
};

export function isCriaturilla(kind: EnemyKind): kind is CriaturillaKind {
  return ENEMY_TAGS[kind] === 'criaturilla';
}

export interface GridPos {
  col: number;
  row: number;
}

export interface BushSpawnPoint {
  col: number;
  row: number;
  maxSpawns: number;
  intervalMs: number;
  /** Solo criaturillas pueden salir de arbustos y objetos destruibles. */
  spawnKind: CriaturillaKind;
}

export interface InitialEnemySpawn {
  col: number;
  row: number;
  kind: EnemyKind;
}

export type WildGroup = 'wolf_pack' | 'crows';

export interface CombatRoomTemplate {
  id: string;
  name: string;
  description: string;
  obstacles: GridPos[];
  hazards: GridPos[];
  bushes: BushSpawnPoint[];
  initialEnemies: InitialEnemySpawn[];
  /** Grupo de fauna salvaje de la sala (si lo hay). */
  wildGroup?: WildGroup;
}

export interface BossArenaTemplate {
  id: string;
  name: string;
  description: string;
  obstacles: GridPos[];
  hazards: GridPos[];
  torches: GridPos[];
}

export interface SpecialRoomInterior {
  id: string;
  obstacles: GridPos[];
  hazards: GridPos[];
  torches: GridPos[];
}

/**
 * Celdas que deben mantenerse SIEMPRE despejadas frente a las 4 posibles puertas (N, S, E, W)
 * para que ningún mapa procedural encierre al jugador ni le haga daño inevitable al cruzar.
 * Grilla interior: 13 columnas (0..12) x 7 filas (0..6).
 * Puertas: Norte (6,0), Sur (6,6), Oeste (0,3), Este (12,3).
 */
export function isDoorwaySafeZone(col: number, row: number): boolean {
  // Entrada Norte y Sur (2 celdas de margen)
  if ((col >= 5 && col <= 7) && (row <= 1 || row >= 5)) {
    if (col === 6 || row === 0 || row === 6) return true;
  }
  // Entrada Oeste y Este (2 celdas de margen)
  if ((row >= 2 && row <= 4) && (col <= 1 || col >= 11)) {
    if (row === 3 || col === 0 || col === 12) return true;
  }
  return false;
}

/**
 * 10 Moldes base de cuartos de combate estilo Binding of Isaac (13x7).
 * Pueden reflejarse horizontal/verticalmente por semilla y escalar oleadas según piso y distancia.
 */
export const COMBAT_ROOM_TEMPLATES: CombatRoomTemplate[] = [
  {
    id: 'molde_1_jardin_espinoso',
    name: 'Jardín Espinoso',
    description: 'Pilares simétricos, franja central de pinchos y arbustos que engendran hasta 3 bichos.',
    obstacles: [
      { col: 3, row: 1 },
      { col: 9, row: 1 },
      { col: 3, row: 5 },
      { col: 9, row: 5 }
    ],
    hazards: [
      { col: 5, row: 3 },
      { col: 6, row: 3 },
      { col: 7, row: 3 }
    ],
    bushes: [
      { col: 2, row: 2, maxSpawns: 3, intervalMs: 3600, spawnKind: 'melee' },
      { col: 10, row: 4, maxSpawns: 3, intervalMs: 3800, spawnKind: 'melee' }
    ],
    initialEnemies: [
      { col: 4, row: 2, kind: 'melee' },
      { col: 8, row: 4, kind: 'ranged' }
    ]
  },
  {
    id: 'molde_2_pasarela_ascuas',
    name: 'Pasarela de Ascuas',
    description: 'Fosos dañinos en los flancos con cobertura de roca contra tiradores y arbustos laterales.',
    obstacles: [
      { col: 4, row: 3 },
      { col: 8, row: 3 },
      { col: 6, row: 2 },
      { col: 6, row: 4 }
    ],
    hazards: [
      { col: 2, row: 1 },
      { col: 3, row: 1 },
      { col: 9, row: 1 },
      { col: 10, row: 1 },
      { col: 2, row: 5 },
      { col: 3, row: 5 },
      { col: 9, row: 5 },
      { col: 10, row: 5 }
    ],
    bushes: [
      { col: 2, row: 2, maxSpawns: 3, intervalMs: 4000, spawnKind: 'ranged' },
      { col: 10, row: 4, maxSpawns: 3, intervalMs: 3500, spawnKind: 'melee' }
    ],
    initialEnemies: [
      { col: 3, row: 3, kind: 'ranged' },
      { col: 9, row: 3, kind: 'ranged' }
    ]
  },
  {
    id: 'molde_3_encrucijada_roca',
    name: 'Encrucijada de Roca',
    description: 'Muros en L para cortar proyectiles, charcos corrosivos diagonales y emboscada mixta.',
    obstacles: [
      { col: 4, row: 2 },
      { col: 5, row: 2 },
      { col: 7, row: 4 },
      { col: 8, row: 4 },
      { col: 2, row: 4 },
      { col: 10, row: 2 }
    ],
    hazards: [
      { col: 3, row: 4 },
      { col: 9, row: 2 },
      { col: 5, row: 4 },
      { col: 7, row: 2 }
    ],
    bushes: [
      { col: 2, row: 5, maxSpawns: 3, intervalMs: 3400, spawnKind: 'melee' },
      { col: 10, row: 1, maxSpawns: 3, intervalMs: 4100, spawnKind: 'ranged' }
    ],
    initialEnemies: [
      { col: 4, row: 5, kind: 'melee' },
      { col: 8, row: 1, kind: 'melee' },
      { col: 9, row: 4, kind: 'ranged' }
    ]
  },
  {
    id: 'molde_4_nido_maleza',
    name: 'Nido de Maleza',
    description: 'Tres arbustos activos (límite 3 bichos c/u) rodeados de espinas de piso y monolitos.',
    obstacles: [
      { col: 3, row: 3 },
      { col: 9, row: 3 },
      { col: 6, row: 3 }
    ],
    hazards: [
      { col: 4, row: 1 },
      { col: 8, row: 1 },
      { col: 4, row: 5 },
      { col: 8, row: 5 }
    ],
    bushes: [
      { col: 2, row: 1, maxSpawns: 3, intervalMs: 3700, spawnKind: 'melee' },
      { col: 10, row: 1, maxSpawns: 3, intervalMs: 4200, spawnKind: 'ranged' },
      { col: 9, row: 5, maxSpawns: 3, intervalMs: 3900, spawnKind: 'melee' }
    ],
    initialEnemies: [
      { col: 4, row: 3, kind: 'melee' },
      { col: 8, row: 3, kind: 'ranged' }
    ]
  },
  {
    id: 'molde_5_bastion_asediado',
    name: 'Bastión Asediado',
    description: 'Trincheras defensivas con trampas de daño y oleada combinada.',
    obstacles: [
      { col: 3, row: 2 },
      { col: 3, row: 4 },
      { col: 9, row: 2 },
      { col: 9, row: 4 },
      { col: 4, row: 1 },
      { col: 8, row: 5 }
    ],
    hazards: [
      { col: 5, row: 2 },
      { col: 6, row: 2 },
      { col: 7, row: 2 },
      { col: 5, row: 4 },
      { col: 6, row: 4 },
      { col: 7, row: 4 }
    ],
    bushes: [
      { col: 2, row: 3, maxSpawns: 3, intervalMs: 3300, spawnKind: 'melee' },
      { col: 10, row: 3, maxSpawns: 3, intervalMs: 3600, spawnKind: 'ranged' }
    ],
    initialEnemies: [
      { col: 5, row: 1, kind: 'ranged' },
      { col: 7, row: 5, kind: 'ranged' },
      { col: 6, row: 3, kind: 'melee' }
    ]
  },
  {
    id: 'molde_6_columnas_gemelas',
    name: 'Columnas Gemelas',
    description: 'Dos muros verticales de piedra estilo sótano de Isaac que obligan a flanquear.',
    obstacles: [
      { col: 3, row: 1 },
      { col: 3, row: 2 },
      { col: 3, row: 4 },
      { col: 3, row: 5 },
      { col: 9, row: 1 },
      { col: 9, row: 2 },
      { col: 9, row: 4 },
      { col: 9, row: 5 }
    ],
    hazards: [
      { col: 6, row: 2 },
      { col: 6, row: 4 }
    ],
    bushes: [
      { col: 5, row: 3, maxSpawns: 3, intervalMs: 3600, spawnKind: 'melee' },
      { col: 7, row: 3, maxSpawns: 3, intervalMs: 3900, spawnKind: 'ranged' }
    ],
    initialEnemies: [
      { col: 2, row: 2, kind: 'ranged' },
      { col: 10, row: 4, kind: 'ranged' },
      { col: 6, row: 3, kind: 'melee' }
    ]
  },
  {
    id: 'molde_7_anillo_ritual',
    name: 'Anillo Ritual',
    description: 'Círculo de brasas alrededor de un monolito central con emboscada perimetral.',
    obstacles: [
      { col: 6, row: 3 },
      { col: 2, row: 1 },
      { col: 10, row: 1 },
      { col: 2, row: 5 },
      { col: 10, row: 5 }
    ],
    hazards: [
      { col: 5, row: 2 },
      { col: 7, row: 2 },
      { col: 5, row: 4 },
      { col: 7, row: 4 }
    ],
    bushes: [
      { col: 3, row: 2, maxSpawns: 3, intervalMs: 3500, spawnKind: 'melee' },
      { col: 9, row: 4, maxSpawns: 3, intervalMs: 3700, spawnKind: 'melee' }
    ],
    initialEnemies: [
      { col: 4, row: 3, kind: 'melee' },
      { col: 8, row: 3, kind: 'ranged' }
    ]
  },
  {
    id: 'molde_8_corredor_espinas',
    name: 'Corredor de Espinas',
    description: 'Bandas alternadas de pinchos que premian el uso del Dash con i-frames.',
    obstacles: [
      { col: 4, row: 2 },
      { col: 8, row: 2 },
      { col: 4, row: 4 },
      { col: 8, row: 4 }
    ],
    hazards: [
      { col: 3, row: 2 },
      { col: 3, row: 3 },
      { col: 3, row: 4 },
      { col: 9, row: 2 },
      { col: 9, row: 3 },
      { col: 9, row: 4 }
    ],
    bushes: [
      { col: 2, row: 1, maxSpawns: 3, intervalMs: 3800, spawnKind: 'ranged' },
      { col: 10, row: 5, maxSpawns: 3, intervalMs: 3500, spawnKind: 'melee' }
    ],
    initialEnemies: [
      { col: 5, row: 3, kind: 'melee' },
      { col: 7, row: 3, kind: 'melee' }
    ]
  },
  {
    id: 'molde_9_ajedrez_piedra',
    name: 'Damero de Piedra',
    description: 'Cobertura fragmentada en damero con tiradores ocultos y nidos en diagonal.',
    obstacles: [
      { col: 2, row: 2 },
      { col: 5, row: 2 },
      { col: 8, row: 2 },
      { col: 4, row: 4 },
      { col: 7, row: 4 },
      { col: 10, row: 4 }
    ],
    hazards: [
      { col: 6, row: 3 },
      { col: 3, row: 5 },
      { col: 9, row: 1 }
    ],
    bushes: [
      { col: 2, row: 4, maxSpawns: 3, intervalMs: 3600, spawnKind: 'melee' },
      { col: 10, row: 2, maxSpawns: 3, intervalMs: 4000, spawnKind: 'ranged' }
    ],
    initialEnemies: [
      { col: 3, row: 1, kind: 'ranged' },
      { col: 9, row: 5, kind: 'ranged' },
      { col: 5, row: 4, kind: 'melee' }
    ]
  },
  {
    id: 'molde_10_cripta_cruzada',
    name: 'Cripta Cruzada',
    description: 'Cuatro esquinas fortificadas de roca con brasas en aspa y presión constante.',
    obstacles: [
      { col: 2, row: 1 },
      { col: 3, row: 1 },
      { col: 9, row: 1 },
      { col: 10, row: 1 },
      { col: 2, row: 5 },
      { col: 3, row: 5 },
      { col: 9, row: 5 },
      { col: 10, row: 5 }
    ],
    hazards: [
      { col: 4, row: 2 },
      { col: 8, row: 2 },
      { col: 4, row: 4 },
      { col: 8, row: 4 }
    ],
    bushes: [
      { col: 6, row: 2, maxSpawns: 3, intervalMs: 3400, spawnKind: 'melee' },
      { col: 6, row: 4, maxSpawns: 3, intervalMs: 3700, spawnKind: 'ranged' }
    ],
    initialEnemies: [
      { col: 3, row: 3, kind: 'melee' },
      { col: 9, row: 3, kind: 'melee' },
      { col: 6, row: 3, kind: 'ranged' }
    ]
  }
];

/**
 * Arenas procedurales para Jefes:
 * Todas dejan libres las puertas (N/S/E/W), el centro y las 4 zonas I..IV ((2,1), (10,1), (2,5), (10,5))
 * para que los minijuegos de Orbes y Zonas Seguras siempre sean legibles y justos.
 */
export const BOSS_ARENA_TEMPLATES: BossArenaTemplate[] = [
  {
    id: 'arena_santuario_abierto',
    name: 'Santuario Abisal Despejado',
    description: 'Arena ceremonial abierta con braseros en los muros para bullet-hell puro.',
    obstacles: [],
    hazards: [
      { col: 0, row: 0 },
      { col: 12, row: 0 },
      { col: 0, row: 6 },
      { col: 12, row: 6 }
    ],
    torches: [
      { col: 4, row: 0 },
      { col: 8, row: 0 },
      { col: 4, row: 6 },
      { col: 8, row: 6 }
    ]
  },
  {
    id: 'arena_pilares_rituales',
    name: 'Cámara de los Cuatro Monolitos',
    description: 'Cuatro pilares tácticos que bloquean proyectiles pero exigen cuidar el dash del Jefe.',
    obstacles: [
      { col: 4, row: 2 },
      { col: 8, row: 2 },
      { col: 4, row: 4 },
      { col: 8, row: 4 }
    ],
    hazards: [
      { col: 0, row: 1 },
      { col: 12, row: 1 },
      { col: 0, row: 5 },
      { col: 12, row: 5 }
    ],
    torches: [
      { col: 4, row: 1 },
      { col: 8, row: 1 }
    ]
  },
  {
    id: 'arena_foso_magma',
    name: 'Caldera de Brasas Laterales',
    description: 'Bordes ardientes en los flancos y dos columnas centrales de cobertura.',
    obstacles: [
      { col: 4, row: 3 },
      { col: 8, row: 3 }
    ],
    hazards: [
      { col: 1, row: 0 },
      { col: 11, row: 0 },
      { col: 1, row: 6 },
      { col: 11, row: 6 },
      { col: 0, row: 2 },
      { col: 12, row: 2 },
      { col: 0, row: 4 },
      { col: 12, row: 4 }
    ],
    torches: [
      { col: 3, row: 0 },
      { col: 9, row: 0 },
      { col: 3, row: 6 },
      { col: 9, row: 6 }
    ]
  },
  {
    id: 'arena_trono_imperial',
    name: 'Altar del Trono Partido',
    description: 'Columnas gemelas al norte y sur con trampas de espinas en los rincones.',
    obstacles: [
      { col: 5, row: 2 },
      { col: 7, row: 2 },
      { col: 5, row: 4 },
      { col: 7, row: 4 }
    ],
    hazards: [
      { col: 1, row: 2 },
      { col: 11, row: 2 },
      { col: 1, row: 4 },
      { col: 11, row: 4 }
    ],
    torches: [
      { col: 5, row: 0 },
      { col: 7, row: 0 }
    ]
  }
];

export const TREASURE_ROOM_INTERIORS: SpecialRoomInterior[] = [
  {
    id: 'tesoro_pilares',
    obstacles: [
      { col: 3, row: 1 },
      { col: 9, row: 1 },
      { col: 3, row: 5 },
      { col: 9, row: 5 }
    ],
    hazards: [],
    torches: [
      { col: 4, row: 2 },
      { col: 8, row: 2 },
      { col: 4, row: 4 },
      { col: 8, row: 4 }
    ]
  },
  {
    id: 'tesoro_custodiado',
    obstacles: [
      { col: 4, row: 1 },
      { col: 8, row: 1 },
      { col: 4, row: 5 },
      { col: 8, row: 5 }
    ],
    hazards: [
      { col: 2, row: 2 },
      { col: 10, row: 2 },
      { col: 2, row: 4 },
      { col: 10, row: 4 }
    ],
    torches: [
      { col: 5, row: 2 },
      { col: 7, row: 2 }
    ]
  }
];

export const SANCTUARY_ROOM_INTERIORS: SpecialRoomInterior[] = [
  {
    id: 'santuario_hoguera',
    obstacles: [
      { col: 2, row: 1 },
      { col: 10, row: 1 },
      { col: 2, row: 5 },
      { col: 10, row: 5 }
    ],
    hazards: [],
    torches: [
      { col: 4, row: 2 },
      { col: 8, row: 2 },
      { col: 4, row: 4 },
      { col: 8, row: 4 }
    ]
  }
];

/**
 * Construye una variante procedural de un molde de combate aplicando simetría por semilla,
 * limpiando zonas de puertas y escalando enemigos según distancia al inicio y número de piso.
 */
export function buildProceduralCombatLayout(
  base: CombatRoomTemplate,
  rng: SeededRng,
  floorNumber: number,
  distanceFromStart: number
): CombatRoomTemplate {
  const flipX = rng.next() < 0.5;
  const flipY = rng.next() < 0.5;

  const tx = (c: number) => (flipX ? 12 - c : c);
  const ty = (r: number) => (flipY ? 6 - r : r);

  const occupied = new Set<string>();
  const key = (c: number, r: number) => `${c},${r}`;

  const obstacles: GridPos[] = [];
  for (const o of base.obstacles) {
    const c = tx(o.col);
    const r = ty(o.row);
    if (isDoorwaySafeZone(c, r) || occupied.has(key(c, r))) continue;
    occupied.add(key(c, r));
    obstacles.push({ col: c, row: r });
  }

  const hazards: GridPos[] = [];
  for (const h of base.hazards) {
    const c = tx(h.col);
    const r = ty(h.row);
    if (isDoorwaySafeZone(c, r) || occupied.has(key(c, r))) continue;
    occupied.add(key(c, r));
    hazards.push({ col: c, row: r });
  }

  const bushes: BushSpawnPoint[] = [];
  for (const b of base.bushes) {
    const c = tx(b.col);
    const r = ty(b.row);
    if (isDoorwaySafeZone(c, r) || occupied.has(key(c, r))) continue;
    occupied.add(key(c, r));
    const speedFactor = Math.max(0.76, 1 - (floorNumber - 1) * 0.08);
    bushes.push({
      col: c,
      row: r,
      maxSpawns: b.maxSpawns, // conserva el límite de 3 enemigos antes de marchitarse
      intervalMs: Math.round(b.intervalMs * speedFactor),
      spawnKind: b.spawnKind
    });
  }

  const initialEnemies: InitialEnemySpawn[] = [];
  for (const e of base.initialEnemies) {
    const c = tx(e.col);
    const r = ty(e.row);
    if (isDoorwaySafeZone(c, r) || occupied.has(key(c, r))) continue;
    occupied.add(key(c, r));
    initialEnemies.push({ col: c, row: r, kind: e.kind });
  }

  // Escalado estilo Isaac: cuartos lejanos al inicio o en pisos superiores añaden refuerzos tácticos
  const extraEnemies = (floorNumber >= 2 ? 1 : 0) + (distanceFromStart >= 4 ? 1 : 0);
  if (extraEnemies > 0) {
    const safeCandidates: GridPos[] = [];
    for (let c = 2; c <= 10; c++) {
      for (let r = 1; r <= 5; r++) {
        if (!isDoorwaySafeZone(c, r) && !occupied.has(key(c, r))) {
          safeCandidates.push({ col: c, row: r });
        }
      }
    }
    const shuffledSafe = rng.shuffle(safeCandidates);
    for (let i = 0; i < Math.min(extraEnemies, shuffledSafe.length); i++) {
      const spot = shuffledSafe[i];
      initialEnemies.push({
        col: spot.col,
        row: spot.row,
        kind: rng.next() < 0.5 ? 'melee' : 'ranged'
      });
      occupied.add(key(spot.col, spot.row));
    }
  }

  // v0.6: cuartos "salvajes" — lobos (manada) o cuervos aparecen de forma natural, sin arbustos.
  let wildGroup: WildGroup | undefined;
  const wildChance = BALANCE.enemies.wildRoomChance[Math.min(4, Math.max(1, floorNumber))] ?? 0.4;
  const wildRoll = rng.next();
  const wildKindRoll = rng.next();
  if (distanceFromStart >= 2 && wildRoll < wildChance) {
    wildGroup = wildKindRoll < 0.5 ? 'wolf_pack' : 'crows';
    const count =
      wildGroup === 'wolf_pack' ? BALANCE.enemies.wolf.packSize : floorNumber >= 3 ? 3 : 2;
    // Los salvajes reemplazan a parte de las criaturillas iniciales para no saturar la sala
    const keep = Math.max(1, initialEnemies.length - 2);
    initialEnemies.splice(keep);
    const spots: GridPos[] = [];
    for (let c = 2; c <= 10; c++) {
      for (let r = 1; r <= 5; r++) {
        if (!isDoorwaySafeZone(c, r) && !occupied.has(key(c, r))) spots.push({ col: c, row: r });
      }
    }
    const shuffledSpots = rng.shuffle(spots);
    for (let i = 0; i < Math.min(count, shuffledSpots.length); i++) {
      const s = shuffledSpots[i];
      occupied.add(key(s.col, s.row));
      initialEnemies.push({ col: s.col, row: s.row, kind: wildGroup === 'wolf_pack' ? 'wolf' : 'crow' });
    }
  }

  return {
    id: base.id,
    name: base.name,
    description: base.description,
    obstacles,
    hazards,
    bushes,
    initialEnemies,
    wildGroup
  };
}
