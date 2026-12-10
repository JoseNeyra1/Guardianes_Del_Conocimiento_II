import { describe, expect, it } from 'vitest';
import { BALANCE } from '../data/balanceConfig';
import { CODEX_PAGES, KEY_PAGE_FINAL, KEY_PAGE_FOR_PUZZLE, KEY_PAGE_SEALS } from '../data/codexPages';
import { ITEM_BY_ID, ITEM_CATALOG } from '../data/itemCatalog';
import { isCriaturilla } from '../data/roomTemplates';
import { SKILL_BY_ID } from '../data/skillCatalog';
import { addPage, affinityTierFromPages, globalCodexPct, pickChestPage } from '../rules/codexBook';
import { generateDungeon, pathFromStart } from '../rules/dungeonGenerator';
import {
  buyConsumable,
  forgeMasterPiece,
  addForgeResource,
  qualityFromChestTier,
  rollChestLoot,
  applyChestLoot
} from '../rules/economy';
import { addItemToInventory, applyOrnnUpgrade, equipItem, getItemAttribute, getItemEffectiveStats } from '../rules/equipment';
import { addMana, gainManaOnSwordHit, regenMana, trySpendMana } from '../rules/mana';
import { SeededRng } from '../rules/prng';
import { chooseSkill, grantXp, levelForXp, skillChoiceOptions } from '../rules/progression';
import { createRunState } from '../rules/runState';
import { canCastSkill, computeSkillStats } from '../rules/skills';
import { computeDamageTaken, computePlayerStats, levelGrowthMultiplier } from '../rules/stats';
import { estimateFloorXp } from '../rules/xpEstimate';

describe('Pipeline de estadísticas', () => {
  it('reproduce el estado inicial v0.5 (100 HP, 28 de espada, 245 de velocidad)', () => {
    const run = createRunState();
    const s = computePlayerStats(run);
    expect(s.maxHp).toBe(100);
    expect(s.swordDamage).toBe(28);
    expect(s.moveSpeed).toBe(245);
    expect(s.shield).not.toBeNull();
  });

  it('aplica base → nivel → equipo → bendiciones en orden fijo y con topes', () => {
    const run = createRunState();
    run.level = 5;
    const growth = levelGrowthMultiplier(5);
    const armor = addItemToInventory(run, 'armor_cobre', 'COMUN');
    equipItem(run, armor.uid);
    run.blessings.damage = 4;
    const s = computePlayerStats(run);
    // El crecimiento por nivel solo escala la BASE, no el equipo ni las bendiciones
    expect(s.maxHp).toBe(Math.round(100 * growth + 10));
    expect(s.swordDamage).toBe(Math.round(24 * growth + 4 + 4));
    expect(s.defense).toBe(2);

    // Tope de defensa
    for (let i = 0; i < 10; i++) run.blessings.maxHp += 0;
    const many = addItemToInventory(run, 'armor_escamas', 'RARO');
    equipItem(run, many.uid);
    expect(computePlayerStats(run).defense).toBeLessThanOrEqual(BALANCE.player.maxDefense);
  });

  it('el daño recibido respeta defensa, bloqueo y daño mínimo', () => {
    expect(computeDamageTaken(14, 0, 0)).toBe(14);
    expect(computeDamageTaken(14, 2, 0)).toBe(12);
    expect(computeDamageTaken(14, 0, 100)).toBe(0);
    expect(computeDamageTaken(14, 5, 80)).toBe(BALANCE.player.minDamageTaken);
  });
});

describe('Regla de mejora tipo Ornn', () => {
  it('reparte el presupuesto según el peso de cada estadística', () => {
    const up = applyOrnnUpgrade({ damage: 6, maxHp: 10 }, ['damage', 'maxHp'], 60, { damage: 10, maxHp: 2 });
    // vp: damage 60, maxHp 20 → parte 0.75 / 0.25 → +4.5 dmg, +7.5 hp
    expect(up.damage).toBe(Math.round(6 + 4.5));
    expect(up.maxHp).toBe(Math.round(10 + 7.5));
  });

  it('Raro (Tier II) mejora y Épico (Tier III) hereda el Tier II y añade atributo', () => {
    const run = createRunState();
    const common = addItemToInventory(run, 'sword_maestra', 'COMUN');
    const rare = addItemToInventory(run, 'sword_maestra', 'RARO');
    const epic = addItemToInventory(run, 'sword_maestra', 'EPICO');
    expect(getItemEffectiveStats(rare).damage!).toBeGreaterThan(getItemEffectiveStats(common).damage!);
    expect(getItemEffectiveStats(epic)).toEqual(getItemEffectiveStats(rare));
    expect(getItemAttribute(rare)).toBeNull();
    expect(getItemAttribute(epic)).toBe('ONDA_FINAL');
  });

  it('el costo de maná baja (menos es mejor) en habilidades Tier II', () => {
    const run = createRunState();
    run.skillsUnlocked.push('embiste');
    const t1 = computeSkillStats(run, 'embiste');
    addPage(run, 'chavin_templo');
    addPage(run, 'chavin_lanzon');
    const t2 = computeSkillStats(run, 'embiste');
    expect(t1.tier).toBe(1);
    expect(t2.tier).toBe(2);
    expect(t2.manaCost).toBeLessThan(t1.manaCost);
    expect(t2.damage).toBeGreaterThan(t1.damage);
  });
});

describe('Catálogo de equipo', () => {
  it('tiene 5 diseños estándar + 1 maestro por tipo', () => {
    for (const slot of ['sword', 'armor', 'shield'] as const) {
      const ofSlot = ITEM_CATALOG.filter((d) => d.slot === slot);
      expect(ofSlot.filter((d) => !d.master)).toHaveLength(5);
      expect(ofSlot.filter((d) => d.master)).toHaveLength(1);
      expect(ofSlot.find((d) => d.master)!.tier3Attribute).toBeDefined();
    }
  });
});

describe('XP, niveles y elección de habilidades (3/5/8/10)', () => {
  it('la curva es creciente y el nivel nunca supera el tope', () => {
    const t = BALANCE.levels.xpToReach;
    for (let l = 3; l <= BALANCE.levels.maxLevel; l++) {
      expect(t[l] - t[l - 1]).toBeGreaterThan(0);
    }
    expect(levelForXp(999999)).toBe(BALANCE.levels.maxLevel);
    const run = createRunState();
    grantXp(run, 999999);
    expect(run.level).toBe(BALANCE.levels.maxLevel);
  });

  it('niv. 3, 5 y 8 dejan una elección; niv. 10 da la definitiva', () => {
    const run = createRunState();
    const r = grantXp(run, BALANCE.levels.xpToReach[3]);
    expect(r.levelsGained).toEqual([2, 3]);
    expect(run.pendingSkillChoices).toBe(1);
    expect(skillChoiceOptions(run)).toEqual(['embiste', 'sierra', 'tajo']);
    expect(chooseSkill(run, 'juicio')).toBe(false);
    expect(chooseSkill(run, 'sierra')).toBe(true);
    expect(skillChoiceOptions(run)).toEqual(['embiste', 'tajo']);
    expect(chooseSkill(run, 'tajo')).toBe(false); // sin elección pendiente

    grantXp(run, BALANCE.levels.xpToReach[5] - run.xp);
    expect(run.pendingSkillChoices).toBe(1);
    chooseSkill(run, 'tajo');
    grantXp(run, BALANCE.levels.xpToReach[8] - run.xp);
    expect(skillChoiceOptions(run)).toEqual(['embiste']);
    chooseSkill(run, 'embiste');
    expect(run.skillsUnlocked).not.toContain('juicio');
    const ult = grantXp(run, BALANCE.levels.xpToReach[10] - run.xp);
    expect(ult.ultimateUnlocked).toBe(true);
    expect(run.skillsUnlocked).toContain('juicio');
  });

  it('subir de nivel aumenta vida máxima y actual de forma moderada', () => {
    const run = createRunState();
    run.hp = 50;
    grantXp(run, BALANCE.levels.xpToReach[2]);
    expect(run.hp).toBe(53);
    expect(computePlayerStats(run).maxHp).toBe(103);
  });

  it('curva calibrada: ~nivel 9 al terminar el Piso III y 10 a mitad del Piso IV', () => {
    const SEEDS = 25;
    const CLEAR_RATIO = 0.85; // el jugador no siempre limpia todas las salas
    let sumAfterF3 = 0;
    let sumMidF4 = 0;
    let sumFullF3 = 0;
    for (let i = 0; i < SEEDS; i++) {
      let xp = 0;
      let full = 0;
      for (let f = 1; f <= 3; f++) {
        const e = estimateFloorXp(generateDungeon(`xp-curve-${i}`, { floor: f }));
        xp += e.rooms * CLEAR_RATIO + e.boss;
        full += e.total;
      }
      sumAfterF3 += xp;
      sumFullF3 += full;
      const f4 = estimateFloorXp(generateDungeon(`xp-curve-${i}`, { floor: 4 }));
      sumMidF4 += xp + f4.rooms * CLEAR_RATIO * 0.5;
    }
    expect(levelForXp(sumAfterF3 / SEEDS)).toBeGreaterThanOrEqual(9);
    // Ni limpiando todo se llega a 10 antes de pisar el Piso IV
    expect(levelForXp(sumFullF3 / SEEDS)).toBeLessThan(10);
    expect(levelForXp(sumMidF4 / SEEDS)).toBe(10);
  });
});

describe('Maná', () => {
  it('recarga por golpe (potenciada por el Códice), regen fuera de combate y gasto', () => {
    const run = createRunState();
    run.mana = 0;
    const base = gainManaOnSwordHit(run);
    expect(base).toBeCloseTo(BALANCE.mana.perSwordHit);
    for (const p of CODEX_PAGES) addPage(run, p.id);
    run.mana = 0;
    expect(gainManaOnSwordHit(run)).toBeGreaterThan(base);

    run.mana = 0;
    regenMana(run, 1000, true);
    expect(run.mana).toBe(0);
    regenMana(run, 1000, false);
    expect(run.mana).toBeCloseTo(BALANCE.mana.regenOutOfCombatPerSec);

    run.mana = 10;
    expect(trySpendMana(run, 20)).toBe(false);
    addMana(run, 500);
    expect(run.mana).toBe(BALANCE.mana.max);
    expect(trySpendMana(run, 20)).toBe(true);
    expect(run.mana).toBe(80);
  });

  it('la definitiva exige la barra llena', () => {
    const run = createRunState();
    run.skillsUnlocked.push('juicio');
    run.mana = 99;
    expect(canCastSkill(run, 'juicio', 0)).toBe(false);
    run.mana = 100;
    expect(canCastSkill(run, 'juicio', 0)).toBe(true);
    expect(canCastSkill(run, 'juicio', 300)).toBe(false);
    expect(computeSkillStats(run, 'juicio').manaCost).toBe(100);
  });
});

describe('Afinidad del Códice', () => {
  it('Tier II al 50% (2 hojas) y Tier III al 100% (4 hojas); +3% por hoja', () => {
    expect(affinityTierFromPages(0)).toBe(1);
    expect(affinityTierFromPages(1)).toBe(1);
    expect(affinityTierFromPages(2)).toBe(2);
    expect(affinityTierFromPages(3)).toBe(2);
    expect(affinityTierFromPages(4)).toBe(3);

    const run = createRunState();
    run.skillsUnlocked.push('tajo');
    const t0 = computeSkillStats(run, 'tajo');
    addPage(run, 'mochica_valles');
    const t1 = computeSkillStats(run, 'tajo');
    expect(t1.tier).toBe(1);
    expect(t1.damage).toBe(Math.round(SKILL_BY_ID.tajo.base.damage * 1.03));
    expect(t0.damage).toBe(SKILL_BY_ID.tajo.base.damage);
    for (const id of ['mochica_huacos', 'mochica_huacas', 'mochica_sipan']) addPage(run, id);
    const t3 = computeSkillStats(run, 'tajo');
    expect(t3.tier).toBe(3);
    expect(t3.hasTier3).toBe(true);
    // Hojas de OTRA sección no afectan a esta habilidad
    const run2 = createRunState();
    addPage(run2, 'inca_cusco');
    addPage(run2, 'inca_inti');
    expect(computeSkillStats(run2, 'tajo').tier).toBe(1);
    expect(globalCodexPct(run2)).toBeGreaterThan(0);
  });
});

describe('Cofres, tienda y forja', () => {
  it('el cofre entrega la hoja clave preasignada y, si ya la tienes, otra que falte', () => {
    const run = createRunState();
    const rng = new SeededRng('chest');
    expect(pickChestPage(run, 'hoja_cronologia', rng)).toBe('hoja_cronologia');
    addPage(run, 'hoja_cronologia');
    const next = pickChestPage(run, 'hoja_cronologia', rng);
    expect(next).not.toBe('hoja_cronologia');
    expect(next).not.toBeNull();

    const loot = rollChestLoot(run, 'treasure', rng, 'hoja_regiones', 1);
    expect(loot.gold).toBeGreaterThan(0);
    expect(loot.item).not.toBeNull();
    expect(ITEM_BY_ID[loot.item!.defId].master).toBeFalsy();
    expect(['COMUN', 'RARO']).toContain(loot.item!.rarity);
    applyChestLoot(run, loot);
    expect(run.pagesOwned).toContain('hoja_regiones');
  });

  it('no se puede comprar sin oro y el oro nunca queda negativo', () => {
    const run = createRunState();
    run.gold = 10;
    expect(buyConsumable(run, 'potion')).toEqual({ ok: false, reason: 'NO_GOLD' });
    expect(run.gold).toBe(10);
    run.gold = 1000;
    run.consumables.potion = 0;
    expect(buyConsumable(run, 'potion').ok).toBe(true);
    expect(run.consumables.potion).toBe(1);
    run.consumables.potion = BALANCE.economy.maxPotions;
    expect(buyConsumable(run, 'potion').reason).toBe('FULL');
    expect(run.gold).toBeGreaterThanOrEqual(0);
  });

  it('calidad del recurso → rareza de la pieza maestra (Épica, Rara, Común)', () => {
    expect(qualityFromChestTier('EPICO')).toBe('EPICO');
    expect(qualityFromChestTier('RARO')).toBe('RARO');
    expect(qualityFromChestTier('COMUN')).toBe('COMUN');

    const run = createRunState();
    run.gold = 0;
    const res = addForgeResource(run, 'EPICO', 1);
    expect(forgeMasterPiece(run, 'shield', res.uid)).toEqual({ ok: false, reason: 'NO_GOLD' });
    run.gold = 500;
    const forged = forgeMasterPiece(run, 'shield', res.uid);
    expect(forged.ok).toBe(true);
    expect(forged.item!.defId).toBe('shield_maestro');
    expect(forged.item!.rarity).toBe('EPICO');
    expect(run.resources).toHaveLength(0);
    expect(forgeMasterPiece(run, 'shield', res.uid).reason).toBe('NO_RESOURCE');
  });
});

describe('Generador v0.6: hojas clave, criaturillas y Piso IV', () => {
  it('cada acertijo y cada jefe tiene su hoja clave alcanzable ANTES (25 semillas, 4 pisos)', () => {
    for (let i = 1; i <= 25; i++) {
      for (let floor = 1; floor <= 4; floor++) {
        const map = generateDungeon(`key-pages-${i}`, { floor });
        // Las salas de preguntas (v0.5.0) no piden hoja clave: usan las hojas de la Crónica
        const targets = map.roomList.filter((r) => (r.kind === 'PUZZLE' && r.puzzle) || r.kind === 'BOSS');
        for (const target of targets) {
          const pageId = target.requiredPageId!;
          expect(pageId).toBeDefined();
          if (target.kind === 'PUZZLE') expect(pageId).toBe(KEY_PAGE_FOR_PUZZLE[target.puzzle!.kind]);
          else expect(pageId).toBe(floor === 4 ? KEY_PAGE_FINAL : KEY_PAGE_SEALS);

          if (map.startPageIds.includes(pageId)) continue;
          // v0.22.3: una hoja puede estar en varios cofres (dos salas que la piden); basta con uno antes
          const holders = map.roomList.filter((r) => r.keyPageId === pageId);
          expect(holders.length, `hoja ${pageId} sin cofre en ${map.seed} piso ${floor}`).toBeGreaterThan(0);
          // El portador nunca está "detrás" de la sala que la necesita
          // (se ignora la Sala Secreta: es un atajo oculto que el jugador puede no haber descubierto)
          const pathToTarget = pathFromStart(map.rooms, map.startRoomId, target.id, ['SECRET']).map((r) => r.id);
          const before = holders.filter((holder) => {
            const pathToHolder = pathFromStart(map.rooms, map.startRoomId, holder.id, ['SECRET']).map((r) => r.id);
            if (pathToHolder.includes(target.id)) return false;
            if (holder.kind === 'COMBAT') return pathToTarget.includes(holder.id) && holder.rewardChest !== undefined;
            if (holder.kind === 'CHEST') return holder.distanceFromStart <= target.distanceFromStart;
            return holder.kind === 'SANCTUARY';
          });
          expect(before.length, `hoja ${pageId} no está antes de ${target.id} en ${map.seed} piso ${floor}`).toBeGreaterThan(0);
        }
      }
    }
  });

  it('solo las criaturillas salen de arbustos; lobos y cuervos aparecen en salas salvajes', () => {
    let wildRooms = 0;
    for (let i = 1; i <= 25; i++) {
      for (let floor = 1; floor <= 4; floor++) {
        const map = generateDungeon(`wild-${i}`, { floor });
        for (const r of map.roomList) {
          for (const b of r.bushes) expect(isCriaturilla(b.spawnKind)).toBe(true);
          const tpl = r.combatTemplate;
          if (!tpl) continue;
          const kinds = tpl.initialEnemies.map((e) => e.kind);
          if (tpl.wildGroup) {
            wildRooms++;
            const wildKind = tpl.wildGroup === 'wolf_pack' ? 'wolf' : 'crow';
            expect(kinds.filter((k) => k === wildKind).length).toBeGreaterThanOrEqual(2);
            expect(r.distanceFromStart).toBeGreaterThanOrEqual(2);
          } else {
            expect(kinds.every((k) => isCriaturilla(k))).toBe(true);
          }
        }
      }
    }
    expect(wildRooms).toBeGreaterThan(20);
  });

  it('el Piso IV tiene al jefe final Amaru', () => {
    const map = generateDungeon('FINAL-1', { floor: 4 });
    expect(map.bossProfile.archetypeId).toBe('AMARU_FINAL');
    expect(map.bossProfile.isFinal).toBe(true);
    expect(map.bossProfile.maxHp).toBe(BALANCE.finalBoss.maxHp);
  });
});
