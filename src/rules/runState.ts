import { BALANCE, type EquipSlot, type Rarity } from '../data/balanceConfig';
import { CLASS_BY_ID, DEFAULT_CLASS, type ClassId } from '../data/classCatalog';
import { STARTING_EQUIPMENT } from '../data/itemCatalog';
import type { SkillId } from '../data/skillCatalog';

/**
 * ESTADO DE LA RUN (v0.6): todo lo que el jugador acumula durante una partida.
 * Solo dura la run: se reinicia al pulsar [N] o al recargar (sin localStorage, por decisión de diseño).
 * Es un objeto plano y serializable para que las reglas puras lo prueben sin Phaser.
 */

export interface ItemInstance {
  uid: string;
  defId: string;
  rarity: Rarity;
}

export interface ForgeResource {
  uid: string;
  /** Calidad del recurso según los errores del acertijo (0 → Épica, 1 → Rara, 2+ → Común). */
  quality: Rarity;
  floor: number;
}

/**
 * v0.14.1: lo que es DE CADA HÉROE: clase, nivel, XP, vida, maná, lo que lleva puesto y sus
 * habilidades. En cooperativo cada jugador tiene el suyo.
 */
export interface HeroState {
  /** v0.9.0: clase elegida para la partida (no cambia hasta la siguiente). */
  classId: ClassId;
  level: number;
  xp: number;
  hp: number;
  mana: number;
  equipped: Record<EquipSlot, string | null>;
  skillsUnlocked: SkillId[];
  pendingSkillChoices: number;
}

/**
 * v0.13.0 (v0.14.1: interfaz propia): lo que es DEL GRUPO en el cooperativo: oro, consumibles,
 * la mochila (objetos y recursos), las hojas, la bendición del santuario, el piso, si se venció
 * al jefe final y los contadores. En solitario, el "grupo" es un solo héroe.
 */
export interface PartyState {
  gold: number;
  inventory: ItemInstance[];
  pagesOwned: string[];
  pagesRead: string[];
  /** v0.5.0: temas de historia (1..78) cuyas hojas de la Crónica del Perú tiene la partida. */
  cronica: number[];
  /** v0.5.0: ids de preguntas ya respondidas en la partida (para no repetirlas). */
  answered: string[];
  resources: ForgeResource[];
  consumables: { potion: number; bomb: number };
  /** Bendiciones planas (Santuario). Pasan por el pipeline de estadísticas como una capa más. */
  blessings: { damage: number; maxHp: number };
  floor: number;
  finalBossDefeated: boolean;
  uidCounter: number;
  counters: {
    kills: number;
    chestsOpened: number;
    puzzlesSolved: number;
    puzzleMistakes: number;
    deaths: number;
  };
}

/**
 * La run como la ven las reglas: lo del héroe más lo del grupo. Puede ser un objeto plano
 * (`createRunState`, para pantallas y tests) o un `HeroRun` (la partida: lo del grupo es común).
 */
export interface RunState extends HeroState, PartyState {}

/** v0.14.1: los campos de cada lado (TypeScript da error si falta o sobra alguno). */
export const HERO_KEYS = ['classId', 'level', 'xp', 'hp', 'mana', 'equipped', 'skillsUnlocked', 'pendingSkillChoices'] as const satisfies readonly (keyof HeroState)[];
export const PARTY_KEYS = [
  'gold',
  'inventory',
  'pagesOwned',
  'pagesRead',
  'cronica',
  'answered',
  'resources',
  'consumables',
  'blessings',
  'floor',
  'finalBossDefeated',
  'uidCounter',
  'counters'
] as const satisfies readonly (keyof PartyState)[];
type MissingHeroKey = Exclude<keyof HeroState, (typeof HERO_KEYS)[number]>;
type MissingPartyKey = Exclude<keyof PartyState, (typeof PARTY_KEYS)[number]>;
// Si se agrega un campo a HeroState o PartyState y no a su lista, esto deja de compilar
const KEYS_COMPLETE: [MissingHeroKey, MissingPartyKey] extends [never, never] ? true : never = true;
void KEYS_COMPLETE;

export function nextUid(run: RunState, prefix: string): string {
  run.uidCounter += 1;
  return `${prefix}_${run.uidCounter}`;
}

/** Una run de un solo héroe como objeto plano (selección de clase, códice, tests). */
export function createRunState(classId: ClassId = DEFAULT_CLASS): RunState {
  const run: RunState = { ...blankHero(classId), ...blankParty() };
  giveStartingEquipment(run);
  return run;
}

/** Lo de un héroe recién creado de la clase. */
function blankHero(classId: ClassId): HeroState {
  return {
    classId,
    level: 1,
    xp: 0,
    hp: CLASS_BY_ID[classId].base.maxHp,
    mana: BALANCE.mana.startingMana,
    equipped: { sword: null, armor: null, shield: null },
    skillsUnlocked: [],
    pendingSkillChoices: 0
  };
}

/** La bolsa del grupo al empezar la run (con el oro y los consumibles iniciales). */
function blankParty(): PartyState {
  return {
    gold: BALANCE.player.startingGold,
    inventory: [],
    pagesOwned: [],
    pagesRead: [],
    cronica: [],
    answered: [],
    resources: [],
    consumables: { potion: BALANCE.player.startingPotions, bomb: BALANCE.player.startingBombs },
    blessings: { damage: 0, maxHp: 0 },
    floor: 1,
    finalBossDefeated: false,
    uidCounter: 0,
    counters: { kills: 0, chestsOpened: 0, puzzlesSolved: 0, puzzleMistakes: 0, deaths: 0 }
  };
}

/** El equipo con el que empieza la clase: a la mochila y puesto. */
function giveStartingEquipment(run: RunState): void {
  const cls = CLASS_BY_ID[run.classId];
  for (const start of STARTING_EQUIPMENT) {
    // Una clase sin escudo no empieza con uno
    if (start.slot === 'shield' && !cls.usesShield) continue;
    const inst: ItemInstance = { uid: nextUid(run, 'item'), defId: start.defId, rarity: 'COMUN' };
    run.inventory.push(inst);
    run.equipped[start.slot] = inst.uid;
  }
}

// ------------------------------------ cooperativo (v0.13.0) ------------------------------------

/** La bolsa del grupo al empezar la run (con el oro y los consumibles iniciales). */
export function createParty(): PartyState {
  return blankParty();
}

/**
 * v0.14.1: la run de un héroe del grupo. Es un `RunState` completo para las reglas de siempre,
 * armado con DOS partes explícitas: `hero` (lo suyo) y `party` (la bolsa común, la misma
 * para todos los héroes de la partida). Cada campo es un getter/setter escrito a mano que va a
 * su parte, así que se ve en el código de dónde sale cada dato (antes: `Object.defineProperty`
 * con campos ocultos).
 *
 * Para copiarla o mandarla por la red se usa `hero` (y `party` aparte, una sola vez):
 * `JSON.stringify(run)` da solo lo del héroe; `{ ...run }` NO copia los campos (son del prototipo).
 */
export class HeroRun implements RunState {
  constructor(
    readonly hero: HeroState,
    readonly party: PartyState
  ) {}

  /** Solo lo del héroe (la bolsa del grupo se serializa aparte, una vez). */
  toJSON(): HeroState {
    return this.hero;
  }

  // ---- del héroe ----
  get classId() { return this.hero.classId; }
  set classId(v) { this.hero.classId = v; }
  get level() { return this.hero.level; }
  set level(v) { this.hero.level = v; }
  get xp() { return this.hero.xp; }
  set xp(v) { this.hero.xp = v; }
  get hp() { return this.hero.hp; }
  set hp(v) { this.hero.hp = v; }
  get mana() { return this.hero.mana; }
  set mana(v) { this.hero.mana = v; }
  get equipped() { return this.hero.equipped; }
  set equipped(v) { this.hero.equipped = v; }
  get skillsUnlocked() { return this.hero.skillsUnlocked; }
  set skillsUnlocked(v) { this.hero.skillsUnlocked = v; }
  get pendingSkillChoices() { return this.hero.pendingSkillChoices; }
  set pendingSkillChoices(v) { this.hero.pendingSkillChoices = v; }

  // ---- del grupo ----
  get gold() { return this.party.gold; }
  set gold(v) { this.party.gold = v; }
  get inventory() { return this.party.inventory; }
  set inventory(v) { this.party.inventory = v; }
  get pagesOwned() { return this.party.pagesOwned; }
  set pagesOwned(v) { this.party.pagesOwned = v; }
  get pagesRead() { return this.party.pagesRead; }
  set pagesRead(v) { this.party.pagesRead = v; }
  get cronica() { return this.party.cronica; }
  set cronica(v) { this.party.cronica = v; }
  get answered() { return this.party.answered; }
  set answered(v) { this.party.answered = v; }
  get resources() { return this.party.resources; }
  set resources(v) { this.party.resources = v; }
  get consumables() { return this.party.consumables; }
  set consumables(v) { this.party.consumables = v; }
  get blessings() { return this.party.blessings; }
  set blessings(v) { this.party.blessings = v; }
  get floor() { return this.party.floor; }
  set floor(v) { this.party.floor = v; }
  get finalBossDefeated() { return this.party.finalBossDefeated; }
  set finalBossDefeated(v) { this.party.finalBossDefeated = v; }
  get uidCounter() { return this.party.uidCounter; }
  set uidCounter(v) { this.party.uidCounter = v; }
  get counters() { return this.party.counters; }
  set counters(v) { this.party.counters = v; }
}

/** La run de un héroe que se suma al grupo. Su equipo inicial va a la mochila común. */
export function createHeroRun(party: PartyState, classId: ClassId): HeroRun {
  const run = new HeroRun(blankHero(classId), party);
  giveStartingEquipment(run);
  return run;
}

/** ¿Algún héroe del grupo lleva puesto este objeto? (sin contar a `except`) */
export function equippedByOther(runs: readonly RunState[], except: RunState, uid: string): boolean {
  return runs.some((r) => r !== except && Object.values(r.equipped).includes(uid));
}

export function findItem(run: RunState, uid: string | null): ItemInstance | null {
  if (!uid) return null;
  return run.inventory.find((i) => i.uid === uid) ?? null;
}
