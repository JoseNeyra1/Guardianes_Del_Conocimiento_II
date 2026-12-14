import {
  BOSS_ARENA_TEMPLATES,
  COMBAT_ROOM_TEMPLATES,
  SANCTUARY_ROOM_INTERIORS,
  TREASURE_ROOM_INTERIORS,
  buildProceduralCombatLayout,
  isCriaturilla,
  type BossArenaTemplate,
  type CombatRoomTemplate,
  type CriaturillaKind,
  type SpecialRoomInterior
} from '../data/roomTemplates';
import { BALANCE } from '../data/balanceConfig';
import { ROOM_KIND_STYLE } from '../data/roomKindStyle';
import { KEY_PAGE_FINAL, KEY_PAGE_FOR_PUZZLE, KEY_PAGE_SEALS } from '../data/codexPages';
import { ACTIVE_PUZZLE_KINDS, createPuzzleInstance, puzzleOptionsFor, type ChestTier, type PuzzleKind, type PuzzleRoomState } from './puzzleRules';
import type { MatchContent } from '../data/codexContent';
import type { QuizRoomState } from './quizRules';
import { SeededRng } from './prng';
import { XL_SHAPES, cellTileOrigin, roomCells, type CellOffset, type RoomXl, type XlShape } from './roomShape';

/** Piso del jefe final (Amaru). Tras vencerlo termina la run. */
export const FINAL_FLOOR = 4;

export type Direction = 'N' | 'S' | 'E' | 'W';

export type RoomKind = 'START' | 'COMBAT' | 'CHEST' | 'PUZZLE' | 'SANCTUARY' | 'SECRET' | 'BOSS';

/**
 * Íconos en el minimapa estilo Binding of Isaac:
 * - inicio -> CASA
 * - cámara del tesoro -> COFRE
 * - acertijo -> INTERROGACION (?)
 * - santuario / hoguera -> SANTUARIO
 * - sala secreta -> SECRETO
 * - jefe -> CRANEO
 * - cuarto normal -> NONE
 */
export type MinimapIcon =
  | 'CASA'
  | 'COFRE'
  | 'INTERROGACION'
  | 'SANTUARIO'
  | 'SECRETO'
  | 'CRANEO'
  | 'NONE';

export type BossArchetypeId = 'GUARDIAN_CRANEO' | 'ARCONTE_ECLIPSE' | 'EMPERADOR_OBSIDIANA' | 'AMARU_FINAL' | 'DEGOLLADOR_CHAVIN' | 'TEJEDORA_PARACAS' | 'AI_APAEC';

export interface FloorBossProfile {
  archetypeId: BossArchetypeId;
  name: string;
  title: string;
  maxHp: number;
  tintHex: number;
  accentHex: number;
  bulletSpeed: number;
  chaseSpeed: number;
  spiralShots: boolean;
  doubleDash: boolean;
  /** Jefe final de 5 fases con minijuegos propios. */
  isFinal?: boolean;
  /**
   * v0.27.0: minijefe nuevo (reglas comunes: 3 s vulnerable, cura del 30 % con techo, castigo al
   * fallar). Su cultura (id de ficha) sale en los íconos de sus minijuegos el 75 % de las veces.
   */
  miniBoss?: { cultureId: string };
}

export interface FloorBiomeTheme {
  floorNumber: number;
  name: string;
  subtitle: string;
  floorColorA: number;
  floorColorB: number;
  wallTint: number;
}

export interface BushRuntimeState {
  id: string;
  col: number;
  row: number;
  maxSpawns: number;
  spawnedCount: number;
  depleted: boolean;
  intervalMs: number;
  elapsedMs: number;
  /** Solo criaturillas salen de arbustos. */
  spawnKind: CriaturillaKind;
}

export interface DungeonRoom {
  id: string;
  gx: number;
  gy: number;
  kind: RoomKind;
  minimapIcon: MinimapIcon;
  distanceFromStart: number;
  doors: Partial<Record<Direction, string>>; // direction -> target room id
  visited: boolean;
  discovered: boolean;
  cleared: boolean;
  chestOpened: boolean;
  chestRewardTier: ChestTier;
  sanctuaryUsed: boolean;
  secretHidden: boolean;
  combatTemplate?: CombatRoomTemplate;
  bossArena?: BossArenaTemplate;
  specialInterior?: SpecialRoomInterior;
  bushes: BushRuntimeState[];
  puzzle?: PuzzleRoomState;
  /** v0.5.0: sala de preguntas de historia (alterna con los acertijos lógicos; sin `puzzle`). */
  quiz?: QuizRoomState;
  /** v0.6: cofre de recompensa que aparece al limpiar esta sala de combate. */
  rewardChest?: { opened: boolean };
  /**
   * v0.6: hoja clave preasignada al cofre de esta sala (o a la bendición del Santuario).
   * El generador garantiza que esté en el camino ANTES de la sala que la necesita.
   */
  keyPageId?: string | null;
  /** v0.6: hoja clave que pide esta sala (acertijo o jefe). */
  requiredPageId?: string;
  /** v0.8.5: sala XL (varias celdas). Sin esto la sala ocupa una sola celda. */
  xl?: RoomXl;
  /**
   * v0.17.0 (mejoras4): puertas de las celdas que no son la ancla (salas XL, o salas vecinas a
   * una celda extra de una XL). Las puertas de la celda ancla siguen en `doors`.
   */
  cellDoors?: CellDoor[];
  /** v0.18.5: rocas rotas (`"col,row"`, por el Salto del guerrero); no vuelven al regresar a la sala. */
  brokenRocks?: string[];
}

/** v0.17.0: puerta en una celda de la sala (`dx`, `dy` desde la ancla), en el lado `dir`. */
export interface CellDoor {
  dx: number;
  dy: number;
  dir: Direction;
  to: string;
}

/** v0.17.0: todas las puertas de la sala: las de la ancla y las de las otras celdas. */
export function roomDoorSlots(room: Pick<DungeonRoom, 'doors' | 'cellDoors'>): CellDoor[] {
  const out: CellDoor[] = [];
  for (const dir of ['N', 'S', 'E', 'W'] as const) {
    const to = room.doors[dir];
    if (to) out.push({ dx: 0, dy: 0, dir, to });
  }
  return room.cellDoors ? out.concat(room.cellDoors) : out;
}

/** v0.17.0: la sala a la que lleva la puerta del lado `dir` de la celda (`dx`, `dy`), si hay. */
export function doorAt(room: Pick<DungeonRoom, 'doors' | 'cellDoors'>, dx: number, dy: number, dir: Direction): string | undefined {
  if (dx === 0 && dy === 0) return room.doors[dir];
  return room.cellDoors?.find((d) => d.dx === dx && d.dy === dy && d.dir === dir)?.to;
}

export type MapSizePreset = 'COMPACT' | 'STANDARD' | 'LARGE';

export interface DungeonGenOptions {
  floor?: number;
  sizePreset?: MapSizePreset;
  /** Probabilidad de sala XL por sala candidata (por defecto `BALANCE.dungeon.xlRoomChance`). */
  xlChance?: number;
  /** v0.25.3: fichas de la clase (sin ellas, las culturas de prueba) y sus formatos permitidos. */
  content?: MatchContent | null;
}

export interface DungeonMap {
  seed: string;
  floorNumber: number;
  sizePreset: MapSizePreset;
  biome: FloorBiomeTheme;
  bossProfile: FloorBossProfile;
  startRoomId: string;
  bossRoomId: string;
  secretRoomId: string | null;
  gridWidth: number;
  gridHeight: number;
  rooms: Record<string, DungeonRoom>;
  roomList: DungeonRoom[];
  /** Hojas clave que entrega el atril de la sala de inicio (último recurso de la garantía). */
  startPageIds: string[];
}

export const DIR_DELTAS: Record<Direction, { dx: number; dy: number; opp: Direction }> = {
  N: { dx: 0, dy: -1, opp: 'S' },
  S: { dx: 0, dy: 1, opp: 'N' },
  E: { dx: 1, dy: 0, opp: 'W' },
  W: { dx: -1, dy: 0, opp: 'E' }
};

const ALL_DIRS: Direction[] = ['N', 'S', 'E', 'W'];

const BIOME_CATALOG: Omit<FloorBiomeTheme, 'floorNumber'>[] = [
  {
    name: 'Piso I — Catacumbas de Chavín',
    subtitle: 'Galerías monolíticas húmedas custodiadas por el Guardián del Cráneo',
    floorColorA: 0x221d29,
    floorColorB: 0x272130,
    wallTint: 0xffffff
  },
  {
    name: 'Piso II — Cripta Lunar Mochica',
    subtitle: 'Bóvedas cerámicas inundadas de luz astral bajo el Arconte del Eclipse',
    floorColorA: 0x192331,
    floorColorB: 0x1e2a3b,
    wallTint: 0xbfdbfe
  },
  {
    name: 'Piso III — Santuario de Obsidiana',
    subtitle: ' Cámaras volcánicas imperiales regidas por el Emperador de Obsidiana',
    floorColorA: 0x2a181d,
    floorColorB: 0x331d24,
    wallTint: 0xfecdd3
  },
  {
    name: 'Piso IV — Templo del Amaru',
    subtitle: 'El santuario final donde la serpiente de las eras devora la memoria de los pueblos',
    floorColorA: 0x1c2418,
    floorColorB: 0x222c1d,
    wallTint: 0xd9f99d
  }
];

export function buildFloorBiome(floorNumber: number): FloorBiomeTheme {
  const base = BIOME_CATALOG[(Math.max(1, floorNumber) - 1) % BIOME_CATALOG.length];
  const roman =
    floorNumber === 1 ? 'I' : floorNumber === 2 ? 'II' : floorNumber === 3 ? 'III' : floorNumber === 4 ? 'IV' : `${floorNumber}`;
  const cleanName = base.name.replace(/^Piso [IVX0-9]+/, `Piso ${roman}`);
  return {
    ...base,
    floorNumber,
    name: cleanName
  };
}

/** v0.27.0: los minijefes nuevos, con su vida base (piso I). */
const MINI_BOSSES: (Omit<FloorBossProfile, 'maxHp'> & { baseHp: number })[] = [
  {
    archetypeId: 'DEGOLLADOR_CHAVIN',
    name: 'El Degollador de Chavín',
    title: 'Depredador de las Catacumbas',
    baseHp: 1200,
    tintHex: 0xffffff,
    accentHex: 0xf59e0b,
    bulletSpeed: 255,
    chaseSpeed: 112,
    spiralShots: false,
    doubleDash: false,
    miniBoss: { cultureId: 'chavin' }
  },
  {
    archetypeId: 'TEJEDORA_PARACAS',
    name: 'La Tejedora de Paracas',
    title: 'Señora de los Hilos de la Necrópolis',
    baseHp: 1520,
    tintHex: 0xffffff,
    accentHex: 0xf472b6,
    bulletSpeed: 390,
    chaseSpeed: 130,
    spiralShots: false,
    doubleDash: false,
    miniBoss: { cultureId: 'paracas' }
  },
  {
    archetypeId: 'AI_APAEC',
    name: 'Ai Apaec',
    title: 'El Decapitador de los Mochicas',
    baseHp: 1840,
    tintHex: 0xffffff,
    accentHex: 0xffb37a,
    bulletSpeed: 290,
    chaseSpeed: 135,
    spiralShots: false,
    doubleDash: false,
    miniBoss: { cultureId: 'mochica' }
  }
];

/**
 * v0.27.0: vida de un minijefe en un piso: la base × 1,05 por cada piso después del primero
 * (piso I ×1,00, II ×1,05, III ×1,10). El extra del cooperativo se suma al aparecer.
 */
export function miniBossHp(baseHp: number, floorNumber: number): number {
  return Math.round(baseHp * (1 + BALANCE.miniBoss.floorHpGrowth * Math.max(0, floorNumber - 1)));
}

/** Los 3 jefes de piso de antes (se quitan en la 0.27.3). */
const OLD_BOSSES: Omit<FloorBossProfile, 'maxHp'>[] = [
  {
    archetypeId: 'GUARDIAN_CRANEO',
    name: 'Guardián del Cráneo',
    title: 'Señor de los Umbrales Óseos',
    tintHex: 0xffffff,
    accentHex: 0xe11d48,
    bulletSpeed: 240,
    chaseSpeed: 94,
    spiralShots: false,
    doubleDash: false
  },
  {
    archetypeId: 'ARCONTE_ECLIPSE',
    name: 'Arconte del Eclipse',
    title: 'Tejedor de Órbitas Astrales',
    tintHex: 0x93c5fd,
    accentHex: 0x38bdf8,
    bulletSpeed: 265,
    chaseSpeed: 106,
    spiralShots: true,
    doubleDash: false
  },
  {
    archetypeId: 'EMPERADOR_OBSIDIANA',
    name: 'Emperador de Obsidiana',
    title: 'Coloso del Fuego Telúrico',
    tintHex: 0xfda4af,
    accentHex: 0xf59e0b,
    bulletSpeed: 280,
    chaseSpeed: 116,
    spiralShots: true,
    doubleDash: true
  }
];;

/** v0.27.0: los jefes que rotan en los pisos I a III. */
export const ROTATION_BOSS_IDS: BossArchetypeId[] = [...MINI_BOSSES.map((m) => m.archetypeId), ...OLD_BOSSES.map((a) => a.archetypeId)];

/** v0.27.0: el perfil de un jefe concreto en un piso (rotación y depuración). */
export function bossProfileById(id: BossArchetypeId, floorNumber: number): FloorBossProfile {
  const mini = MINI_BOSSES.find((m) => m.archetypeId === id);
  if (mini) {
    const { baseHp, ...profile } = mini;
    return { ...profile, maxHp: miniBossHp(baseHp, floorNumber) };
  }
  const chosen = OLD_BOSSES.find((a) => a.archetypeId === id) ?? OLD_BOSSES[0];
  return { ...chosen, maxHp: 600 + Math.max(0, floorNumber - 1) * 160 };
}

export function buildFloorBossProfile(floorNumber: number, rng: SeededRng, runSeed = ''): FloorBossProfile {

  // v0.6: el Piso IV es el del jefe final de 5 fases
  if (floorNumber === FINAL_FLOOR) {
    return {
      archetypeId: 'AMARU_FINAL',
      name: 'Amaru, Devorador de Eras',
      title: 'Serpiente de los Cinco Sellos',
      maxHp: BALANCE.finalBoss.maxHp,
      tintHex: 0xd9f99d,
      accentHex: 0x84cc16,
      bulletSpeed: 275,
      chaseSpeed: 110,
      spiralShots: true,
      doubleDash: true,
      isFinal: true
    };
  }

  // v0.27.0: los pisos I a III rotan entre los jefes, sin repetir en la partida: el orden sale de la
  // semilla de la partida (la misma en todos sus pisos). Hasta la 0.27.3 conviven los viejos y los nuevos.
  const pool = ROTATION_BOSS_IDS;
  const id = floorNumber <= 3 ? new SeededRng(`${runSeed}|jefes`).shuffle(pool)[floorNumber - 1] : pool[rng.int(0, pool.length - 1)];
  return bossProfileById(id, floorNumber);
}

export function coordKey(gx: number, gy: number): string {
  return `${gx},${gy}`;
}

export function iconForRoomKind(kind: RoomKind): MinimapIcon {
  return ROOM_KIND_STYLE[kind].icon;
}

/**
 * Avanza el temporizador de un arbusto spawner.
 * Devuelve true cuando debe spawnear un enemigo y apaga el arbusto al llegar a maxSpawns (3).
 */
export function stepBushSpawner(bush: BushRuntimeState, deltaMs: number): boolean {
  if (bush.depleted || bush.spawnedCount >= bush.maxSpawns) {
    bush.depleted = true;
    return false;
  }
  bush.elapsedMs += deltaMs;
  if (bush.elapsedMs >= bush.intervalMs) {
    bush.elapsedMs -= bush.intervalMs;
    bush.spawnedCount += 1;
    if (bush.spawnedCount >= bush.maxSpawns) {
      bush.depleted = true;
    }
    return true;
  }
  return false;
}

interface RawCell {
  gx: number;
  gy: number;
  dist: number;
}

/**
 * Algoritmo auténtico estilo Binding of Isaac (BFS Random Walk sobre grilla 9x9):
 * 1. Arranca en el centro (4,4).
 * 2. Expande candidatos ortogonales rechazando cualquier celda que ya tenga >= 2 vecinos ocupados
 *    (regla anti-bloques 2x2 de Edmund McMillen: garantiza árbol limpio con pasillos y callejones).
 * 3. Asegura suficientes "End Rooms" (callejones sin salida, grado = 1) y distancia >= 3 al Jefe.
 * 4. Especializa los callejones sin salida:
 *    - El callejón MÁS LEJANO al Inicio se convierte en la Sala del Jefe (CRANEO, 1 sola puerta).
 *    - Otros callejones se asignan a Cámaras del Tesoro (COFRE), Salas de Acertijo ('?') y Santuario.
 * 5. Ubica una Sala Secreta (SECRETO) oculta en un hueco cóncavo que toque >= 2 salas no-Jefe.
 */
export function generateDungeon(
  seedInput: string = 'isaac-hades-01',
  options: DungeonGenOptions = {}
): DungeonMap {
  const floorNumber = Math.max(1, options.floor ?? 1);
  const sizePreset: MapSizePreset = options.sizePreset ?? 'STANDARD';
  const masterRng = new SeededRng(`${seedInput}::F${floorNumber}::${sizePreset}`);

  const baseTarget =
    sizePreset === 'COMPACT'
      ? 12
      : sizePreset === 'LARGE'
        ? 17
        : Math.min(18, 13 + (floorNumber - 1) * 2); // Piso 1: 13, Piso 2: 15, Piso 3: 17

  const requiredDeadEnds = 6; // 1 BOSS + 2 CHEST + 3 PUZZLE (y Santuario en 7mo callejón o antesala)
  const GRID_SIZE = 9;
  const CENTER = 4;

  let chosenCells: Map<string, RawCell> | null = null;

  for (let attempt = 0; attempt < 80; attempt++) {
    const attemptRng = new SeededRng(`${seedInput}_try_${floorNumber}_${attempt}`);
    const cells = tryBuildIsaacTree(attemptRng, GRID_SIZE, CENTER, baseTarget);
    if (!cells || cells.size < baseTarget) continue;

    // Verificar callejones sin salida (grado = 1, excluyendo Inicio) y distancia máxima
    const startKey = coordKey(CENTER, CENTER);
    const deadEnds = getTreeDeadEnds(cells, startKey);
    const maxDeadDist = deadEnds.length > 0 ? deadEnds[0].dist : 0;

    if (deadEnds.length >= requiredDeadEnds && maxDeadDist >= 3) {
      chosenCells = cells;
      break;
    }
  }

  // Fallback determinista: si tras los intentos faltara algún callejón, brotar hojas válidas (adj === 1)
  if (!chosenCells) {
    const fallbackRng = new SeededRng(`${seedInput}_fallback_${floorNumber}`);
    chosenCells = buildGuaranteedIsaacTree(fallbackRng, GRID_SIZE, CENTER, baseTarget, requiredDeadEnds);
  }

  const startRawKey = coordKey(CENTER, CENTER);

  // Intentar colocar una Sala Secreta estilo Isaac en una celda vacía adyacente a >= 2 salas (nunca tocando BOSS)
  // Primero identificamos cuál será la sala del Jefe en coordenadas crudas para no pegarle la Sala Secreta
  const rawDeadEnds = getTreeDeadEnds(chosenCells, startRawKey);
  const rawBossCell = rawDeadEnds[0];
  const rawBossKey = coordKey(rawBossCell.gx, rawBossCell.gy);

  // v0.8.5: salas XL. Usan su propio generador para no cambiar el resto del mapa de cada semilla.
  const xl = placeXlRooms(
    chosenCells,
    startRawKey,
    GRID_SIZE,
    new SeededRng(`${seedInput}::F${floorNumber}::xl`),
    options.xlChance ?? BALANCE.dungeon.xlRoomChance
  );

  const secretCandidate = findSecretRoomCell(chosenCells, rawBossKey, GRID_SIZE, masterRng, xl.extraCells);

  // Normalizar coordenadas para que el bounding box empiece en (0, 0) limpiamente
  const allCoords: { gx: number; gy: number }[] = [...chosenCells.values()];
  for (const k of xl.extraCells) {
    const [gx, gy] = k.split(',').map(Number);
    allCoords.push({ gx, gy });
  }
  if (secretCandidate) {
    allCoords.push(secretCandidate);
  }
  const minGx = Math.min(...allCoords.map((c) => c.gx));
  const minGy = Math.min(...allCoords.map((c) => c.gy));
  const maxGx = Math.max(...allCoords.map((c) => c.gx));
  const maxGy = Math.max(...allCoords.map((c) => c.gy));

  const rooms: Record<string, DungeonRoom> = {};

  for (const raw of chosenCells.values()) {
    const gx = raw.gx - minGx;
    const gy = raw.gy - minGy;
    const id = coordKey(gx, gy);
    const isStart = raw.gx === CENTER && raw.gy === CENTER;
    const kind: RoomKind = isStart ? 'START' : 'COMBAT';

    rooms[id] = {
      id,
      gx,
      gy,
      kind,
      minimapIcon: iconForRoomKind(kind),
      distanceFromStart: raw.dist,
      doors: {},
      visited: isStart,
      discovered: isStart,
      cleared: isStart,
      chestOpened: false,
      chestRewardTier: 'RARO',
      sanctuaryUsed: false,
      secretHidden: false,
      bushes: []
    };
    const roomXl = xl.groups.get(coordKey(raw.gx, raw.gy));
    if (roomXl) rooms[id].xl = roomXl;
  }

  // Conectar todas las salas vecinas del árbol principal
  for (const room of Object.values(rooms)) {
    for (const dir of ALL_DIRS) {
      const info = DIR_DELTAS[dir];
      const nbId = coordKey(room.gx + info.dx, room.gy + info.dy);
      if (rooms[nbId]) {
        room.doors[dir] = nbId;
      }
    }
  }

  const startRoomId = coordKey(CENTER - minGx, CENTER - minGy);
  const startRoom = rooms[startRoomId];

  // Recalcular distancias BFS exactas sobre el grafo conectado
  computeBfsDistances(rooms, startRoomId);

  // Identificar todos los callejones sin salida reales (grado === 1, excluyendo START)
  const degreeOf = (r: DungeonRoom) => Object.keys(r.doors).length;
  const deadEndRooms = Object.values(rooms)
    .filter((r) => r.id !== startRoomId && degreeOf(r) === 1)
    .sort((a, b) => b.distanceFromStart - a.distanceFromStart);

  // 1. SALA DEL JEFE (CRANEO): siempre en el callejón sin salida más lejano al Inicio
  const bossRoom =
    deadEndRooms[0] ??
    Object.values(rooms)
      .filter((r) => r.id !== startRoomId)
      .sort((a, b) => b.distanceFromStart - a.distanceFromStart)[0];

  setRoomKind(bossRoom, 'BOSS');
  bossRoom.bossArena = masterRng.pick(BOSS_ARENA_TEMPLATES);

  // Garantía estilo Isaac: el Jefe jamás tiene más de 1 puerta de entrada
  const bossDirs = Object.keys(bossRoom.doors) as Direction[];
  if (bossDirs.length > 1) {
    bossDirs.sort(
      (d1, d2) =>
        rooms[bossRoom.doors[d1]!].distanceFromStart - rooms[bossRoom.doors[d2]!].distanceFromStart
    );
    for (let i = 1; i < bossDirs.length; i++) {
      const d = bossDirs[i];
      const nb = rooms[bossRoom.doors[d]!];
      delete bossRoom.doors[d];
      if (nb) delete nb.doors[DIR_DELTAS[d].opp];
    }
  }

  // Resto de callejones sin salida disponibles (mezclados por semilla)
  const remainingDeadEnds = masterRng.shuffle(deadEndRooms.filter((r) => r.id !== bossRoom.id));

  // 2. SALAS DE TESORO / COFRE (COFRE): 2 callejones sin salida (o 3 en mapas grandes)
  const desiredChests = sizePreset === 'LARGE' || floorNumber >= 3 ? 3 : 2;
  const chestRooms: DungeonRoom[] = [];
  while (chestRooms.length < desiredChests && remainingDeadEnds.length > 0) {
    const r = remainingDeadEnds.shift()!;
    setRoomKind(r, 'CHEST');
    r.chestRewardTier = masterRng.next() < 0.28 ? 'EPICO' : 'RARO';
    r.specialInterior = masterRng.pick(TREASURE_ROOM_INTERIORS);
    chestRooms.push(r);
  }

  // 3. SALAS DE ACERTIJO ('?'): 3 salas, cada una de un formato distinto (v0.22.0: registro de formatos)
  const puzzleRooms: DungeonRoom[] = [];
  while (puzzleRooms.length < 3 && remainingDeadEnds.length > 0) {
    const r = remainingDeadEnds.shift()!;
    setRoomKind(r, 'PUZZLE');
    puzzleRooms.push(r);
  }
  // Si quedara faltando alguna (por ej. en mapa ultra compacto), usar sala no-crítica
  if (puzzleRooms.length < 3) {
    const fallbackPuz = Object.values(rooms).filter(
      (r) => r.kind === 'COMBAT' && !r.xl && !Object.values(r.doors).includes(bossRoom.id)
    );
    while (puzzleRooms.length < 3 && fallbackPuz.length > 0) {
      const r = fallbackPuz.pop()!;
      setRoomKind(r, 'PUZZLE');
      puzzleRooms.push(r);
    }
  }

  // v0.22.3: los 9 formatos se sortean con su propia tirada; de la tirada principal se gastan las
  // mismas que antes (una mezcla de 3), para que el resto del mapa de cada semilla no cambie.
  masterRng.shuffle([0, 1, 2]);
  // v0.25.3: solo los formatos que permiten los bloques activos de la clase (si quedó alguno)
  const allowed = options.content?.formats.length ? ACTIVE_PUZZLE_KINDS.filter((k) => options.content!.formats.includes(k)) : [];
  const puzzleKinds: PuzzleKind[] = new SeededRng(`${seedInput}::F${floorNumber}::puzzle-kinds`).shuffle(
    allowed.length ? allowed : ACTIVE_PUZZLE_KINDS
  );
  const puzzleOpts = puzzleOptionsFor(options.content ?? null);
  // v0.8.1: todas son acertijos de pilares/placas. Las salas de preguntas de historia
  // (v0.5.0) ya no se generan; QuizRoomSystem queda sin uso por ahora.
  puzzleRooms.forEach((room, idx) => {
    room.puzzle = createPuzzleInstance(
      puzzleKinds[idx % puzzleKinds.length],
      `${seedInput}_f${floorNumber}_puz_${idx}`,
      puzzleOpts
    );
  });

  // 4. SANTUARIO ANCESTRAL (Hoguera de curación/bendición): en callejón libre si queda
  if (remainingDeadEnds.length > 0) {
    const sanct = remainingDeadEnds.shift()!;
    setRoomKind(sanct, 'SANCTUARY');
    sanct.specialInterior = masterRng.pick(SANCTUARY_ROOM_INTERIORS);
  }

  // 5. CUARTOS NORMALES DE COMBATE: garantizar mínimo 5 moldes distintos + variaciones procedurales
  const combatRooms = Object.values(rooms).filter((r) => r.kind === 'COMBAT');
  const shuffledCombatTemplates = masterRng.shuffle(COMBAT_ROOM_TEMPLATES);
  const xlLayoutRng = new SeededRng(`${seedInput}::F${floorNumber}::xl-layout`);
  combatRooms.forEach((room, idx) => {
    const baseTpl = shuffledCombatTemplates[idx % shuffledCombatTemplates.length];
    let layout = buildProceduralCombatLayout(
      baseTpl,
      masterRng,
      floorNumber,
      room.distanceFromStart
    );
    if (room.xl) layout = buildXlCombatLayout(room, layout, xlLayoutRng, floorNumber);
    room.combatTemplate = layout;
    room.bushes = layout.bushes.map((b, bIdx) => ({
      id: `${room.id}_bush_${bIdx}`,
      col: b.col,
      row: b.row,
      maxSpawns: b.maxSpawns,
      spawnedCount: 0,
      depleted: false,
      intervalMs: b.intervalMs,
      elapsedMs: Math.floor(b.intervalMs * 0.45),
      spawnKind: b.spawnKind
    }));
  });

  // v0.17.0 (mejoras4): las celdas extra de las salas XL también tienen puertas. Antes de las
  // hojas clave, para que cada hoja quede en el camino más corto del mapa con estas puertas.
  connectXlCells(rooms);

  // 5b. v0.6 — Cofres de recompensa en salas de combate + HOJAS CLAVE garantizadas
  const lootRng = new SeededRng(`${seedInput}::F${floorNumber}::loot`);
  for (const room of combatRooms) {
    if (lootRng.next() < BALANCE.economy.combatRewardChestChance) {
      room.rewardChest = { opened: false };
    }
  }
  const startPageIds = assignKeyPages(rooms, startRoomId, puzzleRooms, bossRoom, floorNumber);

  // 6. SALA SECRETA (estilo Binding of Isaac: encajada entre >= 2 salas no-Jefe, oculta tras muro agrietado)
  let secretRoomId: string | null = null;
  if (secretCandidate) {
    const sgx = secretCandidate.gx - minGx;
    const sgy = secretCandidate.gy - minGy;
    const sId = coordKey(sgx, sgy);
    const secretRoom: DungeonRoom = {
      id: sId,
      gx: sgx,
      gy: sgy,
      kind: 'SECRET',
      minimapIcon: 'SECRETO',
      distanceFromStart: 0,
      doors: {},
      visited: false,
      discovered: false,
      cleared: true,
      chestOpened: false,
      chestRewardTier: 'EPICO',
      sanctuaryUsed: false,
      secretHidden: true,
      specialInterior: masterRng.pick(TREASURE_ROOM_INTERIORS),
      bushes: []
    };

    let minNeighborDist = 99;
    for (const dir of ALL_DIRS) {
      const info = DIR_DELTAS[dir];
      const nbId = coordKey(sgx + info.dx, sgy + info.dy);
      const nb = rooms[nbId];
      if (nb && nb.kind !== 'BOSS') {
        secretRoom.doors[dir] = nbId;
        nb.doors[info.opp] = sId;
        minNeighborDist = Math.min(minNeighborDist, nb.distanceFromStart);
      }
    }

    if (Object.keys(secretRoom.doors).length >= 2) {
      secretRoom.distanceFromStart = minNeighborDist + 1;
      rooms[sId] = secretRoom;
      secretRoomId = sId;
    }
  }

  // Descubrir las salas inmediatamente vecinas al Inicio (excepto Sala Secreta oculta)
  revealNeighbors(rooms, startRoom);

  const biome = buildFloorBiome(floorNumber);
  const bossProfile = buildFloorBossProfile(floorNumber, masterRng, seedInput);

  return {
    seed: seedInput,
    floorNumber,
    sizePreset,
    biome,
    bossProfile,
    startRoomId,
    bossRoomId: bossRoom.id,
    secretRoomId,
    gridWidth: maxGx - minGx + 1,
    gridHeight: maxGy - minGy + 1,
    rooms,
    roomList: Object.values(rooms),
    startPageIds
  };
}

/**
 * Camino de salas desde el inicio hasta `targetId` (incluye ambos extremos).
 * `skipKinds` permite ignorar salas (p. ej. la Sala Secreta, que crea atajos ocultos).
 */
export function pathFromStart(
  rooms: Record<string, DungeonRoom>,
  startId: string,
  targetId: string,
  skipKinds: RoomKind[] = []
): DungeonRoom[] {
  const parent = new Map<string, string | null>([[startId, null]]);
  const queue = [startId];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (curr === targetId) break;
    for (const { to: next } of roomDoorSlots(rooms[curr])) {
      if (!next || parent.has(next) || !rooms[next]) continue;
      if (next !== targetId && skipKinds.includes(rooms[next].kind)) continue;
      parent.set(next, curr);
      queue.push(next);
    }
  }
  if (!parent.has(targetId)) return [];
  const path: DungeonRoom[] = [];
  let cur: string | null = targetId;
  while (cur) {
    path.unshift(rooms[cur]);
    cur = parent.get(cur) ?? null;
  }
  return path;
}

/**
 * GARANTÍA DE HOJAS CLAVE (v0.6): el Códice empieza vacío, así que cada hoja que pide
 * un acertijo (o el jefe) se coloca en un cofre que el jugador encuentra ANTES:
 *   1. Un cofre de recompensa en una sala de combate del camino Inicio → sala (la más cercana a ella).
 *   2. Si no hay: una Cámara del Tesoro a distancia ≤ que la sala.
 *   3. Último recurso: el atril de la sala de Inicio.
 * La hoja de Sellos (Pisos I–III) y la Hoja Única (Piso IV) van al Santuario o al camino al jefe.
 */
function assignKeyPages(
  rooms: Record<string, DungeonRoom>,
  startId: string,
  puzzleRooms: DungeonRoom[],
  bossRoom: DungeonRoom,
  floorNumber: number
): string[] {
  const startPages: string[] = [];
  const holders = new Set<string>();

  const placeBefore = (target: DungeonRoom, pageId: string, allowSanctuary: boolean): void => {
    target.requiredPageId = pageId;
    const path = pathFromStart(rooms, startId, target.id).filter((r) => r.id !== target.id);
    // v0.22.3: dos salas pueden pedir la misma hoja; si ya hay una antes de esta, no se repite
    if (startPages.includes(pageId) || path.some((r) => r.keyPageId === pageId)) return;

    if (allowSanctuary) {
      const sanct = Object.values(rooms).find((r) => r.kind === 'SANCTUARY' && !holders.has(r.id));
      if (sanct) {
        sanct.keyPageId = pageId;
        holders.add(sanct.id);
        return;
      }
    }

    const combatOnPath = [...path].reverse().find((r) => r.kind === 'COMBAT' && !holders.has(r.id));
    if (combatOnPath) {
      combatOnPath.rewardChest = { opened: false };
      combatOnPath.keyPageId = pageId;
      holders.add(combatOnPath.id);
      return;
    }

    const chest = Object.values(rooms)
      .filter((r) => r.kind === 'CHEST' && !holders.has(r.id) && r.distanceFromStart <= target.distanceFromStart)
      .sort((a, b) => a.distanceFromStart - b.distanceFromStart)[0];
    if (chest) {
      chest.keyPageId = pageId;
      holders.add(chest.id);
      return;
    }

    startPages.push(pageId);
  };

  for (const pr of puzzleRooms) {
    if (!pr.puzzle) continue;
    placeBefore(pr, KEY_PAGE_FOR_PUZZLE[pr.puzzle.kind], false);
  }
  placeBefore(bossRoom, floorNumber === FINAL_FLOOR ? KEY_PAGE_FINAL : KEY_PAGE_SEALS, true);

  return startPages;
}

function setRoomKind(room: DungeonRoom, kind: RoomKind): void {
  room.kind = kind;
  room.minimapIcon = iconForRoomKind(kind);
  room.cleared =
    kind === 'START' ||
    kind === 'CHEST' ||
    kind === 'PUZZLE' ||
    kind === 'SANCTUARY' ||
    kind === 'SECRET';
}

function tryBuildIsaacTree(
  rng: SeededRng,
  gridSize: number,
  center: number,
  targetCount: number
): Map<string, RawCell> | null {
  const cells = new Map<string, RawCell>();
  const start: RawCell = { gx: center, gy: center, dist: 0 };
  cells.set(coordKey(center, center), start);

  const queue: RawCell[] = [start];
  let safety = 0;

  while (cells.size < targetCount && safety < 400) {
    safety++;
    const current =
      queue.length > 0
        ? queue.shift()!
        : [...cells.values()][rng.int(0, cells.size - 1)];

    const dirs = rng.shuffle(ALL_DIRS);
    for (const dir of dirs) {
      if (cells.size >= targetCount) break;
      const { dx, dy } = DIR_DELTAS[dir];
      const nx = current.gx + dx;
      const ny = current.gy + dy;

      if (nx < 0 || nx >= gridSize || ny < 0 || ny >= gridSize) continue;
      const nk = coordKey(nx, ny);
      if (cells.has(nk)) continue;

      // REGLA DE ORO DE ISAAC: si la celda candidata ya tiene > 1 vecino ocupado, se rechaza.
      // Así nunca se forman cuadrados 2x2 ni ciclos cerrados.
      if (countOccupiedNeighbors(cells, nx, ny) > 1) continue;

      if (rng.next() < 0.55 || queue.length === 0) {
        const added: RawCell = { gx: nx, gy: ny, dist: current.dist + 1 };
        cells.set(nk, added);
        queue.push(added);
      }
    }
  }

  return cells;
}

function buildGuaranteedIsaacTree(
  rng: SeededRng,
  gridSize: number,
  center: number,
  targetCount: number,
  minDeadEnds: number
): Map<string, RawCell> {
  const cells = new Map<string, RawCell>();
  const startKey = coordKey(center, center);
  cells.set(startKey, { gx: center, gy: center, dist: 0 });

  // Paso 1: Espina dorsal de longitud >= 3 hacia una dirección para garantizar Jefe lejano
  const spineDir = rng.pick(ALL_DIRS);
  const { dx: sdx, dy: sdy } = DIR_DELTAS[spineDir];
  for (let step = 1; step <= 3; step++) {
    const gx = center + sdx * step;
    const gy = center + sdy * step;
    cells.set(coordKey(gx, gy), { gx, gy, dist: step });
  }

  // Paso 2: Brotar ramas respetando estrictamente countOccupiedNeighbors === 1
  let guard = 0;
  while ((cells.size < targetCount || getTreeDeadEnds(cells, startKey).length < minDeadEnds) && guard < 600) {
    guard++;
    const existing = rng.shuffle([...cells.values()]);
    let addedOne = false;
    for (const base of existing) {
      for (const dir of rng.shuffle(ALL_DIRS)) {
        const nx = base.gx + DIR_DELTAS[dir].dx;
        const ny = base.gy + DIR_DELTAS[dir].dy;
        if (nx < 0 || nx >= gridSize || ny < 0 || ny >= gridSize) continue;
        const nk = coordKey(nx, ny);
        if (cells.has(nk)) continue;
        if (countOccupiedNeighbors(cells, nx, ny) !== 1) continue;

        cells.set(nk, { gx: nx, gy: ny, dist: base.dist + 1 });
        addedOne = true;
        break;
      }
      if (addedOne) break;
    }
    if (!addedOne) break;
  }

  return cells;
}

function countOccupiedNeighbors(cells: Map<string, RawCell>, gx: number, gy: number): number {
  let count = 0;
  for (const dir of ALL_DIRS) {
    const { dx, dy } = DIR_DELTAS[dir];
    if (cells.has(coordKey(gx + dx, gy + dy))) count++;
  }
  return count;
}

function getTreeDeadEnds(cells: Map<string, RawCell>, startKey: string): RawCell[] {
  const deadEnds: RawCell[] = [];
  for (const [k, cell] of cells.entries()) {
    if (k === startKey) continue;
    if (countOccupiedNeighbors(cells, cell.gx, cell.gy) === 1) {
      deadEnds.push(cell);
    }
  }
  return deadEnds.sort((a, b) => b.dist - a.dist);
}

/**
 * v0.8.5: elige salas XL. Solo salas de combate que no sean callejón (los callejones son
 * jefe, tesoro, acertijo y santuario). Las celdas extra van a huecos vacíos; pueden tocar
 * otras salas; v0.17.0: si es otra sala de combate, ahí se abre una puerta (`connectXlCells`).
 */
function placeXlRooms(
  cells: Map<string, RawCell>,
  startKey: string,
  gridSize: number,
  rng: SeededRng,
  chance: number
): { groups: Map<string, RoomXl>; extraCells: Set<string> } {
  const groups = new Map<string, RoomXl>();
  const extraCells = new Set<string>();
  if (chance <= 0) return { groups, extraCells };

  const candidates = [...cells.entries()]
    .filter(([k, c]) => k !== startKey && countOccupiedNeighbors(cells, c.gx, c.gy) >= 2)
    .map(([, c]) => c);

  const fits = (anchor: RawCell, offsets: CellOffset[]): boolean => {
    const group = new Set(offsets.map((o) => coordKey(anchor.gx + o.dx, anchor.gy + o.dy)));
    for (const o of offsets) {
      if (o.dx === 0 && o.dy === 0) continue;
      const gx = anchor.gx + o.dx;
      const gy = anchor.gy + o.dy;
      if (gx < 0 || gx >= gridSize || gy < 0 || gy >= gridSize) return false;
      const k = coordKey(gx, gy);
      if (cells.has(k) || extraCells.has(k)) return false;
    }
    return true;
  };

  for (const anchor of rng.shuffle(candidates)) {
    if (rng.next() >= chance) continue;
    const shapes = rng.shuffle<XlShape>(['2x1', '1x2', 'L', '2x2']);
    let placed = false;
    for (const shape of shapes) {
      for (const variant of rng.shuffle(XL_SHAPES[shape])) {
        // La ancla puede ser cualquiera de las celdas de la forma
        for (const a of rng.shuffle(variant)) {
          const offsets = variant.map((v) => ({ dx: v.dx - a.dx, dy: v.dy - a.dy }));
          if (!fits(anchor, offsets)) continue;
          groups.set(coordKey(anchor.gx, anchor.gy), { shape, cells: offsets });
          for (const o of offsets) {
            if (o.dx !== 0 || o.dy !== 0) extraCells.add(coordKey(anchor.gx + o.dx, anchor.gy + o.dy));
          }
          placed = true;
          break;
        }
        if (placed) break;
      }
      if (placed) break;
    }
  }
  return { groups, extraCells };
}

/**
 * v0.17.0 (mejoras4): ENTRADAS POR VARIOS LADOS. Cada celda extra de una sala XL que toca otra
 * sala de combate (o la de inicio) abre una puerta hacia ella, así se puede entrar a la XL
 * desde distintas posiciones. Una sola puerta por par de salas, y nunca hacia el jefe, el
 * tesoro, los acertijos, el santuario ni la secreta (siguen siendo callejones).
 * Va después de elegir los tipos de sala: no cambia el jefe, los callejones ni las hojas clave.
 */
function connectXlCells(rooms: Record<string, DungeonRoom>): void {
  const owner = new Map<string, { room: DungeonRoom; dx: number; dy: number }>();
  for (const r of Object.values(rooms)) {
    for (const c of roomCells(r)) owner.set(coordKey(r.gx + c.dx, r.gy + c.dy), { room: r, dx: c.dx, dy: c.dy });
  }
  const opens = (r: DungeonRoom) => r.kind === 'COMBAT' || r.kind === 'START';
  const add = (r: DungeonRoom, dx: number, dy: number, dir: Direction, to: string) => {
    if (dx === 0 && dy === 0) r.doors[dir] = to;
    else (r.cellDoors ??= []).push({ dx, dy, dir, to });
  };
  for (const r of Object.values(rooms)) {
    if (!r.xl || !opens(r)) continue;
    for (const c of roomCells(r)) {
      if (c.dx === 0 && c.dy === 0) continue;
      for (const dir of ALL_DIRS) {
        const info = DIR_DELTAS[dir];
        const nb = owner.get(coordKey(r.gx + c.dx + info.dx, r.gy + c.dy + info.dy));
        if (!nb || nb.room === r || !opens(nb.room)) continue;
        if (roomDoorSlots(r).some((d) => d.to === nb.room.id)) continue;
        if (doorAt(nb.room, nb.dx, nb.dy, info.opp)) continue;
        add(r, c.dx, c.dy, dir, nb.room.id);
        add(nb.room, nb.dx, nb.dy, info.opp, r.id);
      }
    }
  }
}

/**
 * Interior de una sala XL: un molde de combate por celda, unidos. El molde de la celda
 * ancla es el que ya tocaba; las demás celdas sacan el suyo de `rng`. Los moldes dejan
 * libre el centro de cada borde (zona de puertas), así las celdas quedan comunicadas.
 */
function buildXlCombatLayout(
  room: DungeonRoom,
  anchorLayout: CombatRoomTemplate,
  rng: SeededRng,
  floorNumber: number
): CombatRoomTemplate {
  const parts = roomCells(room).map((cell) => {
    const isAnchor = cell.dx === 0 && cell.dy === 0;
    let layout = anchorLayout;
    if (!isAnchor) {
      const extra = buildProceduralCombatLayout(rng.pick(COMBAT_ROOM_TEMPLATES), rng, floorNumber, room.distanceFromStart);
      // Celdas extra: solo criaturillas (lobos y cuervos salen de la ancla) y la mitad de
      // enemigos, sin arbustos, para que una sala XL no dé mucha más experiencia.
      const critters = extra.initialEnemies.filter((e) => isCriaturilla(e.kind));
      layout = {
        ...extra,
        initialEnemies: critters.slice(0, Math.ceil(critters.length / 2)),
        bushes: []
      };
    }
    return { layout, o: cellTileOrigin(room, cell) };
  });
  const shift = <T extends { col: number; row: number }>(key: 'obstacles' | 'hazards' | 'bushes' | 'initialEnemies') =>
    parts.flatMap(({ layout, o }) =>
      (layout[key] as T[]).map((p) => ({ ...p, col: p.col + o.col, row: p.row + o.row }))
    );
  return {
    ...anchorLayout,
    id: `${anchorLayout.id}_xl`,
    name: `${anchorLayout.name} · XL`,
    description: `Sala grande (${room.xl!.shape}). ${anchorLayout.description}`,
    obstacles: shift('obstacles'),
    hazards: shift('hazards'),
    bushes: shift('bushes') as CombatRoomTemplate['bushes'],
    initialEnemies: shift('initialEnemies') as CombatRoomTemplate['initialEnemies']
  };
}

function findSecretRoomCell(
  cells: Map<string, RawCell>,
  rawBossKey: string,
  gridSize: number,
  rng: SeededRng,
  /** v0.8.5: celdas extra de salas XL (no pueden tener puertas). */
  blocked: Set<string> = new Set()
): { gx: number; gy: number; adjCount: number } | null {
  const candidates: { gx: number; gy: number; adjCount: number }[] = [];

  for (let gx = 0; gx < gridSize; gx++) {
    for (let gy = 0; gy < gridSize; gy++) {
      if (cells.has(coordKey(gx, gy)) || blocked.has(coordKey(gx, gy))) continue;

      let adj = 0;
      let touchesBoss = false;
      for (const dir of ALL_DIRS) {
        const nk = coordKey(gx + DIR_DELTAS[dir].dx, gy + DIR_DELTAS[dir].dy);
        if (nk === rawBossKey || blocked.has(nk)) {
          touchesBoss = true;
          break;
        }
        if (cells.has(nk)) adj++;
      }

      if (!touchesBoss && adj >= 2) {
        candidates.push({ gx, gy, adjCount: adj });
      }
    }
  }

  if (candidates.length === 0) return null;

  // Como en Binding of Isaac: priorizar huecos rodeados por 3 o 4 cuartos antes que los de 2
  const maxAdj = Math.max(...candidates.map((c) => c.adjCount));
  const bestTier = candidates.filter((c) => c.adjCount === maxAdj);
  return rng.pick(bestTier);
}

function computeBfsDistances(rooms: Record<string, DungeonRoom>, startId: string): void {
  for (const r of Object.values(rooms)) {
    r.distanceFromStart = 999;
  }
  const start = rooms[startId];
  if (!start) return;
  start.distanceFromStart = 0;

  const queue: DungeonRoom[] = [start];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const { to: nextId } of roomDoorSlots(curr)) {
      if (!rooms[nextId]) continue;
      const nb = rooms[nextId];
      if (nb.distanceFromStart > curr.distanceFromStart + 1) {
        nb.distanceFromStart = curr.distanceFromStart + 1;
        queue.push(nb);
      }
    }
  }
}

export function revealNeighbors(rooms: Record<string, DungeonRoom>, current: DungeonRoom): void {
  current.visited = true;
  current.discovered = true;
  for (const { to: targetId } of roomDoorSlots(current)) {
    if (!rooms[targetId]) continue;
    const nb = rooms[targetId];
    // La Sala Secreta permanece oculta en el minimapa hasta abrir su muro agrietado
    if (nb.kind === 'SECRET' && nb.secretHidden) continue;
    nb.discovered = true;
  }
}

export function revealEntireMap(dungeon: DungeonMap): void {
  for (const r of dungeon.roomList) {
    r.discovered = true;
  }
}
