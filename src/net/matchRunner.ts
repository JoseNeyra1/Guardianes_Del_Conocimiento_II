import type { ClassId } from '../data/classCatalog';
import type { EquipSlot } from '../data/balanceConfig';
import { computePlayerStats } from '../rules/stats';
import { emptyCommand, type PlayerCommand } from '../sim/commands';
import type { SimEvent } from '../sim/events';
import { addMatchPlayer, applyMatchAction, createMatch, type SimMatch } from '../sim/match';
import type { ActionResult, RunAction } from '../sim/run/actions';
import { createFlow, enterCamp, stepMatchFlow, type MatchFlow } from '../sim/run/matchFlow';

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
/** Comandos en espera como máximo (si llegan más, se descartan los más viejos: menos retraso). */
export const MAX_QUEUED_COMMANDS = 12;

const EQUIP_SLOTS: readonly EquipSlot[] = ['sword', 'armor', 'shield'];

export interface SnapshotRun {
  hp: number;
  maxHp: number;
  mana: number;
  gold: number;
  level: number;
  xp: number;
  potion: number;
  bomb: number;
}

/** Foto del estado que se dibuja (posiciones redondeadas a 0,1 px). */
export interface Snapshot {
  tick: number;
  timeMs: number;
  /** Último comando del jugador ya simulado (para reconciliar la predicción). */
  ack: number;
  floor: number;
  roomId: string | null;
  run: SnapshotRun;
  players: { id: string; x: number; y: number; vx: number; vy: number; moving: boolean }[];
  enemies: { id: number; kind: string; x: number; y: number; hp: number; maxHp: number }[];
  boss: { x: number; y: number; hp: number; maxHp: number } | null;
  bullets: { id: number; x: number; y: number; look: string }[];
  pickups: { id: number; kind: string; x: number; y: number }[];
  bombs: { id: number; x: number; y: number }[];
}

const r1 = (v: number) => Math.round(v * 10) / 10;

export interface MatchRunnerOpts {
  seed: string;
  classId: ClassId;
  /** El jugador que juega (el anfitrión de la sala). */
  playerId: string;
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

  constructor(opts: MatchRunnerOpts) {
    this.playerId = opts.playerId;
    this.match = createMatch({ seed: opts.seed, classId: opts.classId });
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
    if (this.queue.length > MAX_QUEUED_COMMANDS) this.queue.splice(0, this.queue.length - MAX_QUEUED_COMMANDS);
  }

  /** Acción de menú o consumible (tienda, forja, equipo, habilidad, poción, bomba). */
  action(playerId: string, action: RunAction): ActionResult {
    const p = this.match.players.find((x) => x.id === playerId);
    if (!p || this.flow.over) return { ok: false, reason: 'UNKNOWN' };
    return applyMatchAction(this.match, p, action);
  }

  /** Un tick del servidor: 3 pasos de 60 Hz. Devuelve sus eventos. */
  tick(): SimEvent[] {
    const events = this.pending;
    this.pending = [];
    for (let i = 0; i < SIM_STEPS_PER_TICK && !this.flow.over; i++) {
      // Sin comando nuevo se repite el último sin botones apretados (mismo seq: no se reaplica)
      const cmd = this.queue.shift() ?? { ...this.last, pressed: 0, released: 0 };
      this.last = cmd;
      for (const ev of stepMatchFlow(this.match, this.flow, [cmd])) events.push(ev);
    }
    return events;
  }

  snapshot(): Snapshot {
    const { match } = this;
    const world = match.world;
    const run = match.run;
    const b = world.boss;
    return {
      tick: world.tick,
      timeMs: world.timeMs,
      ack: this.last.seq,
      floor: match.floor,
      roomId: match.roomId,
      run: {
        hp: run.hp,
        maxHp: computePlayerStats(run).maxHp,
        mana: Math.floor(run.mana),
        gold: run.gold,
        level: run.level,
        xp: run.xp,
        potion: run.consumables.potion,
        bomb: run.consumables.bomb
      },
      players: match.players.map((p) => ({ id: p.id, x: r1(p.body.x), y: r1(p.body.y), vx: r1(p.body.vx), vy: r1(p.body.vy), moving: p.moving })),
      enemies: world.enemies.map((e) => ({ id: e.id, kind: e.kind, x: r1(e.body.x), y: r1(e.body.y), hp: e.hp, maxHp: e.maxHp })),
      boss: b && b.state.hp > 0 ? { x: r1(b.body.x), y: r1(b.body.y), hp: b.state.hp, maxHp: b.state.maxHp } : null,
      bullets: world.enemyBullets.map((x) => ({ id: x.id, x: r1(x.body.x), y: r1(x.body.y), look: x.look })),
      pickups: world.pickups.map((x) => ({ id: x.id, kind: x.kind, x: r1(x.x), y: r1(x.y) })),
      bombs: world.bombs.map((x) => ({ id: x.id, x: r1(x.x), y: r1(x.y) }))
    };
  }
}

// ----------------------------- lectura de lo que manda el cliente -----------------------------

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isStr = (x: unknown, max = 64): x is string => typeof x === 'string' && x.length <= max;
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const axis = (v: number) => (v > 0 ? 1 : v < 0 ? -1 : 0);
const BITS = 0x3ff;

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
