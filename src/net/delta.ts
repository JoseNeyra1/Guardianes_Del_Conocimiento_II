import type { BushRuntimeState } from '../rules/dungeonGenerator';
import type { SimBomb } from '../sim/bombs';
import type { SimBoss } from '../sim/boss/types';
import type { SimEnemy, SimEnemyBullet } from '../sim/enemies/types';
import type { SimPickup } from '../sim/pickups';
import type { SimPlayer } from '../sim/player/playerSim';

/**
 * v0.14.4: RÉPLICA DECLARADA. Dos ideas para que la foto de cada tick pese poco y no crezca sola:
 *
 * 1. Cada tipo de entidad DECLARA qué campos viajan (`'net'`) y cuáles calcula el navegador
 *    (`'local'`). Al ser `Record<keyof T, NetRole>`, si alguien agrega un campo a un enemigo, a
 *    una bala o al jugador, TypeScript da error hasta que se decida si viaja.
 * 2. Solo viaja LO QUE CAMBIÓ de cada entidad desde la foto anterior (`diffWire`): un objeto
 *    parcial marcado con `$p` y `$u` para los campos que se borraron. El navegador lo aplica
 *    sobre su copia con `applyDelta`. La conexión es TCP (llega todo y en orden), así que la
 *    foto anterior del servidor es la que tiene el navegador; la foto completa (al entrar, al
 *    cambiar de sala o de piso, y cada 40 fotos) vuelve a sincronizar todo.
 */

/** `net`: viaja en la foto. `local`: lo calcula el navegador (p. ej. dónde se dibujaba antes). */
export type NetRole = 'net' | 'local';

/**
 * v0.14.5: los campos de DATOS del estado de una clase (sin métodos ni `ctx`, la referencia a la
 * partida). Para declarar qué viaja de `kit.sim` con `satisfies Record<SimFields<T>, NetRole>`.
 */
export type SimFields<T> = Exclude<{ [K in keyof T]: T[K] extends (...args: never[]) => unknown ? never : K }[keyof T], 'ctx'>;

/** El jugador: `prevX/prevY` los pone el navegador al interpolar. */
export const PLAYER_NET = {
  id: 'net',
  body: 'net',
  prevX: 'local',
  prevY: 'local',
  state: 'net',
  moving: 'net',
  lastSeq: 'net',
  downed: 'net',
  away: 'net'
} as const satisfies Record<keyof SimPlayer, NetRole>;

export const ENEMY_NET = {
  id: 'net',
  kind: 'net',
  body: 'net',
  prevX: 'local',
  prevY: 'local',
  hp: 'net',
  maxHp: 'net',
  attackCooldownMs: 'net',
  windupMs: 'net',
  lungeDirX: 'net',
  lungeDirY: 'net',
  lungeActiveMs: 'net',
  status: 'net',
  hitThisSwing: 'net',
  chargeHitDone: 'net',
  dead: 'net',
  brain: 'net',
  pose: 'net',
  facingLeft: 'net',
  tauntedBy: 'net'
} as const satisfies Record<keyof SimEnemy, NetRole>;

export const BULLET_NET = {
  id: 'net',
  body: 'net',
  prevX: 'local',
  prevY: 'local',
  damage: 'net',
  look: 'net',
  tint: 'net'
} as const satisfies Record<keyof SimEnemyBullet, NetRole>;

export const BOSS_NET = {
  profile: 'net',
  state: 'net',
  body: 'net',
  prevX: 'local',
  prevY: 'local',
  pattern: 'net',
  patternTimerMs: 'net',
  subStep: 'net',
  dashDirX: 'net',
  dashDirY: 'net',
  dashActive: 'net',
  dashChainRemaining: 'net',
  spiralOffsetRad: 'net',
  patternCycleIdx: 'net',
  aimAngle: 'net',
  swingHit: 'net',
  orbSwingGuard: 'net',
  hazards: 'net',
  pressureMs: 'net',
  glide: 'net',
  orbs: 'net',
  mgVersion: 'net',
  defeated: 'net',
  sealSeen: 'local',
  status: 'net',
  tauntedBy: 'net',
  mark: 'net',
  jetMs: 'net',
  jetLanes: 'net',
  webs: 'net',
  borderMs: 'net',
  hoverMs: 'local',
  stance: 'net',
  stanceMs: 'local',
  facing: 'net',
  tides: 'net',
  guardToastMs: 'local',
  walls: 'net',
  beams: 'net',
  beamWarnMs: 'net',
  snake: 'net',
  hidden: 'net',
  mud: 'net',
  holeIdx: 'net',
  form: 'net',
  magma: 'net',
  nodes: 'net',
  gust: 'net',
  tornados: 'net',
  burns: 'local',
  kMs: 'local',
  kIdx: 'local'
} as const satisfies Record<keyof SimBoss, NetRole>;

/** Los recolectables no pasan por `setPrev`: su posición anterior sí viaja. */
export const PICKUP_NET = {
  id: 'net',
  kind: 'net',
  amount: 'net',
  x: 'net',
  y: 'net',
  prevX: 'net',
  prevY: 'net',
  fromX: 'net',
  fromY: 'net',
  toX: 'net',
  toY: 'net',
  ageMs: 'net'
} as const satisfies Record<keyof SimPickup, NetRole>;

export const BOMB_NET = {
  id: 'net',
  x: 'net',
  y: 'net',
  fuseMs: 'net',
  by: 'net'
} as const satisfies Record<keyof SimBomb, NetRole>;

/** Arbustos de la sala activa: viajan aparte del mapa (su reloj cambia en cada tick). */
export const BUSH_NET = {
  id: 'net',
  col: 'net',
  row: 'net',
  maxSpawns: 'net',
  spawnedCount: 'net',
  depleted: 'net',
  intervalMs: 'net',
  elapsedMs: 'net',
  spawnKind: 'net'
} as const satisfies Record<keyof BushRuntimeState, NetRole>;

/** Los campos que viajan de una declaración. */
export function netFields(decl: Readonly<Record<string, NetRole>>): readonly string[] {
  return Object.keys(decl).filter((k) => decl[k] === 'net');
}

// ------------------------------------ cambios (deltas) ------------------------------------

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Marca de objeto parcial: solo trae los campos que cambiaron. */
export const PARTIAL = '$p';
/** Valor de un campo que ya no está. */
const UNSET = { $u: 1 } as const;
/** Sin cambios (no viaja). */
export const SAME: unique symbol = Symbol('same');

/** Objeto de datos (no un arreglo ni una marca `$st`, `$m`, `$s`, `$n`). */
function isPlain(x: unknown): x is Obj {
  if (!isObj(x)) return false;
  for (const k in x) if (k.charCodeAt(0) === 36 /* $ */) return false;
  return true;
}

/** ¿Dos valores ya pasados a JSON son iguales? (sin armar textos: barato) */
export function sameWire(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!sameWire(a[i], b[i])) return false;
    return true;
  }
  if (Array.isArray(b)) return false;
  const ao = a as Obj;
  const bo = b as Obj;
  let n = 0;
  for (const k in ao) {
    if (!(k in bo) || !sameWire(ao[k], bo[k])) return false;
    n++;
  }
  for (const _k in bo) n--;
  return n === 0;
}

/**
 * Lo que cambió de `prev` a `next` (los dos ya en JSON). Los objetos de datos se comparan campo
 * por campo y en profundidad; los arreglos y las marcas viajan enteros si cambiaron.
 */
export function diffWire(prev: unknown, next: unknown): unknown {
  if (sameWire(prev, next)) return SAME;
  if (!isPlain(prev) || !isPlain(next)) return next;
  const out: Obj = { [PARTIAL]: 1 };
  for (const k in next) {
    const d = diffWire(prev[k], next[k]);
    if (d !== SAME) out[k] = d;
  }
  for (const k in prev) if (!(k in next)) out[k] = UNSET;
  return out;
}

/** ¿Es un objeto parcial (solo lo que cambió)? */
export function isPartial(d: unknown): d is Obj {
  return isObj(d) && d[PARTIAL] === 1;
}

/**
 * Aplica lo que cambió sobre `target` (sin cambiar la identidad de los objetos). Para un valor
 * entero usa `whole` (el `mergeWire` de la réplica). Devuelve el valor a asignar.
 */
export function applyDelta(target: unknown, d: unknown, whole: (t: unknown, w: unknown) => unknown): unknown {
  if (!isPartial(d)) return whole(target, d);
  if (!isObj(target)) return target; // no debería pasar: la próxima foto completa lo arregla
  for (const k in d) {
    if (k === PARTIAL) continue;
    const v = d[k];
    if (isObj(v) && v.$u === 1) delete target[k];
    else target[k] = applyDelta(target[k], v, whole);
  }
  return target;
}

/** Una lista de entidades en la foto: el orden de los ids y lo que cambió de cada una. */
export interface ListWire {
  ids: unknown[];
  /** [id, cambios o entidad entera] solo de las que cambiaron o son nuevas. */
  u: [unknown, unknown][];
}

/**
 * Arma la lista de una foto y recuerda lo que mandó (`last`, por id). `full`: todo entero.
 */
export function writeList<T extends { id: unknown }>(
  list: readonly T[],
  fields: readonly string[],
  toWire: (v: unknown) => unknown,
  last: Map<unknown, unknown>,
  full: boolean
): ListWire {
  const ids: unknown[] = [];
  const u: [unknown, unknown][] = [];
  const seen = new Map<unknown, unknown>();
  for (const e of list) {
    const w = writeEntity(e, fields, toWire);
    ids.push(e.id);
    seen.set(e.id, w);
    const prev = full ? undefined : last.get(e.id);
    const d = prev === undefined ? w : diffWire(prev, w);
    if (d !== SAME) u.push([e.id, d]);
  }
  last.clear();
  for (const [id, w] of seen) last.set(id, w);
  return { ids, u };
}

/** Solo los campos declarados de una entidad, en JSON. */
export function writeEntity(e: object, fields: readonly string[], toWire: (v: unknown) => unknown): Obj {
  const out: Obj = {};
  for (const k of fields) {
    const v = toWire((e as Obj)[k]);
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/**
 * Pone la lista del navegador al día con una `ListWire`: quedan los ids de la foto, en su
 * orden; las que existían conservan su objeto (las vistas guardan referencias).
 */
export function applyList(
  list: unknown[],
  lw: ListWire,
  whole: (t: unknown, w: unknown) => unknown,
  create: (w: unknown) => unknown
): void {
  const byId = new Map<unknown, unknown>();
  for (const x of list) byId.set((x as { id: unknown }).id, x);
  const upd = new Map(lw.u);
  const out: unknown[] = [];
  for (const id of lw.ids) {
    const cur = byId.get(id);
    const d = upd.get(id);
    if (d === undefined) {
      if (cur !== undefined) out.push(cur);
    } else if (cur !== undefined) out.push(applyDelta(cur, d, whole));
    else if (!isPartial(d)) out.push(create(d));
    // Parcial de algo que el navegador no tiene: se omite hasta la próxima foto completa
  }
  list.length = 0;
  for (const x of out) list.push(x);
}
