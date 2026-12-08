import { describe, expect, it } from 'vitest';
import { BALANCE } from '../data/balanceConfig';
import { CLASS_BY_ID } from '../data/classCatalog';
import { choosableSkillsOf, isSkillImplemented } from '../data/skillCatalog';
import { grantXp, skillChoiceOptions } from '../rules/progression';
import { createRunState, type RunState } from '../rules/runState';
import { computePlayerStats } from '../rules/stats';
import {
  WarriorKitSim,
  advanceTime,
  boundsFromBox,
  champiDamage,
  createPlayer,
  createWorld,
  setPlayerBounds,
  spawnEnemy,
  tickPlayerTimers,
  type ClassFx,
  type SimWorld
} from '../sim';

/** v0.18.0: el guerrero inca: catálogo, combo del champi y habilidades todavía sin hacer. */
const ROOM = boundsFromBox(184, 176, 832, 448);
const C = BALANCE.warrior.champi;

function rig(): { w: SimWorld; kit: WarriorKitSim; run: RunState } {
  const w = createWorld({ seed: 'guerrero', bounds: ROOM, solids: [] });
  setPlayerBounds(w, ROOM);
  const p = createPlayer(w, 'local', 300, 400);
  const run = createRunState('guerrero');
  const kit = new WarriorKitSim(
    { world: () => w, run: () => run, stats: () => computePlayerStats(run), roomKind: () => 'COMBAT', puzzleSwordHit: () => false },
    p
  );
  return { w, kit, run };
}

function fxOf(w: SimWorld): ClassFx[] {
  return w.events.flatMap((e) => (e.type === 'classFx' ? [e.fx] : []));
}

/** Avanza el reloj y los temporizadores del jugador `ms` (sin moverlo). */
function wait(w: SimWorld, kit: WarriorKitSim, ms: number): void {
  for (let t = 0; t < ms; t += w.stepMs) {
    tickPlayerTimers(kit.player.state, w.stepMs);
    advanceTime(w);
  }
}

describe('guerrero inca: catálogo', () => {
  it('más vida, más daño (+35 %), más lento y con menos maná que el caballero', () => {
    const s = computePlayerStats(createRunState('guerrero'));
    const k = computePlayerStats(createRunState('caballero'));
    expect(s.maxHp).toBe(140);
    expect(CLASS_BY_ID.guerrero.base.damage).toBe(Math.round(CLASS_BY_ID.caballero.base.damage * 1.35));
    expect(s.swordDamage).toBeGreaterThan(k.swordDamage);
    expect(s.moveSpeed).toBeLessThan(k.moveSpeed);
    expect(s.maxMana).toBe(80);
    expect(s.shield).toBeNull();
  });

  it('sus habilidades no hechas no se ofrecen al subir de nivel ni se otorgan como definitiva', () => {
    for (const id of CLASS_BY_ID.guerrero.skills) expect(isSkillImplemented(id)).toBe(false);
    expect(choosableSkillsOf('guerrero')).toEqual([]);
    const run = createRunState('guerrero');
    const res = grantXp(run, 1e7);
    expect(run.level).toBe(BALANCE.levels.maxLevel);
    expect(res.newSkillChoices).toBe(0);
    expect(run.pendingSkillChoices).toBe(0);
    expect(res.ultimateUnlocked).toBe(false);
    expect(run.skillsUnlocked).toEqual([]);
    expect(skillChoiceOptions(run)).toEqual([]);
  });

  it('las otras clases siguen recibiendo sus 3 elecciones y la definitiva', () => {
    const run = createRunState('pistolero');
    const res = grantXp(run, 1e7);
    expect(res.newSkillChoices).toBe(3);
    expect(res.ultimateUnlocked).toBe(true);
  });
});

describe('guerrero inca: champi', () => {
  it('combo de 2 mazazos iguales, cada uno con 290 ms de espera', () => {
    const { w, kit } = rig();
    const st = kit.player.state;
    kit.primary(0);
    expect(st.attackCooldownMs).toBe(C.hitCooldownMs);
    expect(st.comboIndex).toBe(1);
    kit.primary(0); // todavía en espera: no pasa nada
    expect(st.comboIndex).toBe(1);
    wait(w, kit, C.hitCooldownMs);
    kit.primary(0);
    expect(st.comboIndex).toBe(0); // segundo y último golpe: el combo vuelve a empezar
    expect(st.attackCooldownMs).toBe(C.hitCooldownMs);
    const arcs = fxOf(w).filter((f) => f.k === 'maceArc');
    expect(arcs).toHaveLength(2);
  });

  it('la cabeza del mazo (el último tramo del alcance) pega ×1,3', () => {
    expect(champiDamage(32, C.sweetSpotFrom - 1)).toEqual({ damage: 32, sweet: false });
    expect(champiDamage(32, C.sweetSpotFrom)).toEqual({ damage: Math.round(32 * C.sweetSpotMult), sweet: true });
  });

  it('pega a lo cerca y a lo lejos del arco, más a lo lejos, y empuja más que la espada', () => {
    const { w, kit, run } = rig();
    const base = computePlayerStats(run).swordDamage;
    const near = spawnEnemy(w, 340, 400, 'melee');
    const far = spawnEnemy(w, 300 + C.radius, 400, 'melee');
    const nearHp = near.hp;
    const farHp = far.hp;
    kit.primary(0);
    expect(nearHp - near.hp).toBe(base);
    expect(farHp - far.hp).toBe(Math.round(base * C.sweetSpotMult));
    expect(Math.hypot(far.body.vx, far.body.vy)).toBeCloseTo(C.knockback, 0);
    expect(C.knockback).toBeGreaterThan(290);
  });

  it('no alcanza lo que está detrás ni más allá del alcance', () => {
    const { w, kit } = rig();
    const behind = spawnEnemy(w, 240, 400, 'melee');
    const beyond = spawnEnemy(w, 300 + C.radius + 60, 400, 'melee');
    const hp = [behind.hp, beyond.hp];
    kit.primary(0);
    expect([behind.hp, beyond.hp]).toEqual(hp);
  });
});
