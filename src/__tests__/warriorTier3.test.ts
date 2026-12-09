import { describe, expect, it } from 'vitest';
import { BALANCE } from '../data/balanceConfig';
import { pagesOfSection } from '../data/codexPages';
import { SKILL_BY_ID, type SkillId } from '../data/skillCatalog';
import { buildFloorBossProfile, FINAL_FLOOR } from '../rules/dungeonGenerator';
import { SeededRng } from '../rules/prng';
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
  storeDamage,
  tickPlayerTimers,
  type ClassFx,
  type SimWorld
} from '../sim';

/** v0.20.1: Tier III del guerrero: Provocar (grito que quiebra) y Castigo (rencor). */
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
