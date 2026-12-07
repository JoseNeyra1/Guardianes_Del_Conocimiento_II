import type { ClassId } from '../data/classCatalog';
import type { EquipSlot } from '../data/balanceConfig';
import type { MapSizePreset } from '../rules/dungeonGenerator';
import { BTN, emptyCommand, type PlayerCommand } from '../sim/commands';
import type { SimEvent } from '../sim/events';
import { addMatchPlayer, applyMatchAction, createMatch, type MatchCronica, type SimMatch } from '../sim/match';
import { SIZE_PRESETS, applyDebugOp, type DebugOp } from '../sim/run/debug';
import type { ActionResult, RunAction } from '../sim/run/actions';
import { createFlow, enterCamp, stepMatchFlow, type MatchFlow } from '../sim/run/matchFlow';
import { SnapshotWriter, type MatchSnapshot } from './replica';

/**
 * v0.12.4: UNA PARTIDA EN EL SERVIDOR. Corre la `SimMatch` con su flujo (campamento, salas,
 * pisos) con los comandos que manda el jugador, y arma lo que se le envía: los eventos de cada
 * tick y una foto del estado (snapshot) para dibujar.
 *
 * El servidor hace un tick a 20 Hz; cada tick da 3 pasos de la simulación a 60 Hz, el mismo
 * paso que el navegador (así la predicción de la 0.12.6 coincide con el servidor).
 *
 * Por ahora juega el anfitrión de la sala; los demás miran (el cooperativo llega en la 0.13).
 */
export const SIM_STEPS_PER_TICK = 3;
/**
 * Comandos en espera como máximo (si llegan más, se descartan los más viejos: menos retraso).
 * v0.12.8: 6 (dos ticks, ~100 ms) en vez de 12; lo apretado en los descartados pasa al siguiente.
 */
export const MAX_QUEUED_COMMANDS = 6;

const EQUIP_SLOTS: readonly EquipSlot[] = ['sword', 'armor', 'shield'];

export interface MatchRunnerOpts {
  seed: string;
  classId: ClassId;
  /** El jugador que juega (el anfitrión de la sala). */
  playerId: string;
  /** v0.12.6: temas de la Crónica del alumno (sin ellos: los del invitado). */
  cronica?: MatchCronica;
}

export class MatchRunner {
  readonly match: SimMatch;
  readonly flow: MatchFlow = createFlow();
  readonly playerId: string;
  private readonly queue: PlayerCommand[] = [];
  private last: PlayerCommand = emptyCommand(0);
  private lastQueuedSeq = 0;
  /** Eventos que quedaron del arranque (llegada al campamento): salen en el primer tick. */
  private pending: SimEvent[] = [];
  private readonly writer = new SnapshotWriter();
  /** v0.12.8: lo que tardó su último tick en el servidor (ms, promedio suave): la carga de la partida. */
  tickMs = 0;
  /** v0.12.8: el jugador se desconectó (recargó la página): la partida espera a que vuelva. */
  paused = false;

  constructor(opts: MatchRunnerOpts) {
    this.playerId = opts.playerId;
    this.match = createMatch({ seed: opts.seed, classId: opts.classId, cronica: opts.cronica });
    addMatchPlayer(this.match, opts.playerId);
    enterCamp(this.match);
    this.pending = this.match.world.events;
    this.match.world.events = [];
  }

  get over(): boolean {
    return this.flow.over;
  }

  /** Comandos del jugador (los de otro jugador se ignoran; los repetidos o viejos también). */
  pushCommands(playerId: string, cmds: readonly PlayerCommand[]): void {
    if (playerId !== this.playerId) return;
    for (const c of cmds) {
      if (c.seq <= this.lastQueuedSeq) continue;
      this.lastQueuedSeq = c.seq;
      this.queue.push(c);
    }
    while (this.queue.length > MAX_QUEUED_COMMANDS) {
      // Se descarta el más viejo, pero sus clics y teclas apretadas no se pierden
      const old = this.queue.shift()!;
      const next = this.queue[0];
      this.queue[0] = { ...next, pressed: next.pressed | old.pressed, released: next.released | old.released };
    }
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
    if (playerId !== this.playerId || this.flow.over) return;
    applyDebugOp(this.match, this.flow, op);
    // Sus eventos (entrar a una sala, bajar de piso…) salen en el próximo tick
    this.pending.push(...this.match.world.events);
    this.match.world.events = [];
    this.writer.requestFull();
  }

  /** Un tick del servidor: 3 pasos de 60 Hz. Devuelve sus eventos. */
  tick(): SimEvent[] {
    const events = this.pending;
    this.pending = [];
    if (this.paused) return events;
    for (let i = 0; i < SIM_STEPS_PER_TICK && !this.flow.over; i++) {
      // Sin comando nuevo se repite el último sin botones apretados (mismo seq: no se reaplica)
      const cmd = this.queue.shift() ?? { ...this.last, pressed: 0, released: 0 };
      this.last = cmd;
      // Menú abierto: la partida espera (v0.12.6)
      if (cmd.held & BTN.pause) continue;
      for (const ev of stepMatchFlow(this.match, this.flow, [cmd])) events.push(ev);
    }
    return events;
  }

  /** La foto del estado para mandar (v0.12.6: completa o solo con lo que cambió). */
  snapshot(): MatchSnapshot {
    return this.writer.write(this.match, this.flow, this.last.seq);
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
  return { seq, moveX: axis(moveX), moveY: axis(moveY), aim, held: held & BITS, pressed: pressed & BITS, released: released & BITS };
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
      return { op: x.op };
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
