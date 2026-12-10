import type { DungeonRoom } from '../../rules/dungeonGenerator';
import {
  NODE_LABELS,
  breakStatue,
  insertTablet,
  nazcaStep,
  placePieceOnAltar,
  rotateMirror,
  turnRing,
  validateBeam,
  validateIntihuatana,
  validateBalanzas,
  placePedestalOnBase,
  pressSequentialButton,
  toggleBooleanTorch,
  validateBooleanTorches,
  validatePairsPedestals,
  type ChestTier,
  type PuzzleActionResult,
  type PuzzleKind,
  type PuzzleRoomState
} from '../../rules/puzzleRules';
import { emit } from '../events';
import type { Rect } from '../physics';
import { teleportPlayer, type SimPlayer } from '../player/playerSim';
import type { SimWorld } from '../world';
import {
  ROOM_CENTER_X,
  ROOM_CENTER_Y,
  ROOM_INNER_H,
  ROOM_INNER_W,
  ROOM_INNER_X,
  ROOM_INNER_Y,
  tileToWorld
} from './layout';
import {
  DOOR_SPOTS,
  intiLeverPositions,
  nazcaCellAt,
  nazcaCellCenter,
  pedestalStartSpots,
  roomBeamLayout,
  roomDoorDirs,
  roomNazcaLayout,
  roomNodePositions
} from './puzzleLayout';

/**
 * v0.11.4: LÓGICA DE LAS SALAS DE ACERTIJO (antes dentro de `game/PuzzleRoomSystem.ts`).
 * v0.22.0: salas de 3 a 6 nodos (`sim/room/puzzleLayout.ts`) con los formatos del registro
 * (`rules/puzzles/`). El cofre central hace de altar: con [E] valida Antorchas y Pedestales.
 * Los sonidos, avisos y sacudidas salen como eventos `roomFx`; la vista (`PuzzleRoomSystem`) dibuja
 * leyendo este estado y vuelve a pintar cuando cambia `version`.
 */

export const PROBLEM_PILLAR = { x: ROOM_CENTER_X, y: ROOM_CENTER_Y - 112 };
/** Cuerpo del pilar del problema (sprite 56 × 68, cuerpo 38 × 26 en su base). */
export const PROBLEM_PILLAR_RECT: Rect = { x: PROBLEM_PILLAR.x - 19, y: PROBLEM_PILLAR.y + 2, w: 38, h: 26 };
/** Cuerpo de un pedestal (34 × 34 centrado). */
export const PEDESTAL_SIZE = 34;
/** v0.22.1: cuerpo de una estatua del Altar de Sacrificio (en pie). */
export const STATUE_BODY = { w: 40, h: 30, dy: 6 } as const;
/** Cofre (y altar de validación) en el centro. */
export const PUZZLE_CHEST = { x: ROOM_CENTER_X, y: ROOM_CENTER_Y + 10 };

const PEDESTAL_WALL_PAD = 32;
export const PEDESTAL_MIN_X = ROOM_INNER_X + PEDESTAL_WALL_PAD;
export const PEDESTAL_MAX_X = ROOM_INNER_X + ROOM_INNER_W - PEDESTAL_WALL_PAD;
export const PEDESTAL_MIN_Y = ROOM_INNER_Y + PEDESTAL_WALL_PAD;
export const PEDESTAL_MAX_Y = ROOM_INNER_Y + ROOM_INNER_H - PEDESTAL_WALL_PAD;

/** Distancias de [E] y de pisar. */
export const PUZZLE_REACH = {
  pillar: 76,
  chest: 86,
  node: 74,
  pairsSlot: 84,
  grab: 76,
  stepOn: 36,
  /** v0.22.3: espejo de los Haces de luz y palanca del Intihuatana. */
  mirror: 56,
  lever: 64
} as const;
const STEP_COOLDOWN_MS = 480;

/** Formatos con piezas que se cargan con [E] (pedestales, piezas de las balanzas, tablillas del muro). */
export const CARRY_KINDS: ReadonlySet<PuzzleKind> = new Set<PuzzleKind>(['PEDESTALES', 'BALANZAS', 'MURO']);
/** v0.22.2: dónde quedan las piezas dentro de un altar de las balanzas (hasta 6). */
const ALTAR_SLOTS = [
  { x: -24, y: -14 },
  { x: 24, y: -14 },
  { x: -24, y: 22 },
  { x: 24, y: 22 },
  { x: 0, y: -40 },
  { x: 0, y: 46 }
];

const clamp = (v: number, min: number, max: number) => (v < min ? min : v > max ? max : v);
const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(bx - ax, by - ay);

export type RoomFx =
  | { k: 'sfx'; name: 'puzzleStepOk' | 'puzzleSolved' | 'puzzleFail' }
  | { k: 'toast'; msg: string }
  | { k: 'shake'; ms: number; intensity: number };

export interface SimPedestal {
  id: string;
  x: number;
  y: number;
  /** v0.13.4: quién lo lleva en las manos (cada jugador carga uno a la vez), o null. */
  carriedBy: string | null;
}

/** Lo que pide la vista tras pulsar [E]: leer el problema o abrir el cofre con su calidad. */
export type PuzzleInteractResult = { kind: 'note' } | { kind: 'chest'; tier: ChestTier } | null;

export class PuzzleSim {
  pedestals: SimPedestal[] = [];
  private stepCooldownMs = 0;
  /** Sube con cada cambio que se ve (la vista repinta los nodos y el cofre). */
  version = 0;

  constructor(private readonly world: () => SimWorld) {}

  private fx(fx: RoomFx): void {
    emit(this.world().events, { type: 'roomFx', fx });
  }

  private changed(): void {
    this.version++;
  }

  clear(): void {
    this.pedestals = [];
    this.stepCooldownMs = 0;
    this.changed();
  }

  /** Arma el acertijo de la sala: coloca las piezas que se cargan (en su base, en el suelo o al inicio). */
  build(room: DungeonRoom): void {
    this.clear();
    const puzzle = room.puzzle;
    if (!puzzle || !CARRY_KINDS.has(puzzle.kind)) return;
    const nodes = roomNodePositions(room);
    const starts = pedestalStartSpots(nodes, roomDoorDirs(room), puzzle.pedestals.length);
    puzzle.pedestals.forEach((ps, idx) => {
      if (ps.used) return; // tablilla ya encajada en el muro
      const raw =
        ps.placedOnNode !== null && nodes[ps.placedOnNode]
          ? nodes[ps.placedOnNode]
          : ps.floorX !== undefined && ps.floorY !== undefined
            ? { x: ps.floorX, y: ps.floorY }
            : starts[idx];
      this.pedestals.push({
        id: ps.id,
        x: clamp(raw.x, PEDESTAL_MIN_X, PEDESTAL_MAX_X),
        y: clamp(raw.y, PEDESTAL_MIN_Y, PEDESTAL_MAX_Y),
        carriedBy: null
      });
    });
    if (puzzle.kind === 'BALANZAS') roomNodePositions(room).forEach((_, i) => this.relayoutAltar(room, puzzle, i));
  }

  /** v0.22.2 BALANZAS: acomoda las piezas puestas en el altar `idx`. */
  private relayoutAltar(room: DungeonRoom, puzzle: PuzzleRoomState, idx: number): void {
    const pos = roomNodePositions(room)[idx];
    if (!pos) return;
    puzzle.pedestals
      .filter((q) => q.placedOnNode === idx)
      .forEach((q, k) => {
        const sp = this.pedestals.find((s) => s.id === q.id);
        const off = ALTAR_SLOTS[k % ALTAR_SLOTS.length];
        if (sp && !sp.carriedBy) {
          sp.x = pos.x + off.x;
          sp.y = pos.y + off.y;
        }
      });
  }

  /** Sólidos que frenan al jugador: el pilar del problema y los pedestales que no se cargan. */
  solids(room: DungeonRoom): Rect[] {
    if (!room.puzzle) return [];
    const out: Rect[] = [PROBLEM_PILLAR_RECT];
    if (room.puzzle.kind === 'ALTAR') {
      roomNodePositions(room).forEach((n, i) => {
        if (!room.puzzle!.broken[i]) out.push({ x: n.x - STATUE_BODY.w / 2, y: n.y + STATUE_BODY.dy - STATUE_BODY.h / 2, w: STATUE_BODY.w, h: STATUE_BODY.h });
      });
    }
    const onAltar = new Set(room.puzzle.kind === 'BALANZAS' ? room.puzzle.pedestals.filter((q) => q.placedOnNode !== null).map((q) => q.id) : []);
    for (const p of this.pedestals) {
      if (p.carriedBy || onAltar.has(p.id)) continue;
      out.push({ x: p.x - PEDESTAL_SIZE / 2, y: p.y - PEDESTAL_SIZE / 2, w: PEDESTAL_SIZE, h: PEDESTAL_SIZE });
    }
    return out;
  }

  /** v0.13.4: el pedestal que lleva un jugador, o null. */
  carriedBy(playerId: string): SimPedestal | null {
    return this.pedestals.find((q) => q.carriedBy === playerId) ?? null;
  }

  /** v0.13.4: el jugador suelta lo que cargaba donde está (cae, se va de la partida). */
  dropCarried(room: DungeonRoom | null, playerId: string): void {
    const ped = this.carriedBy(playerId);
    if (!ped) return;
    ped.carriedBy = null;
    ped.x = clamp(ped.x, PEDESTAL_MIN_X, PEDESTAL_MAX_X);
    ped.y = clamp(ped.y, PEDESTAL_MIN_Y, PEDESTAL_MAX_Y);
    const st = room?.puzzle?.pedestals.find((q) => q.id === ped.id);
    if (st) {
      st.floorX = ped.x;
      st.floorY = ped.y;
    }
    this.changed();
  }

  isNearPillar(playerId: string, x: number, y: number): boolean {
    return !this.carriedBy(playerId) && dist(x, y, PROBLEM_PILLAR.x, PROBLEM_PILLAR.y + 12) < PUZZLE_REACH.pillar;
  }

  /** ¿Está junto al cofre (para abrirlo o validar)? */
  isNearChest(x: number, y: number): boolean {
    return dist(x, y, PUZZLE_CHEST.x, PUZZLE_CHEST.y) < PUZZLE_REACH.chest;
  }

  /** Pedestal que se agarraría con [E] desde (x, y), o null. */
  nearestGrabbable(room: DungeonRoom, playerId: string, x: number, y: number): string | null {
    if (this.carriedBy(playerId) || room.puzzle?.solved) return null;
    let best: string | null = null;
    let bestD: number = PUZZLE_REACH.grab;
    for (const p of this.pedestals) {
      if (p.carriedBy) continue;
      const d = dist(x, y, p.x, p.y);
      if (d < bestD) {
        bestD = d;
        best = p.id;
      }
    }
    return best;
  }

  /** Nodo (índice) más cercano a (x, y) dentro de `maxDist`, o null. */
  findNearestNode(room: DungeonRoom, x: number, y: number, maxDist: number): number | null {
    let best: number | null = null;
    let bestD = maxDist;
    roomNodePositions(room).forEach((p, i) => {
      const d = dist(x, y, p.x, p.y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  }

  /**
   * Busca una coordenada interior válida y despejada para soltar un pedestal sin salirse de las
   * paredes ni tapar puertas, el cofre, el pilar u otros pedestales.
   */
  findSafeFloorDropPos(playerX: number, playerY: number, facingAngle: number, ignoreId: string): { x: number; y: number } {
    const doorwaySpots = Object.values(DOOR_SPOTS);
    const cornerPots = [tileToWorld(0, 0), tileToWorld(12, 6)];
    const isSpotValid = (cx: number, cy: number): boolean => {
      if (cx < PEDESTAL_MIN_X || cx > PEDESTAL_MAX_X || cy < PEDESTAL_MIN_Y || cy > PEDESTAL_MAX_Y) return false;
      if (dist(cx, cy, PROBLEM_PILLAR.x, PROBLEM_PILLAR.y + 12) < 54) return false;
      if (dist(cx, cy, ROOM_CENTER_X, ROOM_CENTER_Y + 14) < 76) return false;
      for (const dw of doorwaySpots) if (dist(cx, cy, dw.x, dw.y) < 58) return false;
      for (const pot of cornerPots) if (dist(cx, cy, pot.x, pot.y) < 42) return false;
      for (const other of this.pedestals) {
        if (other.id === ignoreId) continue;
        if (dist(cx, cy, other.x, other.y) < 44) return false;
      }
      return true;
    };
    // Primero delante del personaje (hacia donde mira), alejándose si no cabe; después se
    // prueban ángulos cada vez más girados respecto a esa dirección.
    const angleOffsets = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6].map((k) => (k * Math.PI) / 6);
    for (const off of angleOffsets) {
      for (const radius of [42, 56, 76, 98]) {
        const ang = facingAngle + off;
        const cx = clamp(Math.round(playerX + Math.cos(ang) * radius), PEDESTAL_MIN_X, PEDESTAL_MAX_X);
        const cy = clamp(Math.round(playerY + Math.sin(ang) * radius), PEDESTAL_MIN_Y, PEDESTAL_MAX_Y);
        if (isSpotValid(cx, cy)) return { x: cx, y: cy };
      }
    }
    return {
      x: clamp(ROOM_CENTER_X - 145, PEDESTAL_MIN_X, PEDESTAL_MAX_X),
      y: clamp(ROOM_CENTER_Y - 35, PEDESTAL_MIN_Y, PEDESTAL_MAX_Y)
    };
  }

  /** Aparta al jugador del pedestal recién puesto para que no quede encima. */
  private nudgePlayerClear(p: SimPlayer, px: number, py: number): void {
    const dx = p.body.x - px;
    const dy = p.body.y - py;
    const d = Math.hypot(dx, dy);
    const minClearance = 38;
    if (d >= minClearance) return;
    const fallback = Math.atan2(ROOM_CENTER_Y - py, ROOM_CENTER_X - px);
    const ang = d > 2 ? Math.atan2(dy, dx) : fallback;
    const nx = clamp(px + Math.cos(ang) * minClearance, ROOM_INNER_X + 22, ROOM_INNER_X + ROOM_INNER_W - 22);
    const ny = clamp(py + Math.sin(ang) * minClearance, ROOM_INNER_Y + 22, ROOM_INNER_Y + ROOM_INNER_H - 22);
    teleportPlayer(p, nx, ny);
  }

  /** Sonidos, sacudida y aviso de un resultado de acción. */
  private report(res: PuzzleActionResult, okSfx = true): void {
    if (res.solvedNow) this.fx({ k: 'sfx', name: 'puzzleSolved' });
    else if (res.mistakeNow) {
      this.fx({ k: 'sfx', name: 'puzzleFail' });
      this.fx({ k: 'shake', ms: 160, intensity: 0.008 });
    } else if (okSfx && res.progressText) this.fx({ k: 'sfx', name: 'puzzleStepOk' });
    if (res.progressText) this.fx({ k: 'toast', msg: res.progressText });
    this.changed();
  }

  private triggerSequentialNode(puzzle: PuzzleRoomState, idx: number): void {
    this.report(pressSequentialButton(puzzle, idx));
  }

  private toggleTorch(puzzle: PuzzleRoomState, idx: number): void {
    toggleBooleanTorch(puzzle, idx);
    this.fx({ k: 'sfx', name: 'puzzleStepOk' });
    this.changed();
  }

  /** [E] del jugador `p` mirando hacia `facingAngle`. */
  interact(room: DungeonRoom, p: SimPlayer, facingAngle = Math.PI / 2): PuzzleInteractResult {
    const puzzle = room.puzzle;
    if (!puzzle) return null;
    const { x, y } = p.body;

    // 0. Junto al Pilar del Problema (sin pedestal en las manos): leer el enunciado
    if (this.isNearPillar(p.id, x, y)) {
      this.fx({ k: 'sfx', name: 'puzzleStepOk' });
      return { kind: 'note' };
    }

    // 1. Cofre central desbloqueado: abrirlo
    if (puzzle.solved && !room.chestOpened && this.isNearChest(x, y)) {
      room.chestOpened = true;
      this.fx({ k: 'sfx', name: 'puzzleSolved' });
      this.changed();
      return { kind: 'chest', tier: puzzle.chestTier };
    }
    if (puzzle.solved) return null;

    // 2. Con un pedestal en las manos: encajarlo en una base o soltarlo en el suelo
    const carried = CARRY_KINDS.has(puzzle.kind) ? this.carriedBy(p.id) : null;
    if (carried) {
      this.placeCarried(room, puzzle, p, carried, facingAngle);
      return null;
    }

    // 3. Junto al cofre cerrado: hace de altar de validación
    // v0.22.2: si hay una pieza pegada al jugador (y más cerca que el cofre), [E] la agarra en vez de validar
    const grabFirst = CARRY_KINDS.has(puzzle.kind) ? this.nearestGrabbable(room, p.id, x, y) : null;
    const grabPed = grabFirst ? this.pedestals.find((q) => q.id === grabFirst) : null;
    const pieceCloser = grabPed ? dist(x, y, grabPed.x, grabPed.y) < Math.min(48, dist(x, y, PUZZLE_CHEST.x, PUZZLE_CHEST.y)) : false;
    if (this.isNearChest(x, y) && !pieceCloser) {
      if (puzzle.kind === 'ANTORCHAS') this.report(validateBooleanTorches(puzzle), false);
      else if (puzzle.kind === 'PEDESTALES') this.report(validatePairsPedestals(puzzle), false);
      else if (puzzle.kind === 'BALANZAS') this.report(validateBalanzas(puzzle), false);
      else if (puzzle.kind === 'HACES') this.report(validateBeam(puzzle), false);
      else if (puzzle.kind === 'INTIHUATANA') this.report(validateIntihuatana(puzzle), false);
      else if (puzzle.kind === 'MURO') this.fx({ k: 'toast', msg: 'El cofre se abrirá cuando completes la inscripción del pilar con las tablillas.' });
      else if (puzzle.kind === 'ALTAR') this.fx({ k: 'toast', msg: 'El cofre se abrirá cuando rompas con tu arma las estatuas que no cumplen la regla.' });
      else if (puzzle.kind === 'NAZCA') this.fx({ k: 'toast', msg: 'El cofre se abrirá cuando traces la línea de la S a la E en el tablero.' });
      else this.fx({ k: 'toast', msg: 'El cofre se abrirá cuando pulses los interruptores en el orden correcto.' });
      return null;
    }

    // 4. Lógica por formato
    if (puzzle.kind === 'INTERRUPTORES') {
      const idx = this.findNearestNode(room, x, y, PUZZLE_REACH.node);
      if (idx !== null) this.triggerSequentialNode(puzzle, idx);
      return null;
    }
    if (puzzle.kind === 'ANTORCHAS') {
      const idx = this.findNearestNode(room, x, y, PUZZLE_REACH.node);
      if (idx !== null) this.toggleTorch(puzzle, idx);
      return null;
    }
    if (puzzle.kind === 'HACES') {
      const cell = this.nearestMirror(room, x, y, PUZZLE_REACH.mirror);
      if (cell !== null) this.turnMirror(puzzle, cell);
      return null;
    }
    if (puzzle.kind === 'INTIHUATANA') {
      const lever = this.nearestLever(puzzle, x, y, PUZZLE_REACH.lever);
      if (lever !== null) this.pullLever(puzzle, lever, x);
      return null;
    }
    if (puzzle.kind === 'ALTAR') {
      if (this.findNearestNode(room, x, y, PUZZLE_REACH.node) !== null) this.fx({ k: 'toast', msg: 'Las estatuas se rompen con tu arma (clic), no con [E].' });
      return null;
    }
    if (!CARRY_KINDS.has(puzzle.kind)) return null;
    // PEDESTALES, BALANZAS y MURO: agarrar la pieza más cercana
    const grab = this.nearestGrabbable(room, p.id, x, y);
    if (grab) {
      this.pedestals.find((q) => q.id === grab)!.carriedBy = p.id;
      if (puzzle.kind === 'PEDESTALES') placePedestalOnBase(puzzle, grab, null);
      if (puzzle.kind === 'BALANZAS') {
        const from = puzzle.pedestals.find((q) => q.id === grab)?.placedOnNode ?? null;
        placePieceOnAltar(puzzle, grab, null);
        if (from !== null) this.relayoutAltar(room, puzzle, from);
      }
      this.fx({ k: 'sfx', name: 'puzzleStepOk' });
      const msg =
        puzzle.kind === 'MURO'
          ? 'Tablilla agarrada — Llévala al pilar y pulsa [E] para encajarla.'
          : puzzle.kind === 'BALANZAS'
            ? 'Reliquia agarrada — Llévala a un altar y pulsa [E] para dejarla.'
            : 'Pilar agarrado — Acércate a una base y pulsa [E] para encajarlo.';
      this.fx({ k: 'toast', msg });
      this.changed();
    }
    return null;
  }

  private placeCarried(room: DungeonRoom, puzzle: PuzzleRoomState, p: SimPlayer, ped: SimPedestal, facingAngle: number): void {
    const st = puzzle.pedestals.find((q) => q.id === ped.id);
    if (!st) {
      ped.carriedBy = null;
      return;
    }
    const { x, y } = p.body;
    // v0.22.2 MURO: junto al pilar, la tablilla se encaja en el primer hueco libre
    if (puzzle.kind === 'MURO' && dist(x, y, PROBLEM_PILLAR.x, PROBLEM_PILLAR.y + 12) < PUZZLE_REACH.pillar + 10) {
      const res = insertTablet(puzzle, ped.id);
      if (res.accepted) {
        ped.carriedBy = null;
        this.pedestals = this.pedestals.filter((q) => q.id !== ped.id);
        this.report(res);
        return;
      }
      this.report(res);
      // La que no va cae al suelo junto al pilar
    }
    const idx = puzzle.kind === 'MURO' ? null : this.findNearestNode(room, x, y, PUZZLE_REACH.pairsSlot);
    if (idx !== null && puzzle.kind === 'BALANZAS') {
      ped.carriedBy = null;
      st.floorX = undefined;
      st.floorY = undefined;
      placePieceOnAltar(puzzle, ped.id, idx);
      this.relayoutAltar(room, puzzle, idx);
      const pos = roomNodePositions(room)[idx];
      this.nudgePlayerClear(p, pos.x, pos.y + 40);
      this.fx({ k: 'sfx', name: 'puzzleStepOk' });
      this.fx({ k: 'toast', msg: `${st.relicName} en el altar ${puzzle.nodes[idx].name}. Valida en el cofre [E] cuando termines.` });
      this.changed();
      return;
    }
    if (idx !== null) {
      const label = NODE_LABELS[idx];
      if (puzzle.pedestals.some((o) => o.id !== ped.id && o.placedOnNode === idx)) {
        this.fx({ k: 'sfx', name: 'puzzleFail' });
        this.fx({ k: 'toast', msg: `La Base ${label} ya tiene otro pilar. Retíralo antes o suéltalo fuera.` });
        return;
      }
      ped.carriedBy = null;
      const pos = roomNodePositions(room)[idx];
      ped.x = pos.x;
      ped.y = pos.y;
      st.floorX = undefined;
      st.floorY = undefined;
      this.nudgePlayerClear(p, pos.x, pos.y);
      const snap = placePedestalOnBase(puzzle, ped.id, idx);
      this.fx({ k: 'sfx', name: 'puzzleStepOk' });
      if (snap.solvedNow) {
        this.fx({ k: 'sfx', name: 'puzzleSolved' });
        this.fx({ k: 'toast', msg: '¡Todas las reliquias están en su base! Abre el cofre [E].' });
      } else {
        this.fx({ k: 'toast', msg: snap.allPlaced ? `Pilar colocado en Base ${label}. Valida en el cofre [E].` : `Pilar colocado en Base ${label}.` });
      }
      this.changed();
      return;
    }
    // Soltar sobre el suelo caminable
    ped.carriedBy = null;
    const drop = this.findSafeFloorDropPos(x, y, facingAngle, ped.id);
    ped.x = drop.x;
    ped.y = drop.y;
    st.floorX = drop.x;
    st.floorY = drop.y;
    this.nudgePlayerClear(p, drop.x, drop.y);
    if (puzzle.kind === 'PEDESTALES') placePedestalOnBase(puzzle, ped.id, null);
    this.fx({ k: 'sfx', name: 'puzzleStepOk' });
    this.fx({ k: 'toast', msg: puzzle.kind === 'MURO' ? 'Tablilla en el suelo.' : 'Pieza soltada en el suelo.' });
    this.changed();
  }

  /** v0.22.3 HACES: espejo (índice de celda) más cercano a (x, y) dentro de `maxDist`, o null. */
  nearestMirror(room: DungeonRoom, x: number, y: number, maxDist: number): number | null {
    const layout = roomBeamLayout(room);
    const b = room.puzzle?.beam;
    if (!layout || !b) return null;
    let best: number | null = null;
    let bestD = maxDist;
    b.cells.forEach((c, i) => {
      if (c.t !== 'mirror') return;
      const p = nazcaCellCenter(layout, i);
      const d = dist(x, y, p.x, p.y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  }

  private turnMirror(puzzle: PuzzleRoomState, cell: number): void {
    if (!rotateMirror(puzzle, cell)) return;
    this.fx({ k: 'sfx', name: 'puzzleStepOk' });
    this.changed();
  }

  /** v0.22.3 INTIHUATANA: palanca (índice de anillo) más cercana a (x, y) dentro de `maxDist`, o null. */
  nearestLever(puzzle: PuzzleRoomState, x: number, y: number, maxDist: number): number | null {
    if (!puzzle.rings) return null;
    let best: number | null = null;
    let bestD = maxDist;
    intiLeverPositions(puzzle.rings.length).forEach((p, i) => {
      const d = dist(x, y, p.x, p.y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  }

  /** Mueve la palanca `ring` desde `fromX`: desde su mitad izquierda gira −1; desde la derecha, +1. */
  private pullLever(puzzle: PuzzleRoomState, ring: number, fromX: number): void {
    const lever = intiLeverPositions(puzzle.rings?.length ?? 0)[ring];
    if (!lever) return;
    const delta: -1 | 1 = fromX < lever.x ? -1 : 1;
    if (!turnRing(puzzle, ring, delta)) return;
    this.fx({ k: 'sfx', name: 'puzzleStepOk' });
    this.changed();
  }

  /**
   * Golpe de arma en (x, y): pulsa interruptores, prende antorchas, rompe estatuas, gira espejos o
   * mueve palancas. `from` es dónde está quien golpea (decide el lado de la palanca). true si tocó algo.
   */
  swordHit(room: DungeonRoom, x: number, y: number, radius: number, from?: { x: number; y: number }): boolean {
    const puzzle = room.puzzle;
    if (!puzzle || puzzle.solved) return false;
    if (puzzle.kind === 'ALTAR') return this.hitStatue(room, puzzle, x, y, radius);
    if (puzzle.kind === 'HACES') {
      const cell = this.nearestMirror(room, x, y, radius + 16);
      if (cell === null) return false;
      this.turnMirror(puzzle, cell);
      return true;
    }
    if (puzzle.kind === 'INTIHUATANA') {
      const lever = this.nearestLever(puzzle, x, y, radius + 20);
      if (lever === null) return false;
      this.pullLever(puzzle, lever, from?.x ?? x);
      return true;
    }
    if (puzzle.kind !== 'INTERRUPTORES' && puzzle.kind !== 'ANTORCHAS') return false;
    const idx = this.findNearestNode(room, x, y, radius + 20);
    if (idx === null) return false;
    if (puzzle.kind === 'INTERRUPTORES') this.triggerSequentialNode(puzzle, idx);
    else this.toggleTorch(puzzle, idx);
    return true;
  }

  /** v0.22.1 ALTAR: rompe la estatua en pie más cercana al golpe. */
  private hitStatue(room: DungeonRoom, puzzle: PuzzleRoomState, x: number, y: number, radius: number): boolean {
    let best = -1;
    let bestD = radius + 24;
    roomNodePositions(room).forEach((p, i) => {
      if (puzzle.broken[i]) return;
      const d = dist(x, y, p.x, p.y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    if (best < 0) return false;
    const res = breakStatue(puzzle, best);
    if (!res.brokeNow) return false;
    this.fx({ k: 'shake', ms: 90, intensity: 0.004 });
    this.report(res);
    return true;
  }

  /** v0.22.1 NAZCA: la baldosa que pisa `p`. */
  private stepNazca(room: DungeonRoom, puzzle: PuzzleRoomState, p: SimPlayer): void {
    const layout = roomNazcaLayout(room);
    if (!layout) return;
    const at = nazcaCellAt(layout, p.body.x, p.body.y);
    if (at === 'edge') return;
    const res = nazcaStep(puzzle, p.id, at);
    switch (res.kind) {
      case 'none':
        return;
      case 'start':
        this.fx({ k: 'sfx', name: 'puzzleStepOk' });
        this.fx({ k: 'toast', msg: 'La estela se enciende: traza tu línea hasta la E.' });
        break;
      case 'advance':
        break;
      case 'solved':
        this.fx({ k: 'sfx', name: 'puzzleSolved' });
        this.fx({ k: 'toast', msg: '¡Las líneas brillan! Cofre desbloqueado.' });
        break;
      case 'cancel':
        this.fx({ k: 'toast', msg: res.reason });
        break;
      case 'mistake':
        this.fx({ k: 'sfx', name: 'puzzleFail' });
        this.fx({ k: 'shake', ms: 160, intensity: 0.008 });
        this.fx({ k: 'toast', msg: `${res.reason} Vuelve a la S. Cofre: ${puzzle.chestTier}` });
        break;
    }
    this.changed();
  }

  /** v0.13.4: el tiempo del acertijo corre una vez por paso (no una vez por jugador). */
  tick(dtMs: number): void {
    if (this.stepCooldownMs > 0) this.stepCooldownMs -= dtMs;
  }

  /**
   * Un paso de un jugador: pisar interruptores, llevar su pedestal y mantenerlos dentro.
   * v0.13.4: cualquiera pisa, empuja o carga; cada uno lleva el suyo.
   */
  step(room: DungeonRoom, p: SimPlayer, _dtMs?: number): void {
    const puzzle = room.puzzle;
    if (!puzzle) return;

    // Los interruptores también se activan pisándolos
    if (puzzle.kind === 'INTERRUPTORES' && !puzzle.solved && this.stepCooldownMs <= 0) {
      const stepped = this.findNearestNode(room, p.body.x, p.body.y, PUZZLE_REACH.stepOn);
      if (stepped !== null && !puzzle.pressedSequence.includes(stepped)) {
        this.stepCooldownMs = STEP_COOLDOWN_MS;
        this.triggerSequentialNode(puzzle, stepped);
      }
    }

    if (puzzle.kind === 'NAZCA' && !puzzle.solved) this.stepNazca(room, puzzle, p);

    if (!CARRY_KINDS.has(puzzle.kind)) return;
    for (const ped of this.pedestals) {
      if (ped.carriedBy === p.id) {
        ped.x = clamp(p.body.x, PEDESTAL_MIN_X, PEDESTAL_MAX_X);
        ped.y = clamp(p.body.y - 34, PEDESTAL_MIN_Y - 12, PEDESTAL_MAX_Y);
      } else if (!ped.carriedBy) {
        ped.x = clamp(ped.x, PEDESTAL_MIN_X, PEDESTAL_MAX_X);
        ped.y = clamp(ped.y, PEDESTAL_MIN_Y, PEDESTAL_MAX_Y);
      }
    }
  }
}
