import { describe, expect, it } from 'vitest';
import { BALANCE } from '../data/balanceConfig';
import { CLASS_BY_ID } from '../data/classCatalog';
import { choosableSkillsOf, isSkillImplemented } from '../data/skillCatalog';
import { grantXp, skillChoiceOptions } from '../rules/progression';
import { buildFloorBossProfile, FINAL_FLOOR, type FloorBossProfile } from '../rules/dungeonGenerator';
import { SeededRng } from '../rules/prng';
import { STATUS_TAG } from '../rules/status';
import { createRunState, type RunState } from '../rules/runState';
import { computePlayerStats } from '../rules/stats';
import {
  ROOM_CENTER_X,
  ROOM_CENTER_Y,
  WarriorKitSim,
  advanceTime,
  damageEnemy,
  slamEffect,
  spawnBoss,
  stepBoss,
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
const S = BALANCE.warrior.slam;

function rig(roomKind = 'COMBAT', x = 300, y = 400): { w: SimWorld; kit: WarriorKitSim; run: RunState } {
  const w = createWorld({ seed: 'guerrero', bounds: ROOM, solids: [] });
  setPlayerBounds(w, ROOM);
  const p = createPlayer(w, 'local', x, y);
  const run = createRunState('guerrero');
  const kit = new WarriorKitSim(
    { world: () => w, run: () => run, stats: () => computePlayerStats(run), roomKind: () => roomKind, puzzleSwordHit: () => false },
    p
  );
  return { w, kit, run };
}

function fxOf(w: SimWorld): ClassFx[] {
  return w.events.flatMap((e) => (e.type === 'classFx' ? [e.fx] : []));
}

/** Avanza el kit (y el mazazo) y el reloj `ms`. */
function tick(w: SimWorld, kit: WarriorKitSim, ms: number): void {
  for (let t = 0; t < ms; t += w.stepMs) {
    kit.step(w.stepMs);
    tickPlayerTimers(kit.player.state, w.stepMs);
    advanceTime(w);
  }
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

describe('guerrero inca: mazazo en línea (v0.18.1)', () => {
  it('aturde de 0,5 s junto al guerrero a 1,5 s en la cabeza del mazo, donde pega ×1,5', () => {
    expect(slamEffect(32, 0)).toEqual({ damage: 32, stunMs: S.stunMinMs, sweet: false });
    expect(slamEffect(32, S.length)).toEqual({ damage: 48, stunMs: S.stunMaxMs, sweet: true });
    const mid = slamEffect(32, (S.length - S.sweetLength) / 2);
    expect(mid.stunMs).toBe((S.stunMinMs + S.stunMaxMs) / 2);
    expect(mid.sweet).toBe(false);
  });

  it('se prepara quieto 0,3 s y golpea la línea: aturde y deja vulnerables a los que toca', () => {
    const { w, kit, run } = rig();
    const base = computePlayerStats(run).swordDamage;
    const near = spawnEnemy(w, 340, 400, 'melee');
    const head = spawnEnemy(w, 300 + S.length - 20, 400, 'melee');
    const side = spawnEnemy(w, 420, 400 + S.width + 40, 'melee');
    const hp = [near.hp, head.hp, side.hp];
    kit.aim = 0;
    kit.secondaryDown();
    expect(kit.movement().mode).toBe('bloqueado');
    kit.primary(0); // sin ataque básico durante el mazazo
    expect(kit.player.state.attackCooldownMs).toBe(0);
    tick(w, kit, S.windupMs - 50);
    expect(near.hp).toBe(hp[0]); // todavía se está preparando
    tick(w, kit, 100);
    expect(hp[0] - near.hp).toBe(base);
    expect(hp[1] - head.hp).toBe(Math.round(base * S.sweetDamageMult));
    expect(side.hp).toBe(hp[2]);
    for (const e of [near, head]) {
      expect(e.status.has(STATUS_TAG.stunned)).toBe(true);
      expect(e.status.has(STATUS_TAG.vulnerable)).toBe(true);
    }
    // La cabeza del mazo aturde más: el de cerca ya se recuperó y el de la punta sigue
    // (los estados los avanza el paso de enemigos: aquí a mano)
    for (let t = 0; t < 900; t += w.stepMs) for (const e of w.enemies) e.status.tick(w.stepMs);
    expect(near.status.has(STATUS_TAG.stunned)).toBe(false);
    expect(head.status.has(STATUS_TAG.stunned)).toBe(true);
    expect(head.status.has(STATUS_TAG.vulnerable)).toBe(true);
    expect(fxOf(w).some((f) => f.k === 'slamCrack')).toBe(true);
  });

  it('vulnerable: recibe ×1,25 de daño', () => {
    const { w, kit } = rig();
    const e = spawnEnemy(w, 360, 400, 'melee');
    kit.secondaryDown();
    tick(w, kit, S.windupMs + 20);
    const before = e.hp;
    damageEnemy(w, e, 40, 0, 0, 0);
    expect(before - e.hp).toBe(40 * BALANCE.status.vulnerableDamageMult);
  });

  it('se reutiliza al terminar el golpe más 54 ms, y entonces se puede mover', () => {
    const { w, kit } = rig();
    kit.secondaryDown();
    tick(w, kit, S.windupMs + S.strikeMs - 20);
    expect(kit.movement().mode).toBe('bloqueado');
    kit.secondaryDown();
    expect(kit.sim.slamWindupMs).toBe(0); // todavía golpeando: no empieza otro
    tick(w, kit, 40);
    expect(kit.movement().mode).toBe('libre');
    kit.secondaryDown();
    expect(kit.sim.slamWindupMs).toBe(0); // en la espera de 54 ms
    tick(w, kit, S.recoveryMs);
    kit.secondaryDown();
    expect(kit.sim.slamWindupMs).toBe(S.windupMs);
  });

  function bossRig(profile: FloorBossProfile) {
    const r = rig('BOSS', ROOM_CENTER_X, ROOM_CENTER_Y + 100);
    const b = spawnBoss(r.w, profile);
    return { ...r, b };
  }

  it('aturde y deja vulnerable a un jefe: quieto y sin atacar', () => {
    const { w, kit, b } = bossRig(buildFloorBossProfile(1, new SeededRng('jefe-guerrero')));
    kit.aim = Math.atan2(b.body.y - kit.player.body.y, b.body.x - kit.player.body.x);
    const hp = b.state.hp;
    kit.secondaryDown();
    tick(w, kit, S.windupMs + 20);
    expect(b.state.hp).toBeLessThan(hp);
    expect(b.status.has(STATUS_TAG.stunned)).toBe(true);
    expect(b.status.has(STATUS_TAG.vulnerable)).toBe(true);
    const x = b.body.x;
    const y = b.body.y;
    const bullets = w.enemyBullets.length;
    for (let t = 0; t < 400; t += w.stepMs) stepBoss(w, kit.player, w.stepMs);
    expect([b.body.x, b.body.y]).toEqual([x, y]);
    expect(w.enemyBullets.length).toBe(bullets);
    const before = b.state.hp;
    kit.ctx.boss()!.damage(40);
    expect(before - b.state.hp).toBe(40 * BALANCE.status.vulnerableDamageMult);
  });

  it('el jefe final recibe el daño y el vulnerable, pero no se aturde', () => {
    const { w, kit, b } = bossRig(buildFloorBossProfile(FINAL_FLOOR, new SeededRng('amaru-guerrero')));
    expect(b.profile.isFinal).toBe(true);
    kit.aim = Math.atan2(b.body.y - kit.player.body.y, b.body.x - kit.player.body.x);
    const hp = b.state.hp;
    kit.secondaryDown();
    tick(w, kit, S.windupMs + 20);
    expect(b.state.hp).toBeLessThan(hp);
    expect(b.status.has(STATUS_TAG.vulnerable)).toBe(true);
    expect(b.status.has(STATUS_TAG.stunned)).toBe(false);
  });
});
