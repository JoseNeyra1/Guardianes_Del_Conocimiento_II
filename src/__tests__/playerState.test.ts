import { describe, expect, it } from 'vitest';
import {
  PLAYER_TIMING,
  createPlayerState,
  isPlayerIntangible,
  startComboSwing,
  startDash,
  tickPlayerTimers
} from '../game/player/PlayerState';
import { STATUS } from '../data/statusCatalog';

describe('estado del jugador (v0.8.6)', () => {
  it('combo de 3: el tercer golpe es el remate y tiene más espera', () => {
    const p = createPlayerState('p1');
    const first = startComboSwing(p, 0);
    expect(first).toEqual({ isFinisher: false });
    expect(p.attackCooldownMs).toBe(PLAYER_TIMING.hitCooldownMs);
    expect(startComboSwing(p, 0)).toBeNull(); // todavía en espera

    tickPlayerTimers(p, PLAYER_TIMING.hitCooldownMs);
    expect(startComboSwing(p, 0)).toEqual({ isFinisher: false });
    tickPlayerTimers(p, PLAYER_TIMING.hitCooldownMs);
    expect(startComboSwing(p, 1.2)).toEqual({ isFinisher: true });
    expect(p.attackCooldownMs).toBe(PLAYER_TIMING.finisherCooldownMs);
    expect(p.facingAngle).toBe(1.2);
  });

  it('el combo vuelve a empezar si pasa mucho tiempo entre golpes', () => {
    const p = createPlayerState('p1');
    startComboSwing(p, 0);
    tickPlayerTimers(p, PLAYER_TIMING.comboResetMs + 1);
    expect(p.comboIndex).toBe(0);
    expect(startComboSwing(p, 0)).toEqual({ isFinisher: false });
  });

  it('dash: dirección normalizada, sin dirección usa hacia dónde mira, y respeta la espera', () => {
    const p = createPlayerState('p1');
    expect(startDash(p, 1, 1)).toBe(true);
    expect(Math.hypot(p.dashDirX, p.dashDirY)).toBeCloseTo(1);
    expect(isPlayerIntangible(p)).toBe(true);
    expect(startDash(p, 1, 0)).toBe(false);

    p.dashActiveMs = 0;
    tickPlayerTimers(p, PLAYER_TIMING.dashCooldownMs);
    p.facingAngle = Math.PI / 2;
    expect(startDash(p, 0, 0)).toBe(true);
    expect(p.dashDirX).toBeCloseTo(0);
    expect(p.dashDirY).toBeCloseTo(1);
  });

  it('la invulnerabilidad avisa cuando termina', () => {
    const p = createPlayerState('p1');
    p.status.add(STATUS.invulnerable, PLAYER_TIMING.hurtInvulnMs);
    expect(isPlayerIntangible(p)).toBe(true);
    expect(tickPlayerTimers(p, 300).invulnEnded).toBe(false);
    expect(tickPlayerTimers(p, 400).invulnEnded).toBe(true);
    expect(isPlayerIntangible(p)).toBe(false);
    expect(tickPlayerTimers(p, 16).invulnEnded).toBe(false);
  });

  it('cada jugador tiene su propio estado', () => {
    const a = createPlayerState('a');
    const b = createPlayerState('b');
    startComboSwing(a, 0);
    expect(b.comboIndex).toBe(0);
    expect(b.attackCooldownMs).toBe(0);
  });
});
