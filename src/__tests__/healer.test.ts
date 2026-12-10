import { describe, expect, it } from 'vitest';
import { BALANCE } from '../data/balanceConfig';
import { CLASS_BY_ID } from '../data/classCatalog';
import { SKILL_BY_ID, choosableSkillsOf, isSkillImplemented } from '../data/skillCatalog';
import { skillChoiceOptions } from '../rules/progression';
import { createRunState, type RunState } from '../rules/runState';
import { computePlayerStats } from '../rules/stats';
import {
  HealerKitSim,
  ROOM_CENTER_X,
  ROOM_CENTER_Y,
  enterMatchRoom,
  addMatchPlayer,
  advanceTime,
  boundsFromBox,
  createMatch,
  createPlayer,
  createWorld,
  kitOf,
  runOf,
  setPlayerBounds,
  spawnEnemy,
  type ClassFx,
  type SimPlayer,
  type SimWorld
} from '../sim';

/** v0.23.0: el curandero del Yanantin: catálogo, báculo dual, cambio de postura y cargas. */
const ROOM = boundsFromBox(184, 176, 832, 448);
const S = BALANCE.healer.staff;

interface Rig {
  w: SimWorld;
  kit: HealerKitSim;
  run: RunState;
  ally: SimPlayer;
  allyRun: RunState;
}

function rig(x = 300, y = 400): Rig {
  const w = createWorld({ seed: 'curandero', bounds: ROOM, solids: [] });
  setPlayerBounds(w, ROOM);
  const p = createPlayer(w, 'local', x, y);
  const ally = createPlayer(w, 'aliado', x + 200, y);
  const run = createRunState('curandero');
  const allyRun = createRunState('caballero');
  const runs: Record<string, RunState> = { local: run, aliado: allyRun };
  const maxOf = (id: string) => computePlayerStats(runs[id]).maxHp;
  const kit = new HealerKitSim(
    {
      world: () => w,
      run: () => run,
      stats: () => computePlayerStats(run),
      roomKind: () => 'COMBAT',
      puzzleSwordHit: () => false,
      healPlayer: (id, amount) => {
        const r = runs[id];
        const before = r.hp;
        r.hp = Math.min(maxOf(id), r.hp + amount);
        return r.hp - before;
      },
      missingHp: (id) => maxOf(id) - runs[id].hp
    },
    p
  );
  return { w, kit, run, ally, allyRun };
}

function fxOf(w: SimWorld): ClassFx[] {
  return w.events.flatMap((e) => (e.type === 'classFx' ? [e.fx] : []));
}

function tick(w: SimWorld, kit: HealerKitSim, ms: number): void {
  for (let t = 0; t < ms; t += w.stepMs) {
    kit.step(w.stepMs);
    advanceTime(w);
  }
}

describe('curandero: catálogo', () => {
  it('tiene las cifras de la ficha y la sprite LPC', () => {
    const c = CLASS_BY_ID.curandero;
    expect(c.base).toEqual({ maxHp: 90, damage: 18, moveSpeed: 250, maxMana: 120 });
    expect(c.sheet.url).toBe('lpc/healer.png');
    expect(c.skills).toEqual(['urna', 'atado', 'espejos', 'altar']);
    expect(c.skills.map((id) => SKILL_BY_ID[id].affinity)).toEqual(['chavin', 'paracas', 'mochica', 'inca']);
    expect(c.description).toContain('Gracia ☀ cura y Condena ☾ daña');
  });

  it('sus habilidades aún no se ofrecen al subir de nivel', () => {
    for (const id of CLASS_BY_ID.curandero.skills) expect(isSkillImplemented(id)).toBe(false);
    expect(choosableSkillsOf('curandero')).toEqual([]);
    const run = createRunState('curandero');
    expect(skillChoiceOptions(run)).toEqual([]);
  });
});

describe('curandero: báculo dual', () => {
  it('Condena: daña al primer enemigo y da maná; un disparo cada 330 ms', () => {
    const { w, kit, run } = rig();
    const e = spawnEnemy(w, 420, 400, 'melee');
    const hp = e.hp;
    run.mana = 0;
    expect(kit.sim.stance).toBe('condena');
    kit.primary(0);
    kit.primary(0);
    expect(kit.sim.bolts).toHaveLength(1);
    tick(w, kit, 400);
    expect(e.hp).toBe(hp - computePlayerStats(run).swordDamage);
    expect(run.mana).toBe(S.manaPerCondenaHit);
    kit.primary(0);
    expect(kit.sim.bolts).toHaveLength(1);
  });

  it('Condena no afecta a los aliados', () => {
    const { w, kit, ally, allyRun } = rig();
    allyRun.hp = 50;
    kit.primary(0);
    tick(w, kit, 1500);
    expect(allyRun.hp).toBe(50);
    expect(ally.downed).toBe(false);
  });

  it('Gracia atraviesa enemigos y cura 6 al aliado herido; el curandero recupera 2 y gana maná', () => {
    const { w, kit, run, allyRun } = rig();
    const e = spawnEnemy(w, 400, 400, 'melee');
    const hp = e.hp;
    kit.secondaryDown();
    expect(kit.sim.stance).toBe('gracia');
    allyRun.hp = 50;
    run.hp = 80;
    run.mana = 0;
    kit.primary(0);
    tick(w, kit, 800);
    expect(e.hp).toBe(hp);
    expect(allyRun.hp).toBe(50 + S.graciaHeal);
    expect(run.hp).toBe(80 + S.selfHeal);
    expect(run.mana).toBe(S.manaPerGraciaHeal);
    expect(kit.sim.bolts).toHaveLength(0);
    expect(fxOf(w).some((f) => f.k === 'floatText' && f.text === `+${S.graciaHeal}`)).toBe(true);
  });

  it('Gracia no se gasta en un aliado con la vida llena', () => {
    const { w, kit, run } = rig();
    kit.secondaryDown();
    run.mana = 0;
    kit.primary(0);
    tick(w, kit, 300 + (200 / S.boltSpeed) * 1000);
    expect(kit.sim.bolts).toHaveLength(1);
    expect(run.mana).toBe(0);
  });

  it('el proyectil se apaga al pasar su alcance', () => {
    const { w, kit } = rig(200, 300);
    kit.primary(0);
    tick(w, kit, ((S.range + 40) / S.boltSpeed) * 1000);
    expect(kit.sim.bolts).toHaveLength(0);
  });
});

describe('curandero: postura y cargas', () => {
  it('el clic derecho cambia la postura al instante, sin enfriamiento', () => {
    const { kit } = rig();
    kit.secondaryDown();
    kit.secondaryDown();
    kit.secondaryDown();
    expect(kit.sim.stance).toBe('gracia');
  });

  it('cada disparo guarda su símbolo y quedan las 3 últimas', () => {
    const { w, kit } = rig();
    const shoot = () => {
      kit.primary(Math.PI / 2);
      tick(w, kit, S.fireCooldownMs + 20);
    };
    shoot();
    expect(kit.sim.charges).toEqual(['condena']);
    kit.secondaryDown();
    shoot();
    shoot();
    kit.secondaryDown();
    shoot();
    expect(kit.sim.charges).toEqual(['gracia', 'gracia', 'condena']);
  });

  it('al cambiar de sala se van los proyectiles pero no las cargas', () => {
    const { kit } = rig();
    kit.primary(0);
    kit.clear();
    expect(kit.sim.bolts).toHaveLength(0);
    expect(kit.sim.charges).toEqual(['condena']);
  });
});

describe('curandero: en la partida', () => {
  it('la Gracia cura a un compañero de la partida', () => {
    const m = createMatch({ seed: 'curandero-coop', classId: 'curandero' });
    const h = addMatchPlayer(m, 'h', 500, 400, 'curandero');
    const a = addMatchPlayer(m, 'a', 540, 400, 'caballero');
    enterMatchRoom(m, m.dungeon.startRoomId);
    h.body.x = ROOM_CENTER_X;
    h.body.y = ROOM_CENTER_Y;
    a.body.x = ROOM_CENTER_X + 60;
    a.body.y = ROOM_CENTER_Y;
    const kit = kitOf(m, h) as HealerKitSim;
    runOf(m, a).hp = 40;
    kit.secondaryDown();
    kit.primary(0);
    for (let t = 0; t < 300; t += m.world.stepMs) kit.step(m.world.stepMs);
    expect(runOf(m, a).hp).toBe(40 + S.graciaHeal);
  });
});
