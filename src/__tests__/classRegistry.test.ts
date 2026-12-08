import { describe, expect, it, vi } from 'vitest';
import { CLASS_CATALOG, type ClassId } from '../data/classCatalog';
import { SKILL_BY_ID, type SkillId } from '../data/skillCatalog';
import { CLASS_VIEWS } from '../game/classes/registry';
import { SAME, diffWire, netFields, writeEntity } from '../net/delta';
import { MatchRunner, SIM_STEPS_PER_TICK } from '../net/matchRunner';
import { applySnapshot, toWire, type MatchSnapshot } from '../net/replica';
import { maxManaOf } from '../rules/mana';
import { BTN, SIM_CLASSES, addMatchPlayer, createMatch, goToRoom, kitNetFields, kitOf, runOf, type PlayerCommand, type SimMatch } from '../sim';

// Las vistas usan Phaser (necesita `window`): aquí solo importa que estén registradas
vi.mock('../game/classes/KnightKit', () => ({ KnightKit: class {} }));
vi.mock('../game/classes/GunslingerKit', () => ({ GunslingerKit: class {} }));

/**
 * v0.14.5: UN MÓDULO POR CLASE. Cada clase tiene su simulación (`SIM_CLASSES`: kit + qué viaja de
 * su estado) y su vista (`CLASS_VIEWS`). Estos tests fijan que ninguna clase quede a medias y que
 * su estado llegue igual al navegador.
 */

const ALL: ClassId[] = CLASS_CATALOG.map((c) => c.id);

describe('registro de clases (v0.14.5)', () => {
  it('cada clase del catálogo tiene simulación, declaración de red y vista', () => {
    for (const id of ALL) {
      expect(SIM_CLASSES[id], id).toBeDefined();
      expect(typeof SIM_CLASSES[id].createKit, id).toBe('function');
      expect(netFields(SIM_CLASSES[id].net).length, id).toBeGreaterThan(0);
      expect(CLASS_VIEWS[id], id).toBeDefined();
    }
    expect(Object.keys(SIM_CLASSES).sort()).toEqual([...ALL].sort());
    expect(Object.keys(CLASS_VIEWS).sort()).toEqual([...ALL].sort());
  });

  it('el kit es de su clase y la declaración cubre todo su estado (salvo `ctx`)', () => {
    for (const id of ALL) {
      const m = createMatch({ seed: 'clases', classId: id });
      const p = addMatchPlayer(m, 'g:a', undefined, undefined, id);
      const kit = kitOf(m, p);
      expect(kit.classId).toBe(id);
      const state = Object.keys(kit.sim).filter((k) => k !== 'ctx').sort();
      expect(Object.keys(SIM_CLASSES[id].net).sort(), id).toEqual(state);
      // Y lo que viaja es lo mismo que mandaba la réplica antes (el estado entero, sin `ctx`)
      expect(writeEntity(kit.sim, kitNetFields(id), toWire)).toEqual(toWire(kit.sim));
    }
  });

  it('con todas las habilidades, el estado de cada kit llega igual al navegador', () => {
    const players = ALL.map((classId, i) => ({ id: `g:${i}`, classId }));
    const r = new MatchRunner({ seed: 'clases-red', classId: players[0].classId, playerId: players[0].id, players });
    r.match.cheats.infiniteHp = true;
    const client = createMatch({ seed: r.match.seed, classId: players[0].classId });
    for (const p of players) addMatchPlayer(client, p.id, undefined, undefined, p.classId);
    const room = Object.values(r.match.dungeon.rooms)
      .sort((a, b) => a.id.localeCompare(b.id))
      .find((x) => x.kind === 'COMBAT' && (x.combatTemplate?.initialEnemies.length ?? 0) > 0);
    if (!room) throw new Error('sin sala de combate');
    goToRoom(r.match, r.flow, room.id, null);

    const allSkills = Object.keys(SKILL_BY_ID) as SkillId[];
    const skillBtns = [BTN.skill1, BTN.skill2, BTN.skill3, BTN.skill4];
    const kitWire = (m: SimMatch) =>
      Object.fromEntries(Object.entries(m.kits).map(([id, k]) => [id, { aim: k.aim, sim: writeEntity(k.sim, kitNetFields(k.classId), toWire) }]));
    let seq = 0;
    let changed = 0;
    let before = kitWire(r.match);
    for (let t = 0; t < 160; t++) {
      for (const p of r.match.players) {
        const run = runOf(r.match, p);
        run.skillsUnlocked = allSkills;
        run.mana = maxManaOf(run);
      }
      players.forEach((p, i) => {
        const cmds: PlayerCommand[] = Array.from({ length: SIM_STEPS_PER_TICK }, () => {
          seq++;
          const a = seq * 0.04 + i;
          // Cada 20 pasos cambia de botón: ataque, secundario y las 4 habilidades (mantenidas un rato)
          const phase = Math.floor(seq / 20) % 6;
          const btn = phase === 0 ? BTN.attack : phase === 1 ? BTN.secondary : skillBtns[phase - 2];
          const first = seq % 20 === 1;
          const last = seq % 20 === 0;
          return { seq, moveX: 0, moveY: 0, aim: a, held: last ? 0 : btn, pressed: first || phase === 0 ? btn : 0, released: last ? btn : 0 };
        });
        r.pushCommands(p.id, cmds);
      });
      r.tick();
      const snap = JSON.parse(JSON.stringify(r.snapshot())) as MatchSnapshot;
      applySnapshot(client, snap);
      const now = kitWire(r.match);
      if (diffWire(before, now) !== SAME) changed++;
      before = now;
      expect(kitWire(client)).toEqual(now);
    }
    // Las habilidades sí se usaron: el estado cambió casi en cada tick
    expect(changed).toBeGreaterThan(100);
  });
});
