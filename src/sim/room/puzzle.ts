import { ROMAN_SLOTS, type RomanSlot } from '../../data/codexData';
import type { DungeonRoom } from '../../rules/dungeonGenerator';
import {
  placePedestalOnBase,
  pressSequentialButton,
  toggleBooleanTorch,
  validateBooleanTorches,
  validatePairsPedestals,
  type ChestTier,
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
  getRomanSlotWorldPos,
  tileToWorld
} from './layout';

/**
 * v0.11.4: LÓGICA DE LAS SALAS DE ACERTIJO (antes dentro de `game/PuzzleRoomSystem.ts`).
 * Pilar del problema, botones (SECUENCIAL), antorchas (BOOLEANO) y pedestales que se cargan y
 * encajan (PARES). Los sonidos, avisos y sacudidas salen como eventos `roomFx`; la vista
 * (`PuzzleRoomSystem`) dibuja leyendo este estado y vuelve a pintar cuando cambia `version`.
 */

export const PROBLEM_PILLAR = { x: ROOM_CENTER_X, y: ROOM_CENTER_Y - 112 };
/** Cuerpo del pilar del problema (sprite 56 × 68, cuerpo 38 × 26 en su base). */
export const PROBLEM_PILLAR_RECT: Rect = { x: PROBLEM_PILLAR.x - 19, y: PROBLEM_PILLAR.y + 2, w: 38, h: 26 };
/** Cuerpo de un pedestal (34 × 34 centrado). */
export const PEDESTAL_SIZE = 34;

const PEDESTAL_WALL_PAD = 32;
export const PEDESTAL_MIN_X = ROOM_INNER_X + PEDESTAL_WALL_PAD;
export const PEDESTAL_MAX_X = ROOM_INNER_X + ROOM_INNER_W - PEDESTAL_WALL_PAD;
export const PEDESTAL_MIN_Y = ROOM_INNER_Y + PEDESTAL_WALL_PAD;
export const PEDESTAL_MAX_Y = ROOM_INNER_Y + ROOM_INNER_H - PEDESTAL_WALL_PAD;

/** Distancias de [E] y de pisar (las de siempre). */
export const PUZZLE_REACH = {
  pillar: 76,
  chest: 86,
  sequentialSlot: 72,
  booleanSlot: 76,
  booleanAltar: 95,
  pairsSlot: 84,
  pairsAltar: 68,
  grab: 76,
  stepOn: 36
} as const;
const STEP_COOLDOWN_MS = 480;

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
  /** Sube con cada cambio que se ve (la vista repinta las bases y el cofre). */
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

  /** Arma el acertijo de la sala: en PARES coloca los pedestales (en su base, en el suelo o al inicio). */
  build(room: DungeonRoom): void {
    this.clear();
    const puzzle = room.puzzle;
    if (!puzzle || puzzle.kind !== 'PARES') return;
    const startOffsets = [
      { x: ROOM_CENTER_X - 145, y: ROOM_CENTER_Y - 35 },
      { x: ROOM_CENTER_X + 145, y: ROOM_CENTER_Y - 35 },
      { x: ROOM_CENTER_X - 145, y: ROOM_CENTER_Y + 55 },
      { x: ROOM_CENTER_X + 145, y: ROOM_CENTER_Y + 55 }
    ];
    puzzle.pedestals.forEach((ps, idx) => {
      const raw = ps.placedOnSlot
        ? getRomanSlotWorldPos(ps.placedOnSlot)
        : ps.floorX !== undefined && ps.floorY !== undefined
          ? { x: ps.floorX, y: ps.floorY }
          : startOffsets[idx];
      this.pedestals.push({
        id: ps.id,
        x: clamp(raw.x, PEDESTAL_MIN_X, PEDESTAL_MAX_X),
        y: clamp(raw.y, PEDESTAL_MIN_Y, PEDESTAL_MAX_Y),
        carriedBy: null
      });
    });
  }

  /** Sólidos que frenan al jugador: el pilar del problema y los pedestales que no se cargan. */
  solids(room: DungeonRoom): Rect[] {
    if (!room.puzzle) return [];
    const out: Rect[] = [PROBLEM_PILLAR_RECT];
    for (const p of this.pedestals) {
      if (p.carriedBy) continue;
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

  findNearestSlot(x: number, y: number, maxDist: number): RomanSlot | null {
    let best: RomanSlot | null = null;
    let bestD = maxDist;
    for (const slot of ROMAN_SLOTS) {
      const p = getRomanSlotWorldPos(slot);
      const d = dist(x, y, p.x, p.y);
      if (d < bestD) {
        bestD = d;
        best = slot;
      }
    }
    return best;
  }

  /**
   * Busca una coordenada interior válida y despejada para soltar un pedestal sin salirse de las
   * paredes ni tapar puertas, el cofre, el pilar u otros pedestales.
   */
  findSafeFloorDropPos(playerX: number, playerY: number, facingAngle: number, ignoreId: string): { x: number; y: number } {
    const doorwaySpots = [
      { x: ROOM_CENTER_X, y: ROOM_INNER_Y + 28 },
      { x: ROOM_CENTER_X, y: ROOM_INNER_Y + ROOM_INNER_H - 28 },
      { x: ROOM_INNER_X + 28, y: ROOM_CENTER_Y },
      { x: ROOM_INNER_X + ROOM_INNER_W - 28, y: ROOM_CENTER_Y }
    ];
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

  private triggerSequentialSlot(puzzle: PuzzleRoomState, slot: RomanSlot): void {
    const res = pressSequentialButton(puzzle, slot);
    if (res.solvedNow) this.fx({ k: 'sfx', name: 'puzzleSolved' });
    else if (res.mistakeNow) {
      this.fx({ k: 'sfx', name: 'puzzleFail' });
      this.fx({ k: 'shake', ms: 160, intensity: 0.008 });
    } else if (res.progressText) this.fx({ k: 'sfx', name: 'puzzleStepOk' });
    if (res.progressText) this.fx({ k: 'toast', msg: res.progressText });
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
    if (puzzle.solved && !room.chestOpened && dist(x, y, ROOM_CENTER_X, ROOM_CENTER_Y + 10) < PUZZLE_REACH.chest) {
      room.chestOpened = true;
      this.fx({ k: 'sfx', name: 'puzzleSolved' });
      this.changed();
      return { kind: 'chest', tier: puzzle.chestTier };
    }

    // 2. Lógica por tipo de acertijo
    if (puzzle.kind === 'SECUENCIAL' && !puzzle.solved) {
      const slot = this.findNearestSlot(x, y, PUZZLE_REACH.sequentialSlot);
      if (slot) this.triggerSequentialSlot(puzzle, slot);
      return null;
    }

    if (puzzle.kind === 'BOOLEANO' && !puzzle.solved) {
      const slot = this.findNearestSlot(x, y, PUZZLE_REACH.booleanSlot);
      if (slot) {
        toggleBooleanTorch(puzzle, slot);
        this.fx({ k: 'sfx', name: 'puzzleStepOk' });
        this.changed();
        return null;
      }
      if (dist(x, y, ROOM_CENTER_X, ROOM_CENTER_Y + 72) < PUZZLE_REACH.booleanAltar) {
        const res = validateBooleanTorches(puzzle);
        if (res.solvedNow) this.fx({ k: 'sfx', name: 'puzzleSolved' });
        else if (res.mistakeNow) {
          this.fx({ k: 'sfx', name: 'puzzleFail' });
          this.fx({ k: 'shake', ms: 160, intensity: 0.008 });
        }
        this.fx({ k: 'toast', msg: res.progressText });
        this.changed();
      }
      return null;
    }

    if (puzzle.kind === 'PARES' && !puzzle.solved) {
      // Con un pedestal en las manos: encajarlo en una base I..IV o soltarlo en el suelo
      const carried = this.carriedBy(p.id);
      if (carried) {
        const ped = carried;
        const st = puzzle.pedestals.find((q) => q.id === ped.id);
        if (!st) {
          ped.carriedBy = null;
          return null;
        }
        const slot = this.findNearestSlot(x, y, PUZZLE_REACH.pairsSlot);
        if (slot) {
          if (puzzle.pedestals.some((o) => o.id !== ped.id && o.placedOnSlot === slot)) {
            this.fx({ k: 'sfx', name: 'puzzleFail' });
            this.fx({ k: 'toast', msg: `La Base ${slot} ya tiene otro pilar. Retíralo antes o suéltalo fuera.` });
            return null;
          }
          ped.carriedBy = null;
          const pos = getRomanSlotWorldPos(slot);
          ped.x = pos.x;
          ped.y = pos.y;
          st.floorX = undefined;
          st.floorY = undefined;
          this.nudgePlayerClear(p, pos.x, pos.y);
          const snap = placePedestalOnBase(puzzle, ped.id, slot);
          this.fx({ k: 'sfx', name: 'puzzleStepOk' });
          if (snap.solvedNow) {
            this.fx({ k: 'sfx', name: 'puzzleSolved' });
            this.fx({ k: 'toast', msg: '¡Los 4 pilares están en sus bases correctas! Abre el cofre [E].' });
          } else {
            this.fx({ k: 'toast', msg: `Pilar colocado en Base ${slot}.` });
          }
          this.changed();
          return null;
        }
        // Soltar sobre el suelo caminable
        ped.carriedBy = null;
        const drop = this.findSafeFloorDropPos(x, y, facingAngle, ped.id);
        ped.x = drop.x;
        ped.y = drop.y;
        st.floorX = drop.x;
        st.floorY = drop.y;
        this.nudgePlayerClear(p, drop.x, drop.y);
        placePedestalOnBase(puzzle, ped.id, null);
        this.fx({ k: 'sfx', name: 'puzzleStepOk' });
        this.fx({ k: 'toast', msg: 'Pilar soltado en el suelo.' });
        this.changed();
        return null;
      }

      // Junto al altar: validar
      if (dist(x, y, ROOM_CENTER_X, ROOM_CENTER_Y + 86) < PUZZLE_REACH.pairsAltar) {
        const res = validatePairsPedestals(puzzle);
        if (res.solvedNow) this.fx({ k: 'sfx', name: 'puzzleSolved' });
        else if (res.mistakeNow) {
          this.fx({ k: 'sfx', name: 'puzzleFail' });
          this.fx({ k: 'shake', ms: 160, intensity: 0.008 });
        }
        this.fx({ k: 'toast', msg: res.progressText });
        this.changed();
        return null;
      }

      // Junto a un pedestal: agarrarlo
      const grab = this.nearestGrabbable(room, p.id, x, y);
      if (grab) {
        this.pedestals.find((q) => q.id === grab)!.carriedBy = p.id;
        placePedestalOnBase(puzzle, grab, null);
        this.fx({ k: 'sfx', name: 'puzzleStepOk' });
        this.fx({ k: 'toast', msg: 'Pilar agarrado — Acércate a una base (I, II, III, IV) y pulsa [E] para soltarlo.' });
        this.changed();
      }
    }
    return null;
  }

  /** Golpe de espada o bala en (x, y): pulsa botones o prende antorchas. true si tocó una base. */
  swordHit(room: DungeonRoom, x: number, y: number, radius: number): boolean {
    const puzzle = room.puzzle;
    if (!puzzle || puzzle.solved) return false;
    const slot = this.findNearestSlot(x, y, radius + 20);
    if (!slot) return false;
    if (puzzle.kind === 'SECUENCIAL') this.triggerSequentialSlot(puzzle, slot);
    else if (puzzle.kind === 'BOOLEANO') {
      toggleBooleanTorch(puzzle, slot);
      this.fx({ k: 'sfx', name: 'puzzleStepOk' });
      this.changed();
    }
    return true;
  }

  /** v0.13.4: el tiempo del acertijo corre una vez por paso (no una vez por jugador). */
  tick(dtMs: number): void {
    if (this.stepCooldownMs > 0) this.stepCooldownMs -= dtMs;
  }

  /**
   * Un paso de un jugador: pisar botones (SECUENCIAL), llevar su pedestal y mantenerlos dentro.
   * v0.13.4: cualquiera pisa, empuja o carga; cada uno lleva el suyo.
   */
  step(room: DungeonRoom, p: SimPlayer, _dtMs?: number): void {
    const puzzle = room.puzzle;
    if (!puzzle) return;

    // En SECUENCIAL también se activa pisando el botón
    if (puzzle.kind === 'SECUENCIAL' && !puzzle.solved && this.stepCooldownMs <= 0) {
      const stepped = this.findNearestSlot(p.body.x, p.body.y, PUZZLE_REACH.stepOn);
      if (stepped && !puzzle.pressedSequence.includes(stepped)) {
        this.stepCooldownMs = STEP_COOLDOWN_MS;
        this.triggerSequentialSlot(puzzle, stepped);
      }
    }

    if (puzzle.kind !== 'PARES') return;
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
