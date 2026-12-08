import { describe, expect, it } from 'vitest';
import { BALANCE } from '../data/balanceConfig';
import { CLASS_BY_ID } from '../data/classCatalog';
import { SKILL_BY_ID, choosableSkillsOf, isSkillImplemented } from '../data/skillCatalog';
import { grantXp, skillChoiceOptions } from '../rules/progression';
import { buildFloorBossProfile, FINAL_FLOOR, type FloorBossProfile } from '../rules/dungeonGenerator';
import { SeededRng } from '../rules/prng';
import { STATUS_TAG } from '../rules/status';
import { STATUS } from '../data/statusCatalog';
import { createRunState, type RunState } from '../rules/runState';
import { computeSkillStats } from '../rules/skills';
import { computePlayerStats } from '../rules/stats';
import {
  ROOM_CENTER_X,
  ROOM_CENTER_Y,
  WarriorKitSim,
  addMatchPlayer,
  advanceTime,
  applyMatchEvent,
  bossTaunter,
  createMatch,
  stepEnemies,
  tauntEnemy,
  damageEnemy,
  slamEffect,
  spinEffect,
  castigoHpMult,
  inCastigo,
  storeDamage,
  saltoLanding,
  stepPlayer,
  emptyCommand,
  enterMatchRoom,
  roomLayout,
  breakRoomRocks,
  setRoomGeometry,
  tileToWorld,
  spawnBoss,
  stepBoss,
  boundsFromBox,
  champiDamage,
  createPlayer,
  createWorld,
  runOf,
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

  it('v0.18.5: sus 4 habilidades están hechas: 3 elecciones y la definitiva (Salto) en el nivel 10', () => {
    for (const id of ['provocar', 'giro', 'castigo', 'salto'] as const) expect(isSkillImplemented(id)).toBe(true);
    expect(choosableSkillsOf('guerrero')).toEqual(['provocar', 'giro', 'castigo']);
    const run = createRunState('guerrero');
    const res = grantXp(run, 1e7);
    expect(run.level).toBe(BALANCE.levels.maxLevel);
    expect(res.newSkillChoices).toBe(3);
    expect(run.pendingSkillChoices).toBe(3);
    expect(res.ultimateUnlocked).toBe(true);
    expect(run.skillsUnlocked).toContain('salto');
    expect(skillChoiceOptions(run)).toEqual(['provocar', 'giro', 'castigo']);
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

describe('guerrero inca: Provocar y furia (v0.18.2)', () => {
  const P = SKILL_BY_ID.provocar;

  function cast(kit: WarriorKitSim, run: RunState): void {
    run.skillsUnlocked = ['provocar'];
    run.mana = 80;
    kit.skillDown('provocar');
  }

  it('grita: furia 5 s, provoca a los del radio (no a los de afuera), gasta maná y se enfría', () => {
    const { w, kit, run } = rig();
    const near = spawnEnemy(w, 300 + P.base.range - 20, 400, 'ranged');
    const far = spawnEnemy(w, 300 + P.base.range + 120, 400, 'melee');
    cast(kit, run);
    expect(kit.sim.furyMs).toBe(P.base.durationMs);
    expect(run.mana).toBe(80 - P.base.manaCost);
    expect(kit.cooldownRemaining('provocar')).toBe(P.cooldownMs);
    expect(near.status.has(STATUS_TAG.taunted)).toBe(true);
    expect(near.tauntedBy).toBe(kit.player.id);
    expect(far.status.has(STATUS_TAG.taunted)).toBe(false);
    // En enfriamiento no vuelve a gritar
    kit.sim.furyMs = 0;
    kit.skillDown('provocar');
    expect(kit.sim.furyMs).toBe(0);
    tick(w, kit, P.cooldownMs);
    kit.skillDown('provocar');
    expect(kit.sim.furyMs).toBe(P.base.durationMs);
  });

  it('sin desbloquear o sin maná, no grita', () => {
    const { kit, run } = rig();
    run.mana = 80;
    kit.skillDown('provocar');
    expect(kit.sim.furyMs).toBe(0);
    run.skillsUnlocked = ['provocar'];
    run.mana = P.base.manaCost - 1;
    kit.skillDown('provocar');
    expect(kit.sim.furyMs).toBe(0);
  });

  it('en furia pega +10 %, y se acaba a los 5 s', () => {
    const { w, kit, run } = rig();
    const base = computePlayerStats(run).swordDamage;
    cast(kit, run);
    const e = spawnEnemy(w, 340, 400, 'melee');
    e.hp = e.maxHp = 1000;
    kit.primary(0);
    expect(1000 - e.hp).toBe(Math.round(base * 1.1));
    tick(w, kit, P.base.durationMs);
    expect(kit.sim.furyMs).toBe(0);
  });

  it('cada enemigo golpeado en la furia que muere cura el 6 % de la vida máxima', () => {
    const { w, kit, run } = rig();
    const maxHp = computePlayerStats(run).maxHp;
    run.hp = 50;
    cast(kit, run);
    const a = spawnEnemy(w, 340, 400, 'melee');
    const b = spawnEnemy(w, 345, 420, 'melee');
    a.hp = 1; // muere con el mazazo
    b.hp = b.maxHp = 1000; // sobrevive
    kit.primary(0);
    tick(w, kit, w.stepMs);
    expect(run.hp).toBe(50 + Math.round(maxHp * 0.06));
    // Si el otro muere después (por cualquiera) mientras dura la furia, también cura
    damageEnemy(w, b, 5000, 0, 0, 0);
    tick(w, kit, w.stepMs);
    expect(run.hp).toBe(50 + 2 * Math.round(maxHp * 0.06));
  });

  it('un enemigo provocado persigue y golpea a quien lo provocó, aunque otro esté más cerca', () => {
    const w = createWorld({ seed: 'provocado', bounds: ROOM, solids: [] });
    const e = spawnEnemy(w, 400, 400, 'melee');
    const targets = [
      { id: 'cerca', x: 440, y: 400, hitR: 14, dodging: false },
      { id: 'guerrero', x: 700, y: 400, hitR: 14, dodging: false }
    ];
    tauntEnemy(e, 'guerrero', 5000);
    for (let t = 0; t < 600; t += w.stepMs) {
      stepEnemies(w, targets, w.stepMs);
      advanceTime(w);
    }
    expect(e.body.x).toBeGreaterThan(440);
    // Su golpe dice a quién va
    targets[1].x = e.body.x + 20;
    w.events = [];
    for (let t = 0; t < 3000 && !w.events.some((ev) => ev.type === 'enemyStrike'); t += w.stepMs) {
      stepEnemies(w, targets, w.stepMs);
      advanceTime(w);
    }
    const strike = w.events.find((ev) => ev.type === 'enemyStrike');
    expect(strike && 'playerId' in strike ? strike.playerId : null).toBe('guerrero');
  });

  it('el golpe de un enemigo provocado lo recibe quien lo provocó', () => {
    const m = createMatch({ seed: 'provocado-golpe', classId: 'caballero' });
    const a = addMatchPlayer(m, 'a', 500, 400, 'caballero');
    const g = addMatchPlayer(m, 'g', 900, 600, 'guerrero');
    const hpA = runOf(m, a).hp;
    const hpG = runOf(m, g).hp;
    applyMatchEvent(m, { type: 'enemyStrike', id: 1, damage: 10, fromX: a.body.x, fromY: a.body.y, playerId: 'g' });
    expect(runOf(m, a).hp).toBe(hpA);
    expect(runOf(m, g).hp).toBeLessThan(hpG);
  });

  it('también provoca a los jefes, incluido el final', () => {
    const { w, kit, run } = rig('BOSS', ROOM_CENTER_X, ROOM_CENTER_Y);
    const b = spawnBoss(w, buildFloorBossProfile(FINAL_FLOOR, new SeededRng('amaru-provocar')));
    cast(kit, run);
    expect(bossTaunter(b)).toBe(kit.player.id);
    expect(b.status.has(STATUS_TAG.stunned)).toBe(false);
  });
});

describe('guerrero inca: Giro (v0.18.3)', () => {
  const G = SKILL_BY_ID.giro;
  const SP = BALANCE.warrior.spin;

  function cast(kit: WarriorKitSim, run: RunState): void {
    run.skillsUnlocked = ['giro'];
    run.mana = 80;
    kit.skillDown('giro');
  }

  it('el borde del giro (la cabeza del mazo) pega ×1,5', () => {
    expect(spinEffect(100, 130, 20)).toEqual({ damage: 100, sweet: false });
    expect(spinEffect(100, 130, 130 - SP.sweetWidth)).toEqual({ damage: 150, sweet: true });
  });

  it('se prepara quieto 0,3 s y gira: pega a todo el radio, sin empujar, y no a los de afuera', () => {
    const { w, kit, run } = rig('COMBAT', 500, 400);
    const st = computeSkillStats(run, 'giro');
    const inner = spawnEnemy(w, 530, 400, 'melee');
    const edge = spawnEnemy(w, 500, 400 + st.range - 10, 'melee');
    const out = spawnEnemy(w, 500 - st.range - 60, 400, 'melee');
    for (const e of [inner, edge, out]) e.hp = e.maxHp = 1000;
    cast(kit, run);
    expect(run.mana).toBe(80 - st.manaCost);
    expect(kit.cooldownRemaining('giro')).toBe(G.cooldownMs);
    expect(kit.movement()).toEqual({ mode: 'bloqueado' });
    // Durante la preparación no pega ni ataca con el champi
    kit.primary(0);
    expect(kit.player.state.attackCooldownMs).toBe(0);
    tick(w, kit, SP.windupMs / 2);
    expect(inner.hp).toBe(1000);
    tick(w, kit, SP.windupMs / 2 + w.stepMs);
    expect(1000 - inner.hp).toBe(st.damage);
    expect(1000 - edge.hp).toBe(Math.round(st.damage * SP.sweetDamageMult));
    expect(out.hp).toBe(1000);
    expect(Math.hypot(inner.body.vx, inner.body.vy)).toBe(0);
    expect(fxOf(w).some((f) => f.k === 'maceSpin')).toBe(true);
    // Sigue quieto mientras gira; después se mueve
    expect(kit.movement()).toEqual({ mode: 'bloqueado' });
    tick(w, kit, SP.strikeMs);
    expect(kit.movement()).toEqual({ mode: 'libre', speedFactor: 1 });
  });

  it('se cura el 5 % del daño total que hace', () => {
    const { w, kit, run } = rig('COMBAT', 500, 400);
    const st = computeSkillStats(run, 'giro');
    run.hp = 40;
    const a = spawnEnemy(w, 530, 400, 'melee');
    const b = spawnEnemy(w, 470, 400, 'melee');
    a.hp = a.maxHp = 1000;
    b.hp = 10; // muere: cuenta solo la vida que le quedaba
    b.maxHp = 1000;
    cast(kit, run);
    tick(w, kit, SP.windupMs + w.stepMs);
    expect(run.hp).toBe(40 + Math.round((st.damage + 10) * SP.healOfDamage));
  });

  it('en furia pega +10 %', () => {
    const { w, kit, run } = rig('COMBAT', 500, 400);
    const st = computeSkillStats(run, 'giro');
    const e = spawnEnemy(w, 530, 400, 'melee');
    e.hp = e.maxHp = 1000;
    kit.sim.furyMs = 5000;
    cast(kit, run);
    tick(w, kit, SP.windupMs + w.stepMs);
    expect(1000 - e.hp).toBe(Math.round(st.damage * 1.1));
  });

  it('no gira durante el mazazo en línea, ni el mazazo sale durante el giro', () => {
    const { w, kit, run } = rig('COMBAT', 500, 400);
    kit.secondaryDown();
    cast(kit, run);
    expect(kit.sim.spinWindupMs).toBe(0);
    expect(run.mana).toBe(80);
    tick(w, kit, 1000);
    cast(kit, run);
    expect(kit.sim.spinWindupMs).toBe(SP.windupMs);
    kit.secondaryDown();
    expect(kit.sim.slamWindupMs).toBe(0);
  });

  it('daña al jefe del radio', () => {
    const { w, kit, run } = rig('BOSS', ROOM_CENTER_X, ROOM_CENTER_Y);
    const b = spawnBoss(w, buildFloorBossProfile(1, new SeededRng('giro-jefe')));
    b.body.x = ROOM_CENTER_X + 60;
    b.body.y = ROOM_CENTER_Y;
    const hp = b.state.hp;
    cast(kit, run);
    tick(w, kit, SP.windupMs + w.stepMs);
    expect(b.state.hp).toBeLessThan(hp);
  });
});

describe('guerrero inca: daño acumulado y Castigo (v0.18.4)', () => {
  const K = SKILL_BY_ID.castigo;
  const D = BALANCE.storedDamage;

  function cast(kit: WarriorKitSim, run: RunState, aim = 0): void {
    run.skillsUnlocked = ['castigo'];
    kit.aim = aim;
    kit.skillDown('castigo');
  }

  it('acumula el daño de enemigos y jefes (no el de las trampas), hasta la vida máxima', () => {
    const m = createMatch({ seed: 'acumulado', classId: 'guerrero' });
    const g = addMatchPlayer(m, 'g', 500, 400, 'guerrero');
    const maxHp = computePlayerStats(runOf(m, g)).maxHp;
    applyMatchEvent(m, { type: 'enemyStrike', id: 1, damage: 20, fromX: 520, fromY: 400 });
    const first = g.state.storedDamage;
    expect(first).toBeGreaterThan(0);
    expect(first).toBe(maxHp - runOf(m, g).hp);
    // Una trampa le quita vida pero no suma
    g.state.status.clear();
    const before = runOf(m, g).hp;
    applyMatchEvent(m, { type: 'hazardTouched', playerId: 'g', damage: 10 });
    expect(runOf(m, g).hp).toBeLessThan(before);
    expect(g.state.storedDamage).toBe(first);
    // Tope: la vida máxima
    storeDamage(g.state, 10_000, maxHp);
    expect(g.state.storedDamage).toBe(maxHp);
  });

  it('tras 3 s sin golpes baja un 15 % por segundo, poco a poco', () => {
    const { w, kit } = rig();
    const st = kit.player.state;
    storeDamage(st, 100, 140);
    wait(w, kit, D.idleMs - w.stepMs);
    expect(st.storedDamage).toBe(100);
    wait(w, kit, 1000);
    // Cae poco a poco: algo menos del 15 % de 100 (va sobre lo que queda)
    expect(st.storedDamage).toBeGreaterThan(85);
    expect(st.storedDamage).toBeLessThan(87);
    // Un golpe nuevo reinicia la espera
    storeDamage(st, 10, 140);
    const now = st.storedDamage;
    wait(w, kit, D.idleMs - w.stepMs);
    expect(st.storedDamage).toBe(now);
  });

  it('multiplicador según la vida: ×1 sobre el 75 %, ×1,5 hasta el 50 %, ×2 por debajo', () => {
    expect(castigoHpMult(140, 140)).toBe(1);
    expect(castigoHpMult(106, 140)).toBe(1);
    expect(castigoHpMult(105, 140)).toBe(1.5);
    expect(castigoHpMult(71, 140)).toBe(1.5);
    expect(castigoHpMult(70, 140)).toBe(2);
    expect(castigoHpMult(1, 140)).toBe(2);
  });

  it('el trapecio se abre hacia el final y no alcanza detrás ni más allá', () => {
    expect(inCastigo(0, 0, 0, 220, 30, 0, 10)).toBe(true);
    expect(inCastigo(0, 0, 0, 220, 30, 60, 10)).toBe(false); // cerca es angosto
    expect(inCastigo(0, 0, 0, 220, 210, 80, 10)).toBe(true); // lejos es ancho
    expect(inCastigo(0, 0, 0, 220, -60, 0, 10)).toBe(false);
    expect(inCastigo(0, 0, 0, 220, 260, 0, 10)).toBe(false);
  });

  it('devuelve todo lo acumulado (×2 con poca vida), lo gasta y se enfría; sin nada no sale', () => {
    const { w, kit, run } = rig('COMBAT', 300, 400);
    const maxHp = computePlayerStats(run).maxHp;
    const e = spawnEnemy(w, 420, 400, 'melee');
    const side = spawnEnemy(w, 300, 520, 'melee');
    for (const x of [e, side]) x.hp = x.maxHp = 1000;
    cast(kit, run);
    expect(kit.cooldownRemaining('castigo')).toBe(0);
    expect(e.hp).toBe(1000);
    run.hp = Math.floor(maxHp * 0.4);
    storeDamage(kit.player.state, 60, maxHp);
    cast(kit, run);
    expect(1000 - e.hp).toBe(120);
    expect(side.hp).toBe(1000);
    expect(kit.player.state.storedDamage).toBe(0);
    expect(kit.cooldownRemaining('castigo')).toBe(K.cooldownMs);
    expect(fxOf(w).some((f) => f.k === 'castigoWave')).toBe(true);
  });

  it('pega más a los vulnerables y en furia', () => {
    const { w, kit, run } = rig('COMBAT', 300, 400);
    const e = spawnEnemy(w, 420, 400, 'melee');
    e.hp = e.maxHp = 1000;
    e.status.add(STATUS.vulnerable, 5000);
    kit.sim.furyMs = 5000;
    storeDamage(kit.player.state, 100, 140);
    cast(kit, run);
    expect(1000 - e.hp).toBe(Math.round(Math.round(100 * 1.1) * BALANCE.status.vulnerableDamageMult));
  });

  it('al caer se pierde lo acumulado', () => {
    const m = createMatch({ seed: 'acumulado-cae', classId: 'guerrero' });
    const g = addMatchPlayer(m, 'g', 500, 400, 'guerrero');
    storeDamage(g.state, 50, 140);
    runOf(m, g).hp = 1;
    applyMatchEvent(m, { type: 'enemyStrike', id: 1, damage: 40, fromX: 520, fromY: 400 });
    expect(g.state.storedDamage).toBe(0);
  });
});

describe('guerrero inca: Salto del Inti (v0.18.5)', () => {
  const X = SKILL_BY_ID.salto;
  const J = BALANCE.warrior.salto;

  function cast(kit: WarriorKitSim, run: RunState, aim = 0, dist?: number): void {
    run.skillsUnlocked = ['salto'];
    run.mana = computePlayerStats(run).maxMana;
    kit.aim = aim;
    kit.aimDist = dist;
    kit.skillDown('salto');
  }

  /** Avanza el kit y mueve al jugador como la partida (kit, luego el paso del jugador). */
  function fly(w: SimWorld, kit: WarriorKitSim, ms: number): void {
    for (let t = 0; t < ms; t += w.stepMs) {
      kit.step(w.stepMs);
      stepPlayer(w, kit.player, emptyCommand(), w.stepMs, { moveSpeed: 200, movement: kit.movement() });
      advanceTime(w);
    }
  }

  it('salta a la distancia del cursor (hasta su alcance), invulnerable en el aire, y gasta todo el maná', () => {
    const { w, kit, run } = rig('COMBAT', 300, 400);
    cast(kit, run, 0, 200);
    expect(run.mana).toBe(0);
    expect(kit.cooldownRemaining('salto')).toBe(X.cooldownMs);
    expect(kit.isInvulnerable()).toBe(true);
    expect(kit.movement().mode).toBe('aire');
    // Sin ataque básico en el aire
    kit.primary(0);
    expect(kit.player.state.attackCooldownMs).toBe(0);
    fly(w, kit, J.airMs + 2 * w.stepMs);
    expect(kit.isInvulnerable()).toBe(false);
    expect(kit.player.body.x).toBeCloseTo(500, 0);
    expect(kit.player.body.y).toBeCloseTo(400, 0);
    // Más allá del alcance: llega solo hasta el alcance
    const r2 = rig('COMBAT', 250, 400);
    cast(r2.kit, r2.run, 0, 2000);
    fly(r2.w, r2.kit, J.airMs + 2 * r2.w.stepMs);
    expect(r2.kit.player.body.x).toBeCloseTo(250 + X.base.range, 0);
  });

  it('pasa por encima de las rocas; si cae en una, aterriza antes, y nunca sale de la sala', () => {
    const { w } = rig('COMBAT', 300, 400);
    const rock = { x: 480, y: 370, w: 64, h: 64 };
    setRoomGeometry(w, w.room.bounds, [rock]);
    // El punto (512, 400) está dentro de la roca: cae antes de ella, en la misma línea
    const to = saltoLanding(w, 300, 400, 14, 0, 212);
    expect(to.y).toBe(400);
    expect(to.x).toBeLessThanOrEqual(rock.x - 14);
    expect(to.x).toBeGreaterThan(440);
    // Más allá de la roca está libre: la salta
    expect(saltoLanding(w, 300, 400, 14, 0, 300).x).toBe(600);
    // Contra el borde de la sala: se queda dentro
    const edge = saltoLanding(w, 300, 400, 14, Math.PI, 300);
    expect(edge.x - 14).toBeGreaterThanOrEqual(w.room.bounds.minX);
  });

  it('al caer: el de justo debajo recibe más daño y el stun largo sin moverse; los del radio son atraídos', () => {
    const { w, kit, run } = rig('COMBAT', 300, 400);
    const st = computeSkillStats(run, 'salto');
    const under = spawnEnemy(w, 510, 410, 'melee');
    const ring = spawnEnemy(w, 500 + J.landRadius - 20, 400, 'melee');
    const out = spawnEnemy(w, 500 + J.landRadius + 80, 400, 'melee');
    for (const e of [under, ring, out]) e.hp = e.maxHp = 1000;
    cast(kit, run, 0, 200);
    fly(w, kit, J.airMs + 2 * w.stepMs);
    expect(1000 - under.hp).toBe(Math.round(st.damage * J.sweetDamageMult));
    expect(1000 - ring.hp).toBe(st.damage);
    expect(out.hp).toBe(1000);
    expect(under.status.has(STATUS_TAG.stunned)).toBe(true);
    expect(under.status.has(STATUS_TAG.vulnerable)).toBe(true);
    expect(ring.status.has(STATUS_TAG.vulnerable)).toBe(true);
    expect(Math.hypot(under.body.vx, under.body.vy)).toBe(0);
    // El del radio va hacia el punto de caída
    expect(ring.body.vx).toBeLessThan(0);
    const before = ring.body.x;
    for (let t = 0; t < 150; t += w.stepMs) {
      stepEnemies(w, [], w.stepMs);
      advanceTime(w);
    }
    expect(ring.body.x).toBeLessThan(before - 40);
    expect(fxOf(w).some((f) => f.k === 'saltoImpact')).toBe(true);
    // Stun: el largo dura más que el corto
    for (let t = 0; t < J.pullStunMs + 100; t += w.stepMs) {
      stepEnemies(w, [], w.stepMs);
      advanceTime(w);
    }
    expect(ring.status.has(STATUS_TAG.stunned)).toBe(false);
    expect(under.status.has(STATUS_TAG.stunned)).toBe(true);
  });

  it('sin la barra de maná llena no salta', () => {
    const { kit, run } = rig();
    run.skillsUnlocked = ['salto'];
    run.mana = computePlayerStats(run).maxMana - 1;
    kit.skillDown('salto');
    expect(kit.sim.saltoAir).toBe(false);
  });

  it('el jefe final recibe la atracción y el daño, pero no se aturde', () => {
    const { w, kit, run } = rig('BOSS', ROOM_CENTER_X - 200, ROOM_CENTER_Y);
    const b = spawnBoss(w, buildFloorBossProfile(FINAL_FLOOR, new SeededRng('amaru-salto')));
    b.body.x = ROOM_CENTER_X + 120;
    b.body.y = ROOM_CENTER_Y;
    const hp = b.state.hp;
    cast(kit, run, 0, 200);
    fly(w, kit, J.airMs + 2 * w.stepMs);
    expect(b.state.hp).toBeLessThan(hp);
    expect(b.status.has(STATUS_TAG.stunned)).toBe(false);
    expect(b.glide).not.toBeNull();
    expect(b.glide!.toX).toBeLessThan(b.glide!.fromX);
  });

  it('rompe las rocas de justo debajo: dejan de frenar y no vuelven al regresar a la sala', () => {
    const m = createMatch({ seed: 'salto-rocas', classId: 'guerrero' });
    addMatchPlayer(m, 'g', 500, 400, 'guerrero');
    const room = Object.values(m.dungeon.rooms).find((r) => (roomLayout(r)?.obstacles.length ?? 0) > 0);
    expect(room).toBeDefined();
    enterMatchRoom(m, room!.id);
    const o = roomLayout(room!)!.obstacles[0];
    const c = tileToWorld(o.col, o.row);
    const solidsBefore = m.world.room.solids.length;
    const rocksBefore = m.world.terrain.rocks.length;
    const broken = breakRoomRocks(m, c.x, c.y, 10);
    expect(broken.length).toBeGreaterThan(0);
    expect(room!.brokenRocks).toContain(`${o.col},${o.row}`);
    expect(m.world.terrain.rocks.length).toBe(rocksBefore - broken.length);
    expect(m.world.room.solids.length).toBe(solidsBefore - broken.length);
    // Lejos de las rocas no rompe nada
    expect(breakRoomRocks(m, -1000, -1000, 10)).toEqual([]);
    // Al volver a entrar siguen rotas
    enterMatchRoom(m, room!.id);
    expect(m.world.terrain.rocks.length).toBe(rocksBefore - broken.length);
  });
});
