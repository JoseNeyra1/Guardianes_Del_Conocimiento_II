import { describe, expect, it } from 'vitest';
import { BALANCE } from '../data/balanceConfig';
import { pagesOfSection } from '../data/codexPages';
import { SKILL_BY_ID, type SkillId } from '../data/skillCatalog';
import { buildFloorBossProfile, FINAL_FLOOR } from '../rules/dungeonGenerator';
import { SeededRng } from '../rules/prng';
import { STATUS } from '../data/statusCatalog';
import { STATUS_TAG } from '../rules/status';
import { createRunState, type RunState } from '../rules/runState';
import { computeSkillStats } from '../rules/skills';
import { computePlayerStats } from '../rules/stats';
import {
  ROOM_CENTER_X,
  ROOM_CENTER_Y,
  WarriorKitSim,
  advanceTime,
  boundsFromBox,
  createPlayer,
  createWorld,
  setPlayerBounds,
  spawnBoss,
  spawnEnemy,
  stepEnemies,
  storeDamage,
  tickPlayerTimers,
  type ClassFx,
  type SimWorld
} from '../sim';

/** v0.20.1–0.20.2: Tier III del guerrero: Provocar, Castigo, Giro (torbellino) y Salto (tierra rota). */
const ROOM = boundsFromBox(184, 176, 832, 448);
const K = BALANCE.warrior.castigo;
const D = BALANCE.storedDamage;

function rig(skills: SkillId[], tier3: boolean, roomKind = 'COMBAT', x = 300, y = 400): { w: SimWorld; kit: WarriorKitSim; run: RunState } {
  const w = createWorld({ seed: 'guerrero-t3', bounds: ROOM, solids: [] });
  setPlayerBounds(w, ROOM);
  const p = createPlayer(w, 'local', x, y);
  const run = createRunState('guerrero');
  run.skillsUnlocked = skills;
  if (tier3) run.pagesOwned = skills.flatMap((id) => pagesOfSection(SKILL_BY_ID[id].affinity).map((pg) => pg.id));
  run.mana = 200;
  const kit = new WarriorKitSim(
    { world: () => w, run: () => run, stats: () => computePlayerStats(run), roomKind: () => roomKind, puzzleSwordHit: () => false },
    p
  );
  return { w, kit, run };
}

const fxOf = (w: SimWorld): ClassFx[] => w.events.flatMap((e) => (e.type === 'classFx' ? [e.fx] : []));

/** Avanza el kit, los temporizadores del jugador y el reloj `ms`. */
function tick(w: SimWorld, kit: WarriorKitSim, ms: number): void {
  for (let t = 0; t < ms; t += w.stepMs) {
    kit.step(w.stepMs);
    tickPlayerTimers(kit.player.state, w.stepMs);
    advanceTime(w);
  }
}

describe('Tier III del guerrero: Provocar y Castigo (v0.20.1)', () => {
  it('con las hojas de su sección llegan a Tier III, y las fichas lo describen', () => {
    const { run } = rig(['provocar', 'castigo'], true);
    for (const id of ['provocar', 'castigo'] as const) {
      expect(computeSkillStats(run, id).hasTier3).toBe(true);
      expect(SKILL_BY_ID[id].tier3Text).not.toMatch(/desactivada/);
    }
  });

  it('Provocar Tier III: los provocados quedan vulnerables lo que dura la furia', () => {
    const { w, kit, run } = rig(['provocar'], true);
    const st = computeSkillStats(run, 'provocar');
    const near = spawnEnemy(w, 300 + st.range - 20, 400, 'melee');
    const far = spawnEnemy(w, 300 + st.range + 150, 400, 'melee');
    kit.skillDown('provocar');
    expect(near.status.has(STATUS_TAG.taunted)).toBe(true);
    expect(near.status.has(STATUS_TAG.vulnerable)).toBe(true);
    expect(far.status.has(STATUS_TAG.vulnerable)).toBe(false);
    expect(fxOf(w).some((f) => f.k === 'floatText' && f.text.startsWith('¡QUIEBRA!'))).toBe(true);
    // Sigue vulnerable casi hasta el final de la furia, y luego deja de estarlo
    for (let t = 0; t < st.durationMs - 100; t += w.stepMs) near.status.tick(w.stepMs);
    expect(near.status.has(STATUS_TAG.vulnerable)).toBe(true);
    for (let t = 0; t < 200; t += w.stepMs) near.status.tick(w.stepMs);
    expect(near.status.has(STATUS_TAG.vulnerable)).toBe(false);
  });

  it('Provocar sin Tier III no deja vulnerable', () => {
    const { w, kit } = rig(['provocar'], false);
    const e = spawnEnemy(w, 360, 400, 'melee');
    kit.skillDown('provocar');
    expect(e.status.has(STATUS_TAG.taunted)).toBe(true);
    expect(e.status.has(STATUS_TAG.vulnerable)).toBe(false);
  });

  it('Provocar Tier III deja vulnerable al jefe, también al final', () => {
    const { w, kit } = rig(['provocar'], true, 'BOSS', ROOM_CENTER_X, ROOM_CENTER_Y + 100);
    const b = spawnBoss(w, buildFloorBossProfile(FINAL_FLOOR, new SeededRng('amaru-quiebra')));
    kit.skillDown('provocar');
    expect(b.status.has(STATUS_TAG.taunted)).toBe(true);
    expect(b.status.has(STATUS_TAG.vulnerable)).toBe(true);
  });

  it('Castigo Tier III: lo acumulado no baja con el tiempo', () => {
    const { w, kit } = rig(['castigo'], true);
    storeDamage(kit.player.state, 100, 200);
    tick(w, kit, D.idleMs + 5000);
    expect(kit.player.state.storedDamage).toBe(100);
  });

  it('Castigo sin Tier III: lo acumulado baja tras la espera', () => {
    const { w, kit } = rig(['castigo'], false);
    storeDamage(kit.player.state, 100, 200);
    tick(w, kit, D.idleMs + 1000);
    expect(kit.player.state.storedDamage).toBeLessThan(90);
  });

  it('Castigo Tier III aturde 0,6 s a los que toca; sin Tier III no aturde', () => {
    for (const tier3 of [true, false]) {
      const { w, kit } = rig(['castigo'], tier3);
      const e = spawnEnemy(w, 420, 400, 'melee');
      e.hp = e.maxHp = 5000;
      kit.aim = 0;
      storeDamage(kit.player.state, 40, 200);
      kit.skillDown('castigo');
      expect(e.hp).toBeLessThan(5000);
      expect(e.status.has(STATUS_TAG.stunned)).toBe(tier3);
      if (!tier3) continue;
      expect(fxOf(w).some((f) => f.k === 'floatText' && f.text.includes('aturde'))).toBe(true);
      for (let t = 0; t < K.tier3StunMs - 50; t += w.stepMs) e.status.tick(w.stepMs);
      expect(e.status.has(STATUS_TAG.stunned)).toBe(true);
      for (let t = 0; t < 100; t += w.stepMs) e.status.tick(w.stepMs);
      expect(e.status.has(STATUS_TAG.stunned)).toBe(false);
    }
  });

  it('Castigo Tier III aturde al jefe de piso (el final no se aturde)', () => {
    for (const [floor, stuns] of [[1, true], [FINAL_FLOOR, false]] as const) {
      const { w, kit } = rig(['castigo'], true, 'BOSS', ROOM_CENTER_X, ROOM_CENTER_Y + 100);
      const b = spawnBoss(w, buildFloorBossProfile(floor, new SeededRng(`castigo-${floor}`)));
      b.state.phase = 'COMBAT';
      kit.aim = Math.atan2(b.body.y - kit.player.body.y, b.body.x - kit.player.body.x);
      storeDamage(kit.player.state, 40, 200);
      const hp = b.state.hp;
      kit.skillDown('castigo');
      expect(b.state.hp).toBeLessThan(hp);
      expect(b.status.has(STATUS_TAG.stunned)).toBe(stuns);
    }
  });
});

describe('Tier III del guerrero: Giro y Salto (v0.20.2)', () => {
  const SP = BALANCE.warrior.spin;
  const J = BALANCE.warrior.salto;

  it('con las hojas de su sección llegan a Tier III, y las fichas lo describen', () => {
    const { run } = rig(['giro', 'salto'], true);
    for (const id of ['giro', 'salto'] as const) {
      expect(computeSkillStats(run, id).hasTier3).toBe(true);
      expect(SKILL_BY_ID[id].tier3Text).not.toMatch(/desactivada/);
    }
  });

  /** Cuántas veces baja la vida de `e` mientras avanza `ms`. */
  function hitsOn(w: SimWorld, kit: WarriorKitSim, e: { hp: number }, ms: number): number {
    let hits = 0;
    let hp = e.hp;
    for (let t = 0; t < ms; t += w.stepMs) {
      tick(w, kit, w.stepMs);
      if (e.hp < hp) hits++;
      hp = e.hp;
    }
    return hits;
  }

  it('Giro Tier III: 3 golpes seguidos, uno cada 0,35 s; sin Tier III, uno', () => {
    for (const [tier3, expected] of [[true, SP.tier3Hits], [false, 1]] as const) {
      const { w, kit } = rig(['giro'], tier3);
      const e = spawnEnemy(w, 360, 400, 'melee');
      e.hp = e.maxHp = 9999;
      kit.skillDown('giro');
      expect(hitsOn(w, kit, e, SP.windupMs + SP.strikeMs * SP.tier3Hits + 200)).toBe(expected);
      expect(kit.sim.spinStrikeMs).toBe(0);
    }
  });

  it('Giro Tier III: quieto al prepararse, se mueve a la mitad mientras gira y luego vuelve a la normal', () => {
    const { w, kit } = rig(['giro'], true);
    kit.skillDown('giro');
    expect(kit.movement()).toEqual({ mode: 'bloqueado' });
    tick(w, kit, SP.windupMs + 20);
    expect(kit.movement()).toEqual({ mode: 'libre', speedFactor: SP.tier3MoveFactor });
    // No hay champi ni mazazo en línea mientras gira
    kit.primary(0);
    expect(kit.player.state.attackCooldownMs).toBe(0);
    tick(w, kit, SP.strikeMs * SP.tier3Hits);
    expect(kit.movement()).toEqual({ mode: 'libre', speedFactor: 1 });
  });

  it('Giro Tier III: cada golpe cura su 5 %', () => {
    const { w, kit, run } = rig(['giro'], true);
    const e = spawnEnemy(w, 360, 400, 'melee');
    e.hp = e.maxHp = 9999;
    run.hp = 10;
    kit.skillDown('giro');
    let heals = 0;
    let hp = run.hp;
    for (let t = 0; t < SP.windupMs + SP.strikeMs * SP.tier3Hits + 100; t += w.stepMs) {
      tick(w, kit, w.stepMs);
      if (run.hp > hp) heals++;
      hp = run.hp;
    }
    expect(heals).toBe(SP.tier3Hits);
  });

  function jump(kit: WarriorKitSim, run: RunState, dist = 120): void {
    run.mana = computePlayerStats(run).maxMana;
    kit.aim = 0;
    kit.aimDist = dist;
    kit.skillDown('salto');
  }

  it('Salto Tier III: al caer deja grietas 3 s que dejan lentos a los que las pisan', () => {
    const { w, kit, run } = rig(['salto'], true);
    jump(kit, run);
    tick(w, kit, J.airMs + 40);
    expect(kit.sim.saltoAir).toBe(false);
    expect(kit.sim.cracks).toHaveLength(1);
    const c = kit.sim.cracks[0];
    expect(c.r).toBe(J.tier3CrackRadius);
    expect(fxOf(w).some((f) => f.k === 'floatText' && f.text === 'Tierra rota')).toBe(true);
    // Un enemigo que llega después a las grietas queda lento; uno de afuera, no
    const inside = spawnEnemy(w, c.x + c.r - 20, c.y, 'melee');
    const outside = spawnEnemy(w, c.x + c.r + 80, c.y, 'melee');
    tick(w, kit, 100);
    expect(inside.status.has(STATUS_TAG.slowed)).toBe(true);
    expect(outside.status.has(STATUS_TAG.slowed)).toBe(false);
    // A los 3 s se acaban
    tick(w, kit, J.tier3CrackMs);
    expect(kit.sim.cracks).toHaveLength(0);
  });

  it('Salto sin Tier III no deja grietas, y cambiar de sala las borra', () => {
    const { w, kit, run } = rig(['salto'], false);
    jump(kit, run);
    tick(w, kit, J.airMs + 40);
    expect(kit.sim.cracks).toHaveLength(0);
    const t3 = rig(['salto'], true);
    jump(t3.kit, t3.run);
    tick(t3.w, t3.kit, J.airMs + 40);
    expect(t3.kit.sim.cracks).toHaveLength(1);
    t3.kit.clear();
    expect(t3.kit.sim.cracks).toHaveLength(0);
  });

  it('lento: el enemigo avanza al 60 % (−40 %)', () => {
    const moved = (slowed: boolean): number => {
      const w = createWorld({ seed: 'lento', bounds: ROOM, solids: [] });
      const e = spawnEnemy(w, 300, 400, 'melee');
      const targets = [{ id: 'g', x: 800, y: 400, hitR: 14, dodging: false }];
      const x0 = e.body.x;
      for (let t = 0; t < 400; t += w.stepMs) {
        if (slowed) e.status.add(STATUS.lento, STATUS.lento.durationMs);
        stepEnemies(w, targets, w.stepMs);
        advanceTime(w);
      }
      return e.body.x - x0;
    };
    const normal = moved(false);
    expect(normal).toBeGreaterThan(20);
    expect(moved(true) / normal).toBeCloseTo(BALANCE.status.slowedSpeedMult, 1);
  });
});
