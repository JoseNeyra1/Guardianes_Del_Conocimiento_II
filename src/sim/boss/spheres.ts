import { SPHERES_TIME_MS, breakSphere, sphereProgress, type SpheresMinigameState } from '../../rules/miniBossRules';
import { ROOM_CENTER_X, ROOM_INNER_H, ROOM_INNER_W, ROOM_INNER_X, ROOM_INNER_Y } from '../room/layout';
import type { BossMinigameDef } from './types';

/** v0.27.1: LLUVIA DE ESFERAS CON EMPUJE (Tejedora y, desde la v0.27.2, Ai Apaec). */

/** Bordes de la arena (también los usan las vistas). */
export const ARENA = { left: ROOM_INNER_X, right: ROOM_INNER_X + ROOM_INNER_W, top: ROOM_INNER_Y, bottom: ROOM_INNER_Y + ROOM_INNER_H, cx: ROOM_CENTER_X };

export const SPHERE_R = 22;
const SPHERE_XS = [ROOM_CENTER_X - 240, ROOM_CENTER_X, ROOM_CENTER_X + 240];
const SPHERE_TOP = ARENA.top + 24;
const SPHERE_FLOOR = ARENA.bottom - 20;

export const spheresMinigame: BossMinigameDef<SpheresMinigameState> = {
  final: false,
  inPlace: true,
  keepsAttacking: true,

  build(mg, host) {
    for (const s of mg.spheres) {
      s.x = SPHERE_XS[s.slot] + Math.round((host.random() - 0.5) * 90);
      s.y = SPHERE_TOP;
    }
  },

  update(mg, host) {
    const elapsed = SPHERES_TIME_MS - mg.timeRemainingMs;
    for (const s of mg.spheres) {
      if (s.state !== 'espera' && s.state !== 'cae') continue;
      const t = sphereProgress(s, elapsed);
      if (t < 0) continue;
      if (s.state === 'espera') {
        s.state = 'cae';
        host.boss.mgVersion++;
      }
      s.y = SPHERE_TOP + (SPHERE_FLOOR - SPHERE_TOP) * Math.min(1, t);
      if (t < 1) continue;
      s.state = 'suelo';
      host.boss.mgVersion++;
      if (s.valid) {
        host.fail(`❌ La esfera de ${s.glyph.shortName} tocó el suelo.`);
        return;
      }
    }
  },

  hit(mg, host, x, y, r) {
    const b = host.boss;
    if (b.orbSwingGuard) return false;
    let best = -1;
    let bestD = Infinity;
    mg.spheres.forEach((s, i) => {
      const d = Math.hypot(x - s.x, y - s.y);
      if (s.state === 'cae' && d <= r + SPHERE_R && d < bestD) {
        best = i;
        bestD = d;
      }
    });
    if (best < 0) return false;
    b.orbSwingGuard = true;
    const s = mg.spheres[best];
    const res = breakSphere(mg, best);
    b.mgVersion++;
    host.fx({ k: 'boom', x: s.x, y: s.y, color: s.glyph.colorHex });
    if (res.wrong) {
      host.fail(`❌ La esfera de ${s.glyph.shortName} no había que romperla.`);
    } else if (res.done) {
      host.succeed('⚡ ¡Rompiste las esferas correctas! El escudo estalla: ¡pégale ahora (x2,25)!');
    } else {
      host.fx({ k: 'sfx', name: 'puzzleStepOk' });
      host.fx({ k: 'toast', msg: `✔ Esfera de ${s.glyph.shortName}. Faltan ${mg.spheres.filter((q) => q.valid && q.state !== 'rota').length}.` });
    }
    return true;
  }
};
