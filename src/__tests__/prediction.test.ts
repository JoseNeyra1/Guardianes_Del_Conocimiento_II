import { describe, expect, it } from 'vitest';
import { MatchRunner, SIM_STEPS_PER_TICK } from '../net/matchRunner';
import { MovePredictor } from '../net/prediction';
import { applySnapshot, type MatchSnapshot } from '../net/replica';
import { BTN, addMatchPlayer, createMatch, emptyCommand, enterCamp, teleportPlayer, type PlayerCommand } from '../sim';

/**
 * v0.12.8: PREDICCIÓN. El jugador local se mueve al instante en el navegador; con las fotos
 * (atrasadas por la red) se reconcilia. Sin nada que lo empuje, lo predicho coincide con lo
 * que el servidor calculará al recibir los mismos comandos.
 */

function scriptedCommands(n: number): PlayerCommand[] {
  const out: PlayerCommand[] = [];
  for (let i = 1; i <= n; i++) {
    const c = emptyCommand(i);
    // Camina en zigzag por el campamento y hace un dash
    c.moveX = Math.floor(i / 25) % 2 === 0 ? 1 : -1;
    c.moveY = i < 60 ? 1 : -1;
    if (i === 70) c.pressed = BTN.dash;
    out.push(c);
  }
  return out;
}

describe('predicción del movimiento local (v0.12.8)', () => {
  it('con 150 ms de red, lo predicho es lo que el servidor calculará', () => {
    const LAG_TICKS = 3; // ~150 ms: los comandos llegan 3 ticks tarde y las fotos también
    const server = new MatchRunner({ seed: 'prediccion', classId: 'caballero', playerId: 'g:a' });
    // "La verdad": el mismo servidor sin retraso
    const truth = new MatchRunner({ seed: 'prediccion', classId: 'caballero', playerId: 'g:a' });
    const client = createMatch({ seed: 'prediccion', classId: 'caballero' });
    const me = addMatchPlayer(client, 'g:a');
    const pred = new MovePredictor('g:a');

    const cmds = scriptedCommands(120);
    const inFlight: PlayerCommand[][] = [];
    const snaps: MatchSnapshot[] = [];
    let compared = 0;
    for (let t = 0; t * SIM_STEPS_PER_TICK < cmds.length; t++) {
      const batch = cmds.slice(t * SIM_STEPS_PER_TICK, (t + 1) * SIM_STEPS_PER_TICK);
      // El navegador los manda y los predice
      for (const c of batch) pred.push(client, me, c);
      inFlight.push(batch);
      truth.pushCommands('g:a', batch);
      truth.tick();
      // Al servidor le llegan tarde
      if (inFlight.length > LAG_TICKS) server.pushCommands('g:a', inFlight.shift()!);
      server.tick();
      snaps.push(JSON.parse(JSON.stringify(server.snapshot())));
      // Y la foto vuelve tarde
      if (snaps.length > LAG_TICKS) {
        const s = snaps.shift()!;
        const first = compared === 0 && pred.pendingCount === 0;
        applySnapshot(client, s);
        pred.reconcile(client, me, s.acks['g:a'], 1, first);
        if (first) continue;
        const tp = truth.match.players[0].body;
        expect(pred.player.body.x).toBeCloseTo(tp.x, 6);
        expect(pred.player.body.y).toBeCloseTo(tp.y, 6);
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(20);
    // Hubo comandos en vuelo: la foto iba detrás de lo predicho
    expect(Math.abs(me.body.y - pred.player.body.y) + Math.abs(me.body.x - pred.player.body.x)).toBeGreaterThan(5);
  });

  it('si el servidor lo movió distinto, el error se corrige de a poco (y de golpe si es un salto)', () => {
    const client = createMatch({ seed: 'error', classId: 'caballero' });
    const me = addMatchPlayer(client, 'g:a', 600, 400);
    const pred = new MovePredictor('g:a');
    pred.reconcile(client, me, 0, 1, true);
    expect(pred.render(1, 16)).toEqual({ x: 600, y: 400 });
    // El servidor dice que está 20 px a la derecha (lo empujó un golpe)
    me.body.x = 620;
    pred.reconcile(client, me, 0, 1, false);
    const a = pred.render(1, 0);
    expect(a.x).toBeCloseTo(600, 5);
    const b = pred.render(1, 45);
    expect(b.x).toBeCloseTo(610, 0);
    for (let i = 0; i < 30; i++) pred.render(1, 16);
    expect(pred.render(1, 16).x).toBeCloseTo(620, 1);
    // Un salto (puerta, renacer) no se suaviza
    me.body.x = 900;
    pred.reconcile(client, me, 0, 1, false);
    expect(pred.render(1, 0).x).toBe(900);
  });

  it('con un menú abierto (pausa) no se predice movimiento', () => {
    const client = createMatch({ seed: 'pausa', classId: 'caballero' });
    const me = addMatchPlayer(client, 'g:a');
    enterCamp(client);
    teleportPlayer(me, 600, 400);
    const pred = new MovePredictor('g:a');
    pred.reconcile(client, me, 0, 1, true);
    pred.push(client, me, { ...emptyCommand(1), moveX: 1, held: BTN.pause });
    expect(pred.player.body.x).toBe(600);
    pred.push(client, me, { ...emptyCommand(2), moveX: 1 });
    expect(pred.player.body.x).toBeGreaterThan(600);
  });
});
