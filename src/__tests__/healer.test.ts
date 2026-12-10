import { describe, expect, it } from 'vitest';
import { BALANCE } from '../data/balanceConfig';
import { CLASS_BY_ID } from '../data/classCatalog';
import { SKILL_BY_ID, choosableSkillsOf, isSkillImplemented, type SkillId } from '../data/skillCatalog';
import { pagesOfSection } from '../data/codexPages';
import { STATUS_TAG } from '../rules/status';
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
      missingHp: (id) => maxOf(id) - runs[id].hp,
      giveMana: (id, amount) => {
        const before = runs[id].mana;
        runs[id].mana = Math.min(computePlayerStats(runs[id]).maxMana, runs[id].mana + amount);
        return runs[id].mana - before;
      }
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

  it('v0.23.1: la urna y los espejos ya se ofrecen; el atado y el juicio todavía no', () => {
    expect(isSkillImplemented('urna')).toBe(true);
    expect(isSkillImplemented('espejos')).toBe(true);
    expect(isSkillImplemented('atado')).toBe(false);
    expect(isSkillImplemented('altar')).toBe(false);
    expect(choosableSkillsOf('curandero')).toEqual(['urna', 'espejos']);
    const run = createRunState('curandero');
    expect([...skillChoiceOptions(run)].sort()).toEqual(['espejos', 'urna']);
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

/** Desbloquea la habilidad, con maná lleno y (si `tier2`) 2 hojas de su sección. */
function unlock(run: RunState, id: SkillId, tier2 = false): void {
  run.skillsUnlocked = [...run.skillsUnlocked, id];
  run.mana = 120;
  if (tier2) run.pagesOwned = [...run.pagesOwned, ...pagesOfSection(SKILL_BY_ID[id].affinity).slice(0, 2).map((p) => p.id)];
}

describe('curandero: [Q] Urna de Ofrenda (v0.23.1)', () => {
  const U = BALANCE.healer.urna;

  it('se pone en el cursor (hasta 260 px), gasta 25 de maná y toma la postura', () => {
    const { kit, run } = rig();
    unlock(run, 'urna');
    kit.aim = 0;
    kit.aimDist = 500;
    kit.secondaryDown();
    kit.skillDown('urna');
    expect(kit.sim.urns).toHaveLength(1);
    const u = kit.sim.urns[0];
    expect(u.x).toBeCloseTo(300 + U.maxDist);
    expect(u.stance).toBe('gracia');
    expect(u.radius).toBe(110);
    expect(run.mana).toBe(120 - 25);
    expect(kit.cooldownRemaining('urna')).toBe(SKILL_BY_ID.urna.cooldownMs);
    kit.skillDown('urna');
    expect(run.mana).toBe(120 - 25);
  });

  it('sin desbloquear no hace nada y avisa', () => {
    const { w, kit } = rig();
    kit.skillDown('urna');
    expect(kit.sim.urns).toHaveLength(0);
    expect(fxOf(w).some((f) => f.k === 'toast')).toBe(true);
  });

  it('Gracia: cura 4/s y da 2 de maná/s a los jugadores del radio (también al curandero) durante 5 s', () => {
    const { w, kit, run, ally, allyRun } = rig();
    unlock(run, 'urna');
    kit.secondaryDown();
    kit.aim = 0;
    kit.aimDist = 100;
    kit.skillDown('urna');
    ally.body.x = 400;
    run.hp = 50;
    allyRun.hp = 50;
    allyRun.mana = 0;
    const mana0 = run.mana;
    tick(w, kit, 1000);
    expect(allyRun.hp).toBe(54);
    expect(run.hp).toBe(54);
    expect(allyRun.mana).toBeCloseTo(2);
    expect(run.mana).toBeCloseTo(mana0 + 2);
    tick(w, kit, 5000);
    expect(kit.sim.urns).toHaveLength(0);
    expect(allyRun.hp).toBe(70);
  });

  it('Condena: los enemigos del radio van un 35 % más lentos (Tier II: 45 %); los de afuera no', () => {
    for (const tier2 of [false, true]) {
      const { w, kit, run } = rig();
      unlock(run, 'urna', tier2);
      kit.aim = 0;
      kit.aimDist = 200;
      kit.skillDown('urna');
      expect(kit.sim.urns[0].radius).toBe(tier2 ? 140 : 110);
      const near = spawnEnemy(w, 520, 400, 'melee');
      const far = spawnEnemy(w, 750, 400, 'melee');
      tick(w, kit, 100);
      const tag = tier2 ? STATUS_TAG.slowedUrnaStrong : STATUS_TAG.slowedUrna;
      expect(near.status.has(tag)).toBe(true);
      expect(far.status.has(tag)).toBe(false);
    }
  });

  it('Tier II en Gracia: radio 140, cura 6/s y 3 de maná/s', () => {
    const { w, kit, run, ally, allyRun } = rig();
    unlock(run, 'urna', true);
    kit.secondaryDown();
    kit.aim = 0;
    kit.aimDist = 100;
    kit.skillDown('urna');
    ally.body.x = 520;
    allyRun.hp = 50;
    allyRun.mana = 0;
    tick(w, kit, 1000);
    expect(allyRun.hp).toBe(56);
    expect(allyRun.mana).toBeCloseTo(3);
  });
});

describe('curandero: [F] Espejos de Agua (v0.23.1)', () => {
  const M = BALANCE.healer.espejos;

  function tapF(kit: HealerKitSim): void {
    kit.skillDown('espejos');
    kit.skillUp('espejos');
  }

  it('tocar F pone un espejo a 60 px mirando al cursor: 2 cargas de 15 de maná que se recargan en 3 s', () => {
    const { w, kit, run } = rig();
    unlock(run, 'espejos');
    kit.aim = Math.PI / 2;
    tapF(kit);
    expect(kit.sim.mirrors).toHaveLength(1);
    expect(kit.sim.mirrors[0].x).toBeCloseTo(300);
    expect(kit.sim.mirrors[0].y).toBeCloseTo(460);
    expect(kit.sim.mirrors[0].angle).toBeCloseTo(Math.PI / 2);
    tapF(kit);
    tapF(kit);
    expect(kit.sim.mirrors).toHaveLength(2);
    expect(run.mana).toBe(120 - 30);
    expect(kit.cooldownRemaining('espejos')).toBe(SKILL_BY_ID.espejos.cooldownMs);
    tick(w, kit, SKILL_BY_ID.espejos.cooldownMs + 20);
    expect(kit.cooldownRemaining('espejos')).toBe(0);
  });

  it('duran 5 s (Tier II: 7 s)', () => {
    for (const tier2 of [false, true]) {
      const { w, kit, run } = rig();
      unlock(run, 'espejos', tier2);
      tapF(kit);
      tick(w, kit, 5100);
      expect(kit.sim.mirrors).toHaveLength(tier2 ? 1 : 0);
      tick(w, kit, 2000);
      expect(kit.sim.mirrors).toHaveLength(0);
    }
  });

  it('mantener F gira 180° los espejos y no pone otro', () => {
    const { w, kit, run } = rig();
    unlock(run, 'espejos');
    kit.aim = 0;
    tapF(kit);
    kit.skillDown('espejos');
    tick(w, kit, M.holdMs + 40);
    kit.skillUp('espejos');
    expect(kit.sim.mirrors).toHaveLength(1);
    expect(Math.abs(kit.sim.mirrors[0].angle)).toBeCloseTo(Math.PI);
    expect(run.mana).toBe(120 - 15);
  });

  it('un espejo: el proyectil sale por su cara de adelante en abanico de 3 al 70 %', () => {
    const { w, kit, run } = rig();
    unlock(run, 'espejos');
    // Espejo a 60 px a la derecha, mirando hacia abajo: lo que lo cruza sale hacia abajo
    kit.aim = 0;
    tapF(kit);
    kit.sim.mirrors[0].angle = Math.PI / 2;
    tick(w, kit, 400);
    kit.primary(0);
    tick(w, kit, 200);
    const fan = kit.sim.bolts.filter((b) => b.mirrored);
    expect(fan).toHaveLength(3);
    const dmg = computePlayerStats(run).swordDamage;
    for (const b of fan) {
      expect(b.damage).toBe(Math.round(dmg * 0.7));
      expect(b.dirY).toBeGreaterThan(0.9);
    }
  });

  it('el abanico de Gracia cura al 70 % (4 en vez de 6)', () => {
    const { w, kit, run, ally, allyRun } = rig();
    unlock(run, 'espejos');
    kit.aim = 0;
    tapF(kit);
    kit.sim.mirrors[0].angle = Math.PI / 2;
    ally.body.x = 360;
    ally.body.y = 520;
    allyRun.hp = 50;
    kit.secondaryDown();
    tick(w, kit, 400);
    kit.primary(0);
    tick(w, kit, 600);
    expect(allyRun.hp).toBe(54);
  });

  it('dos espejos alineados: rayo de 600 px que atraviesa a todos y hace el doble', () => {
    const { w, kit, run } = rig(250, 400);
    unlock(run, 'espejos');
    kit.aim = 0;
    tapF(kit);
    kit.player.body.x = 350;
    tapF(kit);
    expect(kit.sim.mirrors).toHaveLength(2);
    const a = spawnEnemy(w, 500, 400, 'melee');
    const b = spawnEnemy(w, 600, 400, 'melee');
    const far = spawnEnemy(w, 250 + 60 + 650, 400, 'melee');
    const hpA = a.hp;
    const hpB = b.hp;
    const hpFar = far.hp;
    kit.player.body.x = 250;
    tick(w, kit, 400);
    kit.primary(0);
    tick(w, kit, 200);
    const dmg = computePlayerStats(run).swordDamage * M.beamMult;
    expect(a.hp).toBe(hpA - dmg);
    expect(b.hp).toBe(hpB - dmg);
    expect(far.hp).toBe(hpFar);
    expect(fxOf(w).some((f) => f.k === 'line')).toBe(true);
  });

  it('los espejos no alineados (ejes muy distintos o lejos) no hacen rayo', () => {
    const { w, kit, run } = rig(250, 400);
    unlock(run, 'espejos');
    kit.aim = 0;
    tapF(kit);
    kit.sim.mirrors[0].angle = 0;
    kit.player.body.x = 350;
    kit.aim = Math.PI / 2;
    tapF(kit);
    kit.player.body.x = 250;
    tick(w, kit, 400);
    kit.primary(0);
    tick(w, kit, 200);
    expect(kit.sim.bolts.filter((b) => b.mirrored)).toHaveLength(3);
  });

  it('al cambiar de sala se van la urna y los espejos', () => {
    const { kit, run } = rig();
    unlock(run, 'espejos');
    unlock(run, 'urna');
    tapF(kit);
    kit.skillDown('urna');
    kit.clear();
    expect(kit.sim.mirrors).toHaveLength(0);
    expect(kit.sim.urns).toHaveLength(0);
  });
});
