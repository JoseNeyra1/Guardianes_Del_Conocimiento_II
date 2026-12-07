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

export interface RunState {
  /** v0.9.0: clase elegida para la partida (no cambia hasta la siguiente). */
  classId: ClassId;
  level: number;
  xp: number;
  gold: number;
  hp: number;
  mana: number;
  inventory: ItemInstance[];
  equipped: Record<EquipSlot, string | null>;
  pagesOwned: string[];
  pagesRead: string[];
  /** v0.5.0: temas de historia (1..78) cuyas hojas de la Crónica del Perú tiene la partida. */
  cronica: number[];
  /** v0.5.0: ids de preguntas ya respondidas en la partida (para no repetirlas). */
  answered: string[];
  resources: ForgeResource[];
  consumables: { potion: number; bomb: number };
  skillsUnlocked: SkillId[];
  pendingSkillChoices: number;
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

export function nextUid(run: RunState, prefix: string): string {
  run.uidCounter += 1;
  return `${prefix}_${run.uidCounter}`;
}

export function createRunState(classId: ClassId = DEFAULT_CLASS): RunState {
  const cls = CLASS_BY_ID[classId];
  const run: RunState = {
    classId,
    level: 1,
    xp: 0,
    gold: BALANCE.player.startingGold,
    hp: cls.base.maxHp,
    mana: BALANCE.mana.startingMana,
    inventory: [],
    equipped: { sword: null, armor: null, shield: null },
    pagesOwned: [],
    pagesRead: [],
    cronica: [],
    answered: [],
    resources: [],
    consumables: { potion: BALANCE.player.startingPotions, bomb: BALANCE.player.startingBombs },
    skillsUnlocked: [],
    pendingSkillChoices: 0,
    blessings: { damage: 0, maxHp: 0 },
    floor: 1,
    finalBossDefeated: false,
    uidCounter: 0,
    counters: { kills: 0, chestsOpened: 0, puzzlesSolved: 0, puzzleMistakes: 0, deaths: 0 }
  };

  for (const start of STARTING_EQUIPMENT) {
    // Una clase sin escudo no empieza con uno
    if (start.slot === 'shield' && !cls.usesShield) continue;
    const inst: ItemInstance = { uid: nextUid(run, 'item'), defId: start.defId, rarity: 'COMUN' };
    run.inventory.push(inst);
    run.equipped[start.slot] = inst.uid;
  }
  return run;
}

export function findItem(run: RunState, uid: string | null): ItemInstance | null {
  if (!uid) return null;
  return run.inventory.find((i) => i.uid === uid) ?? null;
}
