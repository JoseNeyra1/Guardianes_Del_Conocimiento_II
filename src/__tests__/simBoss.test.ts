import { describe, expect, it } from 'vitest';
import { SeededRng } from '../rules/prng';
import { buildFloorBossProfile, FINAL_FLOOR, type FloorBossProfile } from '../rules/dungeonGenerator';
import {
  ROOM_CENTER_X,
  ROOM_CENTER_Y,
  ROOM_INNER_Y,
  bossAlive,
  bossProjectile,
  bossSwordArc,
  createPlayer,
  createWorld,
  damageBoss,
  resetBossSwing,
  spawnBoss,
  stepBoss,
  teleportPlayer,
  type SimEvent,
  type SimWorld
} from '../sim';

/** v0.11.5: el jefe corre en la simulación (Node, sin Phaser). */

/** v0.27.3: los jefes viejos se fueron; este es el jefe genérico (sin minijefe ni jefe final). */
const PROFILE: FloorBossProfile = {
  archetypeId: 'AMARU_FINAL',
  name: 'Jefe de prueba',
  title: 'Prueba',
  maxHp: 600,
  tintHex: 0xffffff,
  accentHex: 0xe11d48,
  bulletSpeed: 240,
  chaseSpeed: 94,
  spiralShots: false,
  doubleDash: false
};

function setup(profile = PROFILE, seed = 'jefe') {
  const w = createWorld({ seed });
  const p = createPlayer(w, 'local', ROOM_CENTER_X, ROOM_CENTER_Y + 150);
  const b = spawnBoss(w, profile);
  return { w, p, b };
}

const ofType = <T extends SimEvent['type']>(w: SimWorld, t: T) => w.events.filter((e) => e.type === t) as Extract<SimEvent, { type: T }>[];

function run(w: SimWorld, p: ReturnType<typeof createPlayer>, ms: number) {
  for (let t = 0; t < ms; t += w.stepMs) stepBoss(w, p, w.stepMs);
}

describe('jefe en la simulación (v0.11.5)', () => {
  it('persigue al jugador y dispara balas enemigas con su color', () => {
    const { w, p, b } = setup();
    const y0 = b.body.y;
    run(w, p, 600);
    expect(b.body.y).toBeGreaterThan(y0);
    run(w, p, 1200);
    const boss = w.enemyBullets.filter((x) => x.look === 'boss');
    expect(boss.length).toBeGreaterThan(0);
    expect(boss[0].tint).toBe(PROFILE.accentHex);
    expect(boss[0].body.r).toBe(8);
    expect(boss[0].damage).toBe(14);
  });

  it('al 75% se escuda, sube al centro y arma los 4 Orbes', () => {
    const { w, p, b } = setup();
    expect(damageBoss(w, 160)).toBe(true);
    expect(b.state.phase).toBe('SHIELDED_MINIGAME');
    expect(b.orbs).toHaveLength(4);
    expect(ofType(w, 'bossFx').some((e) => e.fx.k === 'toast' && e.fx.msg.includes('BLOQUEO'))).toBe(true);
    run(w, p, 400);
    expect(b.body.x).toBeCloseTo(ROOM_CENTER_X);
    expect(b.body.y).toBeCloseTo(ROOM_INNER_Y + 86);
    // Escudado: el daño no entra
    const hp = b.state.hp;
    expect(damageBoss(w, 50)).toBe(false);
    expect(b.state.hp).toBe(hp);
  });

  it('el orbe correcto rompe el escudo y el daño entra multiplicado', () => {
    const { w, b } = setup();
    damageBoss(w, 160);
    const mg = b.state.activeMinigame;
    if (mg?.kind !== 'ORBS_4') throw new Error('se esperaba ORBS_4');
    const good = mg.options.find((o) => o.isCorrect)!;
    const orb = b.orbs.find((o) => o.slot === good.slot)!;
    expect(bossSwordArc(w, orb.x, orb.y, 30, 10)).toBe(true);
    expect(b.state.phase).toBe('VULNERABLE');
    expect(b.orbs).toHaveLength(0);
    const hp = b.state.hp;
    resetBossSwing(w);
    expect(bossSwordArc(w, b.body.x, b.body.y, 30, 20)).toBe(true);
    expect(hp - b.state.hp).toBe(45);
  });

  it('v0.25.0: al superar el sello sale bossSeal (sello 1 de 3, umbral 75 %, superado)', () => {
    const { w, p, b } = setup();
    damageBoss(w, 160);
    run(w, p, 50);
    expect(ofType(w, 'bossSeal')).toHaveLength(0);
    const mg = b.state.activeMinigame;
    if (mg?.kind !== 'ORBS_4') throw new Error('se esperaba ORBS_4');
    const good = mg.options.find((o) => o.isCorrect)!;
    const orb = b.orbs.find((o) => o.slot === good.slot)!;
    bossSwordArc(w, orb.x, orb.y, 30, 10);
    run(w, p, 50);
    expect(ofType(w, 'bossSeal')).toEqual([{ type: 'bossSeal', boss: PROFILE.name, seal: 1, of: b.state.thresholds.length, threshold: 75, minigame: 'ORBS_4', ok: true }]);
    run(w, p, 200);
    expect(ofType(w, 'bossSeal')).toHaveLength(1);
  });

  it('v0.25.0: si se acaba el tiempo del sello sale bossSeal fallado', () => {
    const { w, p, b } = setup();
    damageBoss(w, 160);
    run(w, p, 40000);
    expect(b.state.phase).not.toBe('SHIELDED_MINIGAME');
    const seals = ofType(w, 'bossSeal');
    expect(seals).toHaveLength(1);
    expect(seals[0].ok).toBe(false);
  });

  it('un golpe por tajo; una bala reinicia el tajo', () => {
    const { w, b } = setup();
    expect(bossSwordArc(w, b.body.x, b.body.y, 30, 10)).toBe(true);
    expect(bossSwordArc(w, b.body.x, b.body.y, 30, 10)).toBe(false);
    expect(bossProjectile(w, b.body.x, b.body.y, 7, 10)).toBe(true);
    expect(b.state.hp).toBe(580);
  });

  it('el golpe de gracia emite bossDefeated y limpia sus balas', () => {
    const { w, p, b } = setup();
    run(w, p, 2000);
    b.state.triggeredThresholds = b.state.triggeredThresholds.map(() => true);
    damageBoss(w, 10_000);
    expect(ofType(w, 'bossDefeated')).toHaveLength(1);
    expect(bossAlive(w)).toBeNull();
    expect(w.enemyBullets.filter((x) => x.look === 'boss')).toHaveLength(0);
  });

  it('el tajo del jefe golpea al jugador cerca (bossStrike)', () => {
    const { w, p, b } = setup();
    // Lleva el ciclo hasta el tajo (RADIAL, DASH, FAN, TAJO) con el jugador pegado al jefe
    for (let i = 0; i < 1200 && ofType(w, 'bossStrike').length === 0; i++) {
      teleportPlayer(p, b.body.x + 40, b.body.y);
      stepBoss(w, p, w.stepMs);
    }
    const s = ofType(w, 'bossStrike');
    expect(s.length).toBeGreaterThan(0);
    expect(Math.abs(s[0].fromX - b.body.x)).toBeLessThan(20);
  });

  it('es determinista: misma semilla, mismos eventos', () => {
    const play = () => {
      const { w, p } = setup(buildFloorBossProfile(FINAL_FLOOR, new SeededRng('perfil')), 'final');
      const trace: string[] = [];
      for (let i = 0; i < 900; i++) {
        stepBoss(w, p, w.stepMs);
        if (i % 120 === 0) damageBoss(w, 90);
        for (const e of w.events) trace.push(e.type === 'bossFx' ? `${e.fx.k}` : e.type);
        w.events = [];
        trace.push(`${Math.round(w.boss!.body.x)},${Math.round(w.boss!.body.y)},${w.enemyBullets.length}`);
      }
      return trace.join('|');
    };
    expect(play()).toBe(play());
  });

  it('el Amaru arma su arena final al primer bloqueo', () => {
    const profile = buildFloorBossProfile(FINAL_FLOOR, new SeededRng('perfil'));
    expect(profile.isFinal).toBe(true);
    const { w, p, b } = setup(profile, 'amaru');
    const lock = Math.round(b.state.maxHp * (1 - b.state.thresholds[0])) + 1;
    damageBoss(w, lock);
    expect(b.state.phase).toBe('SHIELDED_MINIGAME');
    run(w, p, 100);
    expect(b.arena.builtFor).toMatch(/^FINAL_/);
  });
});
