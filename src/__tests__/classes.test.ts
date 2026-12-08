import { describe, expect, it } from 'vitest';
import { CLASS_BY_ID, CLASS_CATALOG } from '../data/classCatalog';
import { SKILL_BY_ID, choosableSkillsOf, isSkillImplemented } from '../data/skillCatalog';
import { addMana, isManaFull, maxManaOf } from '../rules/mana';
import { chooseSkill, grantXp, skillChoiceOptions } from '../rules/progression';
import { createRunState } from '../rules/runState';
import { computePlayerStats } from '../rules/stats';
import { BALANCE } from '../data/balanceConfig';

describe('catálogo de clases', () => {
  it('cada clase tiene 4 habilidades suyas con teclas Q R F X y su definitiva', () => {
    for (const c of CLASS_CATALOG) {
      expect(c.skills.map((s) => SKILL_BY_ID[s].key)).toEqual(['Q', 'R', 'F', 'X']);
      for (const s of c.skills) expect(SKILL_BY_ID[s].classId).toBe(c.id);
      expect(c.skills).toContain(c.ultimate);
      expect(SKILL_BY_ID[c.ultimate].choosable).toBe(false);
      // v0.18.0: las del guerrero todavía no están hechas (no se ofrecen)
      expect(c.skills.filter((s) => SKILL_BY_ID[s].choosable)).toHaveLength(3);
      expect(choosableSkillsOf(c.id)).toEqual(c.skills.filter((s) => SKILL_BY_ID[s].choosable && isSkillImplemented(s)));
    }
  });
});

describe('estadísticas por clase', () => {
  it('el caballero conserva sus números', () => {
    const s = computePlayerStats(createRunState('caballero'));
    expect(s.maxHp).toBe(100);
    expect(s.swordDamage).toBe(28);
    expect(s.moveSpeed).toBe(245);
    expect(s.maxMana).toBe(100);
    expect(s.shield).not.toBeNull();
  });
  it('el pistolero: menos vida, más velocidad y más maná, sin escudo', () => {
    const run = createRunState('pistolero');
    const s = computePlayerStats(run);
    const base = CLASS_BY_ID.pistolero.base;
    expect(s.maxHp).toBe(base.maxHp);
    expect(run.hp).toBe(base.maxHp);
    expect(s.swordDamage).toBe(base.damage + 4);
    expect(s.moveSpeed).toBe(base.moveSpeed);
    expect(s.maxMana).toBe(base.maxMana);
    expect(s.shield).toBeNull();
    expect(run.equipped.shield).toBeNull();
  });
  it('el maná llega al máximo de la clase', () => {
    const run = createRunState('pistolero');
    addMana(run, 1000);
    expect(run.mana).toBe(maxManaOf(run));
    expect(run.mana).toBeGreaterThan(BALANCE.mana.max);
    expect(isManaFull(run)).toBe(true);
  });
});

describe('progresión por clase', () => {
  it('el pistolero elige entre sus habilidades y recibe Dead Eye al nivel 10', () => {
    const run = createRunState('pistolero');
    grantXp(run, BALANCE.levels.xpToReach[3]);
    expect(skillChoiceOptions(run).sort()).toEqual(['coinshot', 'fanning', 'fullshot']);
    expect(chooseSkill(run, 'embiste')).toBe(false);
    expect(chooseSkill(run, 'fanning')).toBe(true);
    const res = grantXp(run, BALANCE.levels.xpToReach[BALANCE.levels.maxLevel]);
    expect(res.ultimateUnlocked).toBe(true);
    expect(run.skillsUnlocked).toContain('deadeye');
    expect(run.skillsUnlocked).not.toContain('juicio');
  });
});
