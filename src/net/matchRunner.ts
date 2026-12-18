import type { ClassId } from '../data/classCatalog';
import { matchContentFrom, type RawMatchContent } from '../data/codexContent';
import type { EquipSlot } from '../data/balanceConfig';
import { ROTATION_BOSS_IDS, type BossArchetypeId, type MapSizePreset } from '../rules/dungeonGenerator';
import { ALL_PUZZLE_KINDS, type PuzzleKind } from '../rules/puzzleRules';
import { BTN, emptyCommand, type PlayerCommand } from '../sim/commands';
import type { SimEvent } from '../sim/events';
import { addMatchPlayer, applyMatchAction, createMatch, removeMatchPlayer, type MatchCronica, type SimMatch } from '../sim/match';
import { SIZE_PRESETS, applyDebugOp, type DebugOp } from '../sim/run/debug';
import type { ActionResult, RunAction } from '../sim/run/actions';
import { createFlow, enterCamp, stepMatchFlow, type MatchFlow } from '../sim/run/matchFlow';
import { SIM_STEPS_PER_TICK } from './tickRate';
import { SnapshotWriter, type MatchSnapshot } from './replica';

export { SIM_STEPS_PER_TICK };

/**
 * v0.12.4: UNA PARTIDA EN EL SERVIDOR. Corre la `SimMatch` con su flujo (campamento, salas,
 * pisos) con los comandos que manda el jugador, y arma lo que se le envía: los eventos de cada
 * tick y una foto del estado (snapshot) para dibujar.
 *
 * El servidor hace un tick a 30 Hz (v0.15.0; antes 20); cada tick da 2 pasos de la simulación a
 * 60 Hz (`SIM_STEPS_PER_TICK`), el mismo paso que el navegador (así la predicción de la 0.12.6
 * coincide con el servidor).
 *
 * v0.13.1 (cooperativo): juegan todos los de la sala, cada uno con su clase y su cola de
 * comandos. Con un solo jugador, un menú abierto pausa la partida; con varios, no.
 */
/**
 * Comandos en espera como máximo (si llegan más, se descartan los más viejos: menos retraso).
 * v0.12.8: 6 (dos ticks, ~100 ms) en vez de 12; lo apretado en los descartados pasa al siguiente.
 * v0.14.6: un tick (3 a 20 ticks/s, ~50 ms). Tras un tirón de la red, el retraso vuelve antes a lo normal.
 * v0.15.0: sigue siendo un tick (2 a 30 ticks/s, ~33 ms). Si quedara en 3, el tercero se quedaría
 * esperando para siempre: cada comando llegaría un paso (~17 ms) más tarde.
 */
export const MAX_QUEUED_COMMANDS = SIM_STEPS_PER_TICK;

const EQUIP_SLOTS: readonly EquipSlot[] = ['sword', 'armor', 'shield'];

export interface MatchRunnerOpts {
  seed: string;
  /** Clase del primer jugador (si no se dan `players`). */
  classId: ClassId;
  /** El primer jugador (el anfitrión de la sala). */
  playerId: string;
  /** v0.13.1: todos los jugadores, en orden (el primero es el anfitrión). */
  players?: readonly { id: string; classId: ClassId }[];
  /** v0.12.6: temas de la Crónica del alumno (sin ellos: los del invitado). */
  cronica?: MatchCronica;
  /** v0.25.3: fichas de la clase del anfitrión, tal como las da la base (se validan aquí). */
  content?: RawMatchContent | null;
}

/** Lo que el servidor lleva de los comandos de cada jugador. */
interface CommandQueue {
  queue: PlayerCommand[];
  /** El último comando aplicado (se repite sin botones si no llega otro). */
  last: PlayerCommand;
  lastQueuedSeq: number;
}

export class MatchRunner {
  readonly match: SimMatch;
  readonly flow: MatchFlow = createFlow();
  /** El primer jugador (el anfitrión). */
  readonly playerId: string;
  private readonly queues = new Map<string, CommandQueue>();
  /** Eventos que quedaron del arranque (llegada al campamento): salen en el primer tick. */
  private pending: SimEvent[] = [];
  private readonly writer = new SnapshotWriter();
  /** v0.12.8: lo que tardó su último tick en el servidor (ms, promedio suave): la carga de la partida. */
  tickMs = 0;
  /** v0.12.8: el jugador se desconectó (recargó la página): la partida espera a que vuelva. */
  paused = false;

  constructor(opts: MatchRunnerOpts) {
    const players = opts.players?.length ? opts.players : [{ id: opts.playerId, classId: opts.classId }];
    this.playerId = players[0].id;
    this.match = createMatch({ seed: opts.seed, classId: players[0].classId, cronica: opts.cronica, content: matchContentFrom(opts.content) });
    for (const p of players) {
      addMatchPlayer(this.match, p.id, undefined, undefined, p.classId);
      this.queues.set(p.id, { queue: [], last: emptyCommand(0), lastQueuedSeq: 0 });
    }
    enterCamp(this.match);
    this.pending = this.match.world.events;
    this.match.world.events = [];
  }

  get over(): boolean {
    return this.flow.over;
  }

  /** ¿Juega en esta partida? */
  has(playerId: string): boolean {
    return this.queues.has(playerId);
  }

  /** ¿Juega solo? (entonces los menús pausan la partida) */
  get solo(): boolean {
    return this.match.players.length === 1;
  }

  /** Comandos de un jugador (los de quien no juega se ignoran; los repetidos o viejos también). */
  pushCommands(playerId: string, cmds: readonly PlayerCommand[]): void {
    const q = this.queues.get(playerId);
    if (!q) return;
    for (const c of cmds) {
      if (c.seq <= q.lastQueuedSeq) continue;
      q.lastQueuedSeq = c.seq;
      q.queue.push(c);
    }
    while (q.queue.length > MAX_QUEUED_COMMANDS) {
      // Se descarta el más viejo, pero sus clics y teclas apretadas no se pierden
      const old = q.queue.shift()!;
      const next = q.queue[0];
      q.queue[0] = { ...next, pressed: next.pressed | old.pressed, released: next.released | old.released };
    }
  }

  /**
   * v0.13.1: se cortó la conexión de un jugador. Solo: la partida espera en pausa. En grupo,
   * la partida sigue y su héroe se queda quieto (suelta lo que tenía apretado).
   */
  disconnected(playerId: string): void {
    const q = this.queues.get(playerId);
    if (!q) return;
    if (this.solo) this.paused = true;
    q.queue.length = 0;
    q.last = { ...emptyCommand(q.last.seq), aim: q.last.aim };
    // v0.13.5: en grupo su héroe queda fuera del juego mientras se le espera (nadie lo ataca)
    const p = this.heroOf(playerId);
    if (p && !this.solo) p.away = true;
  }

  /** Volvió (recargó la página): sigue, y su próxima foto va completa. */
  reconnected(playerId: string): void {
    const q = this.queues.get(playerId);
    if (!q) return;
    // v0.19.1: la página recargada numera sus comandos otra vez desde 1; con el número viejo
    // el servidor los tomaba por repetidos y el héroe no respondía hasta alcanzarlo
    q.lastQueuedSeq = 0;
    q.queue.length = 0;
    this.paused = false;
    const p = this.heroOf(playerId);
    if (p) p.away = false;
    this.writer.requestFull();
  }

  /**
   * v0.13.5: se fue de la partida (salió de la sala o no volvió a tiempo): su héroe sale y el
   * grupo sigue. Al último no se le quita: la sala se cierra sin nadie.
   */
  removePlayer(playerId: string): boolean {
    if (!this.queues.has(playerId) || !removeMatchPlayer(this.match, playerId)) return false;
    this.queues.delete(playerId);
    this.pending.push(...this.match.world.events);
    this.match.world.events = [];
    this.writer.requestFull();
    return true;
  }

  private heroOf(playerId: string) {
    return this.match.players.find((p) => p.id === playerId) ?? null;
  }

  /** Acción de menú o consumible (tienda, forja, equipo, habilidad, poción, bomba). */
  action(playerId: string, action: RunAction): ActionResult {
    const p = this.match.players.find((x) => x.id === playerId);
    if (!p || this.flow.over) return { ok: false, reason: 'UNKNOWN' };
    const res = applyMatchAction(this.match, p, action);
    // El navegador ya aplicó la acción en su copia: la foto completa corrige si no coincidió
    this.writer.requestFull();
    return res;
  }

  /** v0.12.6: orden del panel de depuración (el servidor decide si las permite). */
  debug(playerId: string, op: DebugOp): void {
    if (!this.queues.has(playerId) || this.flow.over) return;
    applyDebugOp(this.match, this.flow, op, playerId);
    // Sus eventos (entrar a una sala, bajar de piso…) salen en el próximo tick
    this.pending.push(...this.match.world.events);
    this.match.world.events = [];
    this.writer.requestFull();
  }

  /** Un tick del servidor: SIM_STEPS_PER_TICK pasos de 60 Hz (v0.15.0: 2). Devuelve sus eventos. */
  tick(): SimEvent[] {
    const events = this.pending;
    this.pending = [];
    if (this.paused) return events;
    const cmds: PlayerCommand[] = [];
    for (let i = 0; i < SIM_STEPS_PER_TICK && !this.flow.over; i++) {
      cmds.length = 0;
      for (const p of this.match.players) {
        const q = this.queues.get(p.id)!;
        // Sin comando nuevo se repite el último sin botones apretados (mismo seq: no se reaplica)
        const cmd = q.queue.shift() ?? { ...q.last, pressed: 0, released: 0 };
        q.last = cmd;
        cmds.push(cmd);
      }
      // Menú abierto jugando solo: la partida espera (v0.12.6). En grupo sigue (v0.13.1)
      if (this.solo && cmds[0] && cmds[0].held & BTN.pause) continue;
      for (const ev of stepMatchFlow(this.match, this.flow, cmds)) events.push(ev);
    }
    return events;
  }

  /** La foto del estado para mandar (v0.12.6: completa o solo con lo que cambió). */
  snapshot(): MatchSnapshot {
    const acks: Record<string, number> = {};
    for (const [id, q] of this.queues) acks[id] = q.last.seq;
    return this.writer.write(this.match, this.flow, acks);
  }

  /** La próxima foto va completa (alguien llegó a la sala o recargó la página). */
  requestFull(): void {
    this.writer.requestFull();
  }
}

// ----------------------------- lectura de lo que manda el cliente -----------------------------

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isStr = (x: unknown, max = 64): x is string => typeof x === 'string' && x.length <= max;
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const axis = (v: number) => (v > 0 ? 1 : v < 0 ? -1 : 0);
const BITS = 0x7ff;

/** Un comando del cliente, validado y acotado (nunca confiar en el cliente). */
export function readCommand(x: unknown): PlayerCommand | null {
  if (!isObj(x)) return null;
  const { seq, moveX, moveY, aim, held, pressed, released } = x;
  if (!isNum(seq) || !isNum(moveX) || !isNum(moveY) || !isNum(aim) || !isNum(held) || !isNum(pressed) || !isNum(released)) return null;
  if (!Number.isInteger(seq) || seq < 1) return null;
  const cmd: PlayerCommand = { seq, moveX: axis(moveX), moveY: axis(moveY), aim, held: held & BITS, pressed: pressed & BITS, released: released & BITS };
  // v0.18.5: distancia al cursor (opcional), acotada
  if (isNum(x.aimDist)) cmd.aimDist = Math.max(0, Math.min(4000, x.aimDist));
  return cmd;
}

/** Una acción de menú del cliente, con sus campos revisados (las reglas validan el resto). */
export function readAction(x: unknown): RunAction | null {
  if (!isObj(x) || !isStr(x.type, 16)) return null;
  switch (x.type) {
    case 'potion':
    case 'bomb':
      return { type: x.type };
    case 'chooseSkill':
      return isStr(x.skill, 32) ? { type: 'chooseSkill', skill: x.skill as never } : null;
    case 'equip':
    case 'discard':
      return isStr(x.uid) ? { type: x.type, uid: x.uid } : null;
    case 'unequip':
      return EQUIP_SLOTS.includes(x.slot as EquipSlot) ? { type: 'unequip', slot: x.slot as EquipSlot } : null;
    case 'buy':
      return x.kind === 'potion' || x.kind === 'bomb' ? { type: 'buy', kind: x.kind } : null;
    case 'forge':
      return EQUIP_SLOTS.includes(x.slot as EquipSlot) && isStr(x.resourceUid) ? { type: 'forge', slot: x.slot as EquipSlot, resourceUid: x.resourceUid } : null;
    default:
      return null;
  }
}

/** Una orden de depuración del cliente, revisada. */
export function readDebug(x: unknown): DebugOp | null {
  if (!isObj(x) || !isStr(x.op, 16)) return null;
  switch (x.op) {
    case 'killAll':
    case 'openDoors':
    case 'nextFloor':
    case 'combatRoom':
    case 'codexPages':
      return { op: x.op };
    case 'bossRoom':
      if (x.boss === undefined) return { op: 'bossRoom' };
      return ROTATION_BOSS_IDS.includes(x.boss as BossArchetypeId) ? { op: 'bossRoom', boss: x.boss as BossArchetypeId } : null;
    case 'puzzleRoom':
      if (x.kind === undefined) return { op: 'puzzleRoom' };
      return ALL_PUZZLE_KINDS.includes(x.kind as PuzzleKind) ? { op: 'puzzleRoom', kind: x.kind as PuzzleKind } : null;
    case 'lowHp':
      return typeof x.all === 'boolean' ? { op: 'lowHp', all: x.all } : null;
    case 'xp':
      return isNum(x.amount) ? { op: 'xp', amount: x.amount } : null;
    case 'cheats':
      return typeof x.infiniteHp === 'boolean' && typeof x.infiniteMana === 'boolean' ? { op: 'cheats', infiniteHp: x.infiniteHp, infiniteMana: x.infiniteMana } : null;
    case 'newRun':
      return isStr(x.seed, 40) && x.seed.length > 0 && isNum(x.floor) && SIZE_PRESETS.includes(x.sizePreset as never)
        ? { op: 'newRun', seed: x.seed, floor: x.floor, sizePreset: x.sizePreset as MapSizePreset }
        : null;
    default:
      return null;
  }
}
