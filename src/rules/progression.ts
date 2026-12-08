import { BALANCE } from '../data/balanceConfig';
import type { EnemyKind } from '../data/roomTemplates';
import { CLASS_BY_ID } from '../data/classCatalog';
import { choosableSkillsOf, isSkillImplemented, type SkillId } from '../data/skillCatalog';
import type { RunState } from './runState';
import { computePlayerStats } from './stats';

/** Nivel correspondiente a una XP acumulada (con tope en maxLevel). */
export function levelForXp(xp: number): number {
  const table = BALANCE.levels.xpToReach;
  let level = 1;
  for (let l = 2; l <= BALANCE.levels.maxLevel; l++) {
    if (xp >= table[l]) level = l;
  }
  return level;
}

/** Progreso dentro del nivel actual (0..1) y XP restante para el siguiente. */
export function xpProgress(run: RunState): { current: number; needed: number; ratio: number } {
  const table = BALANCE.levels.xpToReach;
  if (run.level >= BALANCE.levels.maxLevel) return { current: 0, needed: 0, ratio: 1 };
  const from = table[run.level];
  const to = table[run.level + 1];
  const current = run.xp - from;
  const needed = to - from;
  return { current, needed, ratio: needed <= 0 ? 1 : Math.min(1, current / needed) };
}

export function xpForEnemyKind(kind: EnemyKind): number {
  return BALANCE.xp.enemy[kind] ?? 0;
}

export function xpForBoss(floor: number): number {
  const t = BALANCE.xp.bossByFloor;
  return t[Math.min(t.length - 1, Math.max(1, floor))];
}

export interface XpGrantResult {
  levelsGained: number[];
  newSkillChoices: number;
  ultimateUnlocked: boolean;
}

/**
 * Suma XP y sube de nivel. En los niveles 3, 5 y 8 deja pendiente una ELECCIÓN de habilidad;
 * en el nivel 10 otorga la definitiva de la clase (Juicio de Sobrecarga, Dead Eye…) sin elegir.
 * Al subir, la vida máxima nueva se suma también a la vida actual.
 */
export function grantXp(run: RunState, amount: number): XpGrantResult {
  const res: XpGrantResult = { levelsGained: [], newSkillChoices: 0, ultimateUnlocked: false };
  if (amount <= 0) return res;
  const maxXp = BALANCE.levels.xpToReach[BALANCE.levels.maxLevel];
  run.xp = Math.min(maxXp, run.xp + amount);

  const target = levelForXp(run.xp);
  while (run.level < target) {
    const before = computePlayerStats(run).maxHp;
    run.level += 1;
    const after = computePlayerStats(run).maxHp;
    run.hp = Math.min(after, run.hp + Math.max(0, after - before));
    res.levelsGained.push(run.level);

    // v0.18.0: solo si queda alguna habilidad hecha para elegir (el panel no se puede cerrar vacío)
    if (BALANCE.levels.skillChoiceLevels.includes(run.level) && skillChoiceOptions(run).length > run.pendingSkillChoices) {
      run.pendingSkillChoices += 1;
      res.newSkillChoices += 1;
    }
    const ultimate = CLASS_BY_ID[run.classId].ultimate;
    if (run.level === BALANCE.levels.ultimateLevel && isSkillImplemented(ultimate) && !run.skillsUnlocked.includes(ultimate)) {
      run.skillsUnlocked.push(ultimate);
      res.ultimateUnlocked = true;
    }
  }
  return res;
}

/** Habilidades que el jugador puede elegir ahora (las elegibles de su clase que aún no tiene). */
export function skillChoiceOptions(run: RunState): SkillId[] {
  return choosableSkillsOf(run.classId).filter((id) => !run.skillsUnlocked.includes(id));
}

export function chooseSkill(run: RunState, id: SkillId): boolean {
  if (run.pendingSkillChoices <= 0) return false;
  if (!skillChoiceOptions(run).includes(id)) return false;
  run.skillsUnlocked.push(id);
  run.pendingSkillChoices -= 1;
  return true;
}
