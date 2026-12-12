import { STATUS } from '../data/statusCatalog';
import { matchContentFromWire } from '../data/codexContent';
import type { MapSizePreset } from '../rules/dungeonGenerator';
import { StatusSet, type StatusDef } from '../rules/status';
import { kitNetFields } from '../sim/classes/registry';
import { currentRoom, refreshStats, startFloor, type SimMatch } from '../sim/match';
import type { PlayerKitSim } from '../sim/player/playerKit';
import type { MatchFlow } from '../sim/run/matchFlow';
import {
  BOMB_NET,
  BOSS_NET,
  BULLET_NET,
  BUSH_NET,
  ENEMY_NET,
  PICKUP_NET,
  PLAYER_NET,
  SAME,
  applyDelta,
  applyList,
  diffWire,
  isPartial,
  netFields,
  writeEntity,
  writeList,
  type ListWire
} from './delta';

/**
 * v0.12.6: RÉPLICA de la partida. El servidor es el único que simula; el navegador guarda una
 * copia de la `SimMatch` (mismo piso, misma semilla) y la pone al día con las fotos que manda el
 * servidor. Las vistas (enemigos, jefe, kits, acertijos, HUD) siguen leyendo esa copia.
 *
 * La foto va por SECCIONES: las que cambian casi siempre (entidades y kits) viajan en cada tick;
 * las otras (run, mapa del piso, geometría de la sala, acertijo) solo cuando cambiaron. Cada
 * cierto tiempo, al cambiar de piso o tras una acción de menú, la foto es completa.
 *
 * El formato es JSON con tres marcas para lo que JSON no tiene: `$st` (StatusSet: [id, ms]),
 * `$m` (Map) y `$s` (Set); `$n` guarda los números no finitos. Las funciones y las referencias
 * a la partida (`ctx` de los kits) no viajan: el navegador conserva las suyas.
 */

/** Campos que no viajan nunca (referencias a la partida). */
const SKIP = new Set(['ctx']);

const STATUS_BY_ID: Record<string, StatusDef> = STATUS;

type Wire = unknown;
type Obj = Record<string, unknown>;

/** Valor de la simulación → JSON que se puede mandar. */
export function toWire(v: unknown): Wire {
  if (typeof v === 'number') return Number.isFinite(v) ? v : { $n: String(v) };
  if (v === null || typeof v !== 'object') return typeof v === 'function' ? undefined : v;
  if (Array.isArray(v)) return v.map(toWire);
  if (v instanceof StatusSet) {
    const s = v as unknown as { defs: StatusDef[]; remaining: number[] };
    return { $st: s.defs.map((d, i) => [d.id, s.remaining[i]]) };
  }
  if (v instanceof Map) return { $m: [...v].map(([k, x]) => [k, toWire(x)]) };
  if (v instanceof Set) return { $s: [...v].map(toWire) };
  const out: Obj = {};
  for (const k of Object.keys(v)) {
    if (SKIP.has(k)) continue;
    const x = (v as Obj)[k];
    if (x === undefined || typeof x === 'function') continue;
    out[k] = toWire(x);
  }
  return out;
}

function setStatus(set: StatusSet, list: unknown): void {
  set.clear();
  if (!Array.isArray(list)) return;
  for (const item of list) {
    if (!Array.isArray(item)) continue;
    const def = STATUS_BY_ID[String(item[0])];
    if (def && typeof item[1] === 'number') set.add(def, item[1]);
  }
}

const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);

/** JSON → valor nuevo de la simulación. */
export function fromWire(w: Wire): unknown {
  if (w === null || typeof w !== 'object') return w;
  if (Array.isArray(w)) return w.map(fromWire);
  const o = w as Obj;
  if ('$st' in o) {
    const s = new StatusSet();
    setStatus(s, o.$st);
    return s;
  }
  if ('$m' in o) return new Map((o.$m as [unknown, Wire][]).map(([k, x]) => [k, fromWire(x)]));
  if ('$s' in o) return new Set((o.$s as Wire[]).map(fromWire));
  if ('$n' in o) return Number(o.$n);
  const out: Obj = {};
  for (const k of Object.keys(o)) out[k] = fromWire(o[k]);
  return out;
}

/**
 * Pone `target` al día con `w` SIN cambiar la identidad de los objetos que ya existen (las
 * vistas guardan referencias: arbustos, pedestales, el jugador del kit). Devuelve el valor a
 * asignar. Los arreglos de objetos con `id` se emparejan por id; los demás, por posición.
 */
export function mergeWire(target: unknown, w: Wire): unknown {
  if (w === null || typeof w !== 'object') return w;
  if (Array.isArray(w)) return Array.isArray(target) ? mergeArray(target, w) : fromWire(w);
  const o = w as Obj;
  if ('$st' in o) {
    if (!(target instanceof StatusSet)) return fromWire(w);
    setStatus(target, o.$st);
    return target;
  }
  if ('$m' in o) {
    if (!(target instanceof Map)) return fromWire(w);
    target.clear();
    for (const [k, x] of o.$m as [unknown, Wire][]) target.set(k, fromWire(x));
    return target;
  }
  if ('$s' in o) {
    if (!(target instanceof Set)) return fromWire(w);
    target.clear();
    for (const x of o.$s as Wire[]) target.add(fromWire(x));
    return target;
  }
  if ('$n' in o) return Number(o.$n);
  if (!isObj(target) || target instanceof StatusSet || target instanceof Map || target instanceof Set) return fromWire(w);
  mergeObject(target, o);
  return target;
}

function mergeObject(t: Obj, o: Obj): void {
  for (const k of Object.keys(o)) t[k] = mergeWire(t[k], o[k]);
  // En los objetos de datos, lo que no vino ya no está (campos opcionales: `brain`, `tint`…)
  if (Object.getPrototypeOf(t) !== Object.prototype) return;
  for (const k of Object.keys(t)) {
    if (!(k in o) && !SKIP.has(k) && typeof t[k] !== 'function') delete t[k];
  }
}

const hasId = (x: unknown): x is { id: unknown } => isObj(x) && 'id' in x;

function mergeArray(t: unknown[], w: Wire[]): unknown[] {
  const byId = w.length > 0 && hasId(w[0]) && t.length > 0 && hasId(t[0]) ? new Map(t.map((x) => [(x as { id: unknown }).id, x])) : null;
  const out = w.map((x, i) => {
    const prev = byId ? (hasId(x) ? byId.get(x.id) : undefined) : t[i];
    return prev === undefined ? fromWire(x) : mergeWire(prev, x);
  });
  t.length = 0;
  for (const x of out) t.push(x);
  return t;
}

// ----------------------------------- la foto de la partida -----------------------------------

/**
 * Lo que cambia en cada tick: siempre viaja. v0.14.4: cada lista lleva el orden de los ids y
 * solo lo que cambió de cada entidad (con los campos declarados en `net/delta.ts`).
 */
interface EntitiesWire {
  tick: number;
  timeMs: number;
  nextId: number;
  players: ListWire;
  enemies: ListWire;
  enemyBullets: ListWire;
  /** Ausente: el jefe no cambió. null: no hay jefe. */
  boss?: Wire;
  pickups: ListWire;
  bombs: ListWire;
  /** v0.14.4: los arbustos de la sala (antes viajaban con todo el mapa en cada tick). */
  bushes: ListWire;
}

/** Las listas de entidades de la foto y lo que viaja de cada una. */
const LISTS = {
  players: netFields(PLAYER_NET),
  enemies: netFields(ENEMY_NET),
  enemyBullets: netFields(BULLET_NET),
  pickups: netFields(PICKUP_NET),
  bombs: netFields(BOMB_NET),
  bushes: netFields(BUSH_NET)
} as const;
type ListKey = keyof typeof LISTS;
const BOSS_FIELDS = netFields(BOSS_NET);

/** La lista de entidades de cada clave, en la partida. */
function listOf(match: SimMatch, k: ListKey): { id: unknown }[] {
  const w = match.world;
  switch (k) {
    case 'players':
      return match.players;
    case 'enemies':
      return w.enemies;
    case 'enemyBullets':
      return w.enemyBullets;
    case 'pickups':
      return w.pickups;
    case 'bombs':
      return w.bombs;
    case 'bushes':
      return w.bushes;
  }
}

/** Texto para saber si el mapa cambió, sin el reloj de los arbustos (ese viaja con las entidades). */
function dungeonKey(value: unknown): string {
  return JSON.stringify(value, function (this: unknown, k, v) {
    return k === 'elapsedMs' && typeof this === 'object' && this !== null && 'spawnKind' in this ? undefined : v;
  });
}

/** Secciones que solo viajan cuando cambiaron. */
export const LAZY_SECTIONS = ['run', 'dun', 'geo', 'pz', 'cheats', 'cnt'] as const;
export type LazySection = (typeof LAZY_SECTIONS)[number];

export interface MatchSnapshot {
  /** Foto completa (si no, faltan las secciones que no cambiaron). */
  full: boolean;
  /** Último comando ya simulado de cada jugador (para la predicción; v0.13.1: por jugador). */
  acks: Record<string, number>;
  seed: string;
  floor: number;
  sizePreset: MapSizePreset;
  roomId: string | null;
  over: boolean;
  ent: EntitiesWire;
  /**
   * Kit de clase de cada jugador: apuntado y estado de su simulación. v0.14.4: solo los kits que
   * cambiaron, y de ellos solo lo que cambió.
   */
  kits: Record<string, Wire>;
  /** v0.13.0: la bolsa del grupo (`party`) y la run propia de cada héroe (`runs`). */
  run?: Wire;
  /** Salas del piso (visitadas, limpias, cofres, arbustos, acertijos…). */
  dun?: Wire;
  /** Geometría de la sala activa: caja, sólidos, terreno y puertas. */
  geo?: Wire;
  /** Acertijo de la sala activa (pedestales). */
  pz?: Wire;
  cheats?: Wire;
  /** v0.25.3: el contenido de la clase (fichas con que se arman las salas y el Códice). */
  cnt?: Wire;
}

function lazySection(match: SimMatch, s: LazySection): Wire {
  const w = match.world;
  switch (s) {
    case 'run': {
      // v0.14.1: de cada héroe va su parte (`hero`); lo del grupo va una vez, en la bolsa
      const runs: Record<string, unknown> = {};
      for (const [id, run] of Object.entries(match.runs)) runs[id] = run.hero;
      return toWire({ party: match.party, runs });
    }
    case 'dun':
      return toWire(match.dungeon.rooms);
    case 'geo':
      return toWire({ room: w.room, playerBounds: w.playerBounds, terrain: w.terrain });
    case 'pz':
      return toWire(match.puzzle);
    case 'cheats':
      return toWire(match.cheats);
    case 'cnt':
      return (match.content ?? null) as unknown as Wire;
  }
}

/**
 * Arma las fotos de una partida en el servidor. Recuerda lo último que mandó de cada sección
 * para mandar solo lo que cambió.
 */
export class SnapshotWriter {
  private last = new Map<LazySection, string>();
  /** v0.14.4: lo último que se mandó de cada entidad, jefe y kit (para mandar solo lo que cambió). */
  private lastLists = new Map<ListKey, Map<unknown, unknown>>();
  private lastBoss: unknown = null;
  private lastKits = new Map<string, unknown>();
  private floorKey = '';
  private forceFull = true;
  private sinceFull = 0;

  /** Cada cuántas fotos va una completa (para quien llega a mitad de partida). */
  static readonly FULL_EVERY = 40;

  /** La próxima foto va completa (alguien se conectó o hubo una acción de menú). */
  requestFull(): void {
    this.forceFull = true;
  }

  write(match: SimMatch, flow: MatchFlow, acks: Record<string, number>): MatchSnapshot {
    const w = match.world;
    // v0.14.4: también al cambiar de sala (el navegador arma la sala de nuevo)
    const key = `${match.seed}|${match.floor}|${match.sizePreset}|${match.roomId}`;
    const full = this.forceFull || key !== this.floorKey || ++this.sinceFull >= SnapshotWriter.FULL_EVERY;
    if (full) {
      this.forceFull = false;
      this.sinceFull = 0;
      this.floorKey = key;
    }
    const kits: MatchSnapshot['kits'] = {};
    const kitsNow = new Map<string, unknown>();
    for (const [id, kit] of Object.entries(match.kits)) {
      // v0.14.5: del estado de la clase viaja lo que declara su módulo (`SIM_CLASSES[clase].net`)
      const wire = { aim: kit.aim, sim: writeEntity(kit.sim, kitNetFields(kit.classId), toWire) };
      kitsNow.set(id, wire);
      const prev = full ? undefined : this.lastKits.get(id);
      const d = prev === undefined ? wire : diffWire(prev, wire);
      if (d !== SAME) kits[id] = d;
    }
    this.lastKits = kitsNow;
    const lists = {} as Record<ListKey, ListWire>;
    for (const k of Object.keys(LISTS) as ListKey[]) {
      let last = this.lastLists.get(k);
      if (!last) this.lastLists.set(k, (last = new Map()));
      lists[k] = writeList(listOf(match, k), LISTS[k], toWire, last, full);
    }
    const bossNow = w.boss ? writeEntity(w.boss, BOSS_FIELDS, toWire) : null;
    let bossD: unknown;
    if (bossNow === null) bossD = full || this.lastBoss !== null ? null : SAME;
    else if (full || this.lastBoss === null) bossD = bossNow;
    else bossD = diffWire(this.lastBoss, bossNow);
    this.lastBoss = bossNow;
    const snap: MatchSnapshot = {
      full,
      acks,
      seed: match.seed,
      floor: match.floor,
      sizePreset: match.sizePreset,
      roomId: match.roomId,
      over: flow.over,
      ent: {
        tick: w.tick,
        timeMs: w.timeMs,
        nextId: w.nextId,
        ...lists,
        ...(bossD === SAME ? {} : { boss: bossD })
      },
      kits
    };
    for (const s of LAZY_SECTIONS) {
      const value = lazySection(match, s);
      // v0.25.3: el contenido no cambia en la partida: se compara por su huella
      const json = s === 'dun' ? dungeonKey(value) : s === 'cnt' ? (match.content?.key ?? 'none') : JSON.stringify(value);
      if (full || this.last.get(s) !== json) {
        this.last.set(s, json);
        snap[s] = value;
      }
    }
    return snap;
  }
}

/** Lo que cambió al aplicar una foto (para que la escena sepa qué redibujar). */
export interface ApplyResult {
  /** Empezó otro piso (o otra run): la escena arma su vista de nuevo. */
  floorChanged: boolean;
  roomChanged: boolean;
  runChanged: boolean;
  dungeonChanged: boolean;
}

/** Posición de una entidad antes de la foto (para interpolar entre la foto anterior y esta). */
interface Pos {
  body: { x: number; y: number };
  prevX: number;
  prevY: number;
  id: unknown;
}

/** Más que esto entre dos fotos es un salto (puerta, teletransporte): no se interpola. */
const SNAP_DIST = 160;

/** Dónde se estaba dibujando cada entidad (entre su foto anterior y la actual, según `alpha`). */
function keepPrev(list: readonly Pos[], alpha: number): Map<unknown, { x: number; y: number }> {
  const m = new Map<unknown, { x: number; y: number }>();
  for (const e of list) m.set(e.id, { x: e.prevX + (e.body.x - e.prevX) * alpha, y: e.prevY + (e.body.y - e.prevY) * alpha });
  return m;
}

function setPrev(list: readonly Pos[], before: Map<unknown, { x: number; y: number }>, snap: boolean): void {
  for (const e of list) {
    const b = before.get(e.id);
    const jump = !b || snap || Math.abs(b.x - e.body.x) + Math.abs(b.y - e.body.y) > SNAP_DIST;
    e.prevX = jump ? e.body.x : b.x;
    e.prevY = jump ? e.body.y : b.y;
  }
}

/**
 * Aplica una foto del servidor sobre la copia del navegador. Si cambió el piso (o la run) se
 * genera el piso localmente (mismo mapa: misma semilla) y luego se pone al día con la foto.
 * Deja `prevX/prevY` donde se estaba dibujando cada cosa (`alpha`: cuánto se avanzó hacia la
 * foto anterior) y la vista interpola desde ahí hasta la foto nueva: sin saltos.
 */
export function applySnapshot(match: SimMatch, snap: MatchSnapshot, alpha = 1): ApplyResult {
  const floorChanged = snap.seed !== match.seed || snap.floor !== match.floor || snap.sizePreset !== match.sizePreset;
  if (floorChanged) {
    match.seed = snap.seed;
    startFloor(match, snap.floor, snap.sizePreset);
  }
  const roomChanged = floorChanged || snap.roomId !== match.roomId;
  match.roomId = snap.roomId;
  const w = match.world;

  if (snap.run !== undefined) {
    const r = snap.run as { party: Wire; runs: Record<string, Wire> };
    mergeWire(match.party, r.party);
    for (const [id, w] of Object.entries(r.runs)) {
      const run = match.runs[id];
      if (run) mergeWire(run.hero, w);
    }
  }
  if (snap.dun !== undefined) mergeWire(match.dungeon.rooms, snap.dun);
  if (snap.geo !== undefined) {
    const g = snap.geo as Obj;
    w.room = mergeWire(w.room, g.room) as typeof w.room;
    w.playerBounds = mergeWire(w.playerBounds, g.playerBounds) as typeof w.playerBounds;
    w.terrain = mergeWire(w.terrain, g.terrain) as typeof w.terrain;
  }
  if (snap.pz !== undefined) mergeWire(match.puzzle, snap.pz);
  if (snap.cheats !== undefined) mergeWire(match.cheats, snap.cheats);
  if (snap.cnt !== undefined) match.content = matchContentFromWire(snap.cnt);
  // Los arbustos del mundo son los de la sala (los mismos objetos)
  w.bushes = currentRoom(match)?.bushes ?? [];
  const e = snap.ent;
  applyList(w.bushes, e.bushes, mergeWire, fromWire);

  w.tick = e.tick;
  w.timeMs = e.timeMs;
  w.nextId = e.nextId;
  const players = match.players as unknown as Pos[];
  const enemies = w.enemies as unknown as Pos[];
  const bullets = w.enemyBullets as unknown as Pos[];
  const before = { players: keepPrev(players, alpha), enemies: keepPrev(enemies, alpha), bullets: keepPrev(bullets, alpha) };
  const ob = w.boss;
  const bossBefore = ob ? { x: ob.prevX + (ob.body.x - ob.prevX) * alpha, y: ob.prevY + (ob.body.y - ob.prevY) * alpha } : null;
  applyList(match.players, e.players, mergeWire, fromWire);
  applyList(w.enemies, e.enemies, mergeWire, fromWire);
  applyList(w.enemyBullets, e.enemyBullets, mergeWire, fromWire);
  if (e.boss !== undefined) {
    // Un parcial sin jefe en el navegador no debería pasar: lo arregla la próxima foto completa
    if (e.boss === null) w.boss = null;
    else if (!isPartial(e.boss) || w.boss) w.boss = applyDelta(w.boss, e.boss, mergeWire) as typeof w.boss;
  }
  applyList(w.pickups, e.pickups, mergeWire, fromWire);
  applyList(w.bombs, e.bombs, mergeWire, fromWire);
  setPrev(players, before.players, roomChanged);
  setPrev(enemies, before.enemies, roomChanged);
  setPrev(bullets, before.bullets, roomChanged);
  if (w.boss) {
    const b = w.boss;
    // v0.27.1: el título y el HUD nombran al jefe que hay de verdad (la depuración puede cambiarlo)
    match.dungeon.bossProfile = b.profile;
    const jump = !bossBefore || roomChanged || Math.abs(bossBefore.x - b.body.x) + Math.abs(bossBefore.y - b.body.y) > SNAP_DIST;
    b.prevX = jump ? b.body.x : bossBefore.x;
    b.prevY = jump ? b.body.y : bossBefore.y;
  }

  for (const [id, d] of Object.entries(snap.kits)) {
    const kit: PlayerKitSim | undefined = match.kits[id];
    if (!kit) continue;
    const k = d as { aim?: number; sim?: Wire };
    if (k.aim !== undefined) kit.aim = k.aim;
    if (k.sim !== undefined) applyDelta(kit.sim, k.sim, mergeWire);
  }
  if (snap.run !== undefined) refreshStats(match);
  return { floorChanged, roomChanged, runChanged: snap.run !== undefined, dungeonChanged: snap.dun !== undefined };
}
