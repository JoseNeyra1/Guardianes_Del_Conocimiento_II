import { describe, expect, it } from 'vitest';
import { STATUS_TAG } from '../rules/status';
import {
  BTN,
  PICKUP,
  PLAYER_TIMING,
  advanceTime,
  boundsFromBox,
  createPlayer,
  createWorld,
  emptyCommand,
  enemiesInSwing,
  hitPlayer,
  setPlayerBounds,
  spawnEnemy,
  spawnPickup,
  stepPickups,
  stepPlayer,
  teleportPlayer,
  type PlayerCommand,
  type PlayerMovement,
  type SimEvent,
  type SimPlayer,
  type SimWorld
} from '../sim';

/** v0.11.2: el jugador corre en la simulación a partir de comandos (Node, sin Phaser). */
const ROOM = boundsFromBox(184, 176, 832, 448);
const FREE: PlayerMovement = { mode: 'libre', speedFactor: 1 };
const SPEED = 200;

function setup(solids = [] as { x: number; y: number; w: number; h: number }[]): { w: SimWorld; p: SimPlayer } {
  const w = createWorld({ seed: 'jugador', bounds: ROOM, solids });
  setPlayerBounds(w, ROOM);
  const p = createPlayer(w, 'local', 400, 400);
  return { w, p };
}

let seq = 0;
const cmd = (over: Partial<PlayerCommand> = {}): PlayerCommand => ({ ...emptyCommand(++seq), ...over });

function run(w: SimWorld, p: SimPlayer, c: PlayerCommand, ms: number, movement: PlayerMovement = FREE): SimEvent[] {
  const events: SimEvent[] = [];
  for (let t = 0; t < ms - 1e-6; t += w.stepMs) {
    stepPlayer(w, p, c, w.stepMs, { moveSpeed: SPEED, movement });
    stepPickups(w, w.stepMs);
    advanceTime(w);
    events.push(...w.events);
    w.events.length = 0;
  }
  return events;
}

describe('jugador en la simulación', () => {
  it('camina a su velocidad; en diagonal no va más rápido', () => {
    const { w, p } = setup();
    run(w, p, cmd({ moveX: 1 }), 500);
    expect(p.body.x).toBeCloseTo(500, 0);
    expect(p.moving).toBe(true);
    teleportPlayer(p, 400, 400);
    run(w, p, cmd({ moveX: 1, moveY: 1 }), 500);
    expect(Math.hypot(p.body.x - 400, p.body.y - 400)).toBeCloseTo(100, 0);
    expect(p.state.facingAngle).toBeCloseTo(Math.PI / 4);
  });

  it('sin teclas se queda quieto', () => {
    const { w, p } = setup();
    run(w, p, cmd(), 300);
    expect([p.body.x, p.body.y, p.moving]).toEqual([400, 400, false]);
  });

  it('choca con rocas y con los sólidos solo del jugador (pilares)', () => {
    const { w, p } = setup([{ x: 450, y: 350, w: 64, h: 100 }]);
    run(w, p, cmd({ moveX: 1 }), 1000);
    expect(p.body.x).toBeLessThanOrEqual(450 - 13 + 1e-6);
    teleportPlayer(p, 400, 600);
    w.room.playerSolids.push({ x: 300, y: 560, w: 40, h: 80 });
    run(w, p, cmd({ moveX: -1 }), 1000);
    expect(p.body.x).toBeGreaterThanOrEqual(340 + 13 - 1e-6);
  });

  it('el dash se aplica una sola vez por comando aunque haya varios pasos', () => {
    const { w, p } = setup();
    const c = cmd({ moveX: 1, pressed: BTN.dash });
    const events = run(w, p, c, 400);
    expect(events.filter((e) => e.type === 'playerDashed')).toHaveLength(1);
    // dash (590 px/s × 155 ms) + caminar el resto
    expect(p.body.x).toBeGreaterThan(400 + 80);
    expect(p.state.dashCooldownMs).toBeGreaterThan(0);
  });

  it('dash sin dirección: hacia donde mira', () => {
    const { w, p } = setup();
    p.state.facingAngle = Math.PI;
    run(w, p, cmd({ pressed: BTN.dash }), PLAYER_TIMING.dashMs);
    expect(p.body.x).toBeLessThan(400 - 60);
  });

  it('bloqueado no se mueve; forzado sigue la velocidad dada', () => {
    const { w, p } = setup();
    run(w, p, cmd({ moveX: 1 }), 300, { mode: 'bloqueado' });
    expect(p.body.x).toBe(400);
    run(w, p, cmd(), 500, { mode: 'forzado', vx: 0, vy: -100 });
    expect(p.body.y).toBeCloseTo(350, 0);
  });

  it('teletransporte sin interpolar', () => {
    const { p } = setup();
    teleportPlayer(p, 700, 300);
    expect([p.body.x, p.body.y, p.prevX, p.prevY]).toEqual([700, 300, 700, 300]);
  });
});

describe('golpes recibidos', () => {
  const opts = { defense: 0, block: { pct: 0, perfect: false }, immuneIds: [] as string[] };

  it('un golpe aplica daño e invulnerabilidad; el siguiente se ignora', () => {
    const { p } = setup();
    const r1 = hitPlayer(p.state, { amount: 10, sourceTeam: 'hostil' }, opts);
    expect(r1.finalAmount).toBe(10);
    expect(p.state.status.has(STATUS_TAG.immune)).toBe(true);
    const r2 = hitPlayer(p.state, { amount: 10, sourceTeam: 'hostil' }, opts);
    expect(r2.applied).toBe('ignorado');
  });

  it('en dash o con inmunidad externa no recibe daño', () => {
    const { p } = setup();
    p.state.dashActiveMs = 50;
    expect(hitPlayer(p.state, { amount: 10, sourceTeam: 'hostil' }, opts).applied).toBe('ignorado');
    p.state.dashActiveMs = 0;
    expect(hitPlayer(p.state, { amount: 10, sourceTeam: 'hostil' }, { ...opts, immuneIds: ['habilidad'] }).applied).toBe('ignorado');
  });

  it('bloqueo perfecto: sin daño y con invulnerabilidad corta', () => {
    const { p } = setup();
    const r = hitPlayer(p.state, { amount: 10, sourceTeam: 'hostil', fromX: 0, fromY: 0 }, { ...opts, block: { pct: 100, perfect: true } });
    expect(r.finalAmount).toBe(0);
    expect(r.perfect).toBe(true);
    expect(p.state.status.remainingMs('invulnerable')).toBe(PLAYER_TIMING.perfectBlockInvulnMs);
  });
});

describe('tajo de espada', () => {
  it('alcanza a los del arco y no repite en el mismo tajo', () => {
    const { w } = setup();
    const front = spawnEnemy(w, 460, 400, 'melee');
    const back = spawnEnemy(w, 340, 400, 'melee');
    const hit = enemiesInSwing(w, 400, 400, 0, 70, 0.92);
    expect(hit).toEqual([front]);
    expect(enemiesInSwing(w, 400, 400, 0, 70, 0.92)).toEqual([]);
    expect(back.hitThisSwing).toBe(false);
  });
});

describe('recolectables', () => {
  it('se dispersan, vuelan hacia el jugador y se recogen una vez', () => {
    const { w, p } = setup();
    spawnPickup(w, 'gold', 5, 480, 400);
    const events = run(w, p, cmd(), 1500);
    const got = events.filter((e) => e.type === 'pickupCollected');
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ kind: 'gold', amount: 5, playerId: 'local' });
    expect(w.pickups).toHaveLength(0);
  });

  it('lejos del jugador se quedan donde cayeron', () => {
    const { w, p } = setup();
    const pk = spawnPickup(w, 'mana', 10, 800, 250);
    run(w, p, cmd(), 1000);
    expect(w.pickups).toHaveLength(1);
    expect(Math.abs(pk.x - 800)).toBeLessThanOrEqual(PICKUP.scatter);
  });

  it('la dispersión sale del azar de botín (determinista)', () => {
    const a = setup().w;
    const b = setup().w;
    const pa = spawnPickup(a, 'gold', 1, 500, 500);
    const pb = spawnPickup(b, 'gold', 1, 500, 500);
    expect([pa.toX, pa.toY]).toEqual([pb.toX, pb.toY]);
  });
});
