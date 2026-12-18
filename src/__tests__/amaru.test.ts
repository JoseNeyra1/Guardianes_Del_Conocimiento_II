import { describe, expect, it } from 'vitest';
import { CODEX_ENTITIES } from '../data/codexEntities';
import { FINAL_THRESHOLDS } from '../rules/kunturRules';
import { AMARU_THRESHOLDS, buildDerrumbe, buildEmboscada, buildReensamblaje, segmentsAlive } from '../rules/amaruRules';
import type { ActiveBossMinigame } from '../rules/bossRules';
import { FINAL_FLOOR, buildFloorBossProfile } from '../rules/dungeonGenerator';
import { SeededRng } from '../rules/prng';
import {
  bossCarryingStone,
  bossInteract,
  bossSwordArc,
  bossThrowStone,
  createPlayer,
  createWorld,
  damageBoss,
  resetBossSwing,
  spawnBoss,
  stepBoss,
  stunBoss
} from '../sim';
import { PAQARINAS, amaruPartAt, isTargetPart } from '../sim/boss/amaru';
import { bossSlowAt } from '../sim/boss/fields';
import { ROOM_CENTER_X, ROOM_CENTER_Y } from '../sim/room/layout';

/** v0.27.4: el Amaru de Piedra, Forma 1 del jefe final. */

function setup(seed = 'amaru') {
  const w = createWorld({ seed });
  w.playerBounds = { minX: 184, minY: 176, maxX: 1016, maxY: 624 };
  const p = createPlayer(w, 'local', ROOM_CENTER_X, ROOM_CENTER_Y + 160);
  const b = spawnBoss(w, buildFloorBossProfile(FINAL_FLOOR, new SeededRng('perfil')));
  return { w, p, b };
}
type S = ReturnType<typeof setup>;
const mgOf = (b: S['b']) => b.state.activeMinigame as ActiveBossMinigame | null;
const run = (s: S, ms: number, each?: () => void) => {
  for (let t = 0; t < ms; t += s.w.stepMs) {
    stepBoss(s.w, s.p, s.w.stepMs);
    each?.();
  }
};
/** Baja la vida hasta el siguiente umbral (sin pasar por los minijuegos anteriores). */
function lock(s: S, n: number) {
  for (let i = 0; i < n; i++) {
    s.b.state.phase = 'COMBAT';
    s.b.state.activeMinigame = null;
    s.b.hidden = false;
    damageBoss(s.w, 99_999);
  }
}
/** ¿El tramo a→b pasa a menos de 90 px del centro? */
function nearCore(a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const k = Math.max(0, Math.min(1, ((ROOM_CENTER_X - a.x) * dx + (ROOM_CENTER_Y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(a.x + dx * k - ROOM_CENTER_X, a.y + dy * k - ROOM_CENTER_Y) < 90;
}
function hitAt(s: S, x: number, y: number, from = { x, y }) {
  resetBossSwing(s.w);
  return bossSwordArc(s.w, x, y, 12, 10, from);
}

describe('Amaru de Piedra: vida y segmentos (v0.27.4)', () => {
  it('6000 de vida, umbrales en 4800, 3600 y 2400 (y los 2 del Kuntur); un segmento cae por umbral', () => {
    const { b } = setup();
    expect(b.profile.name).toBe('Amaru de Piedra');
    expect(b.state.maxHp).toBe(6000);
    expect(b.state.thresholds).toEqual(FINAL_THRESHOLDS);
    expect(b.state.minigamePlan).toEqual(['DERRUMBE', 'EMBOSCADA', 'REENSAMBLAJE', 'MAREAS_MAGMA', 'RENACIMIENTO_INTI']);
    expect([6000, 4801, 4800, 3601, 3600, 2401, 2400, 100].map((hp) => segmentsAlive(hp, 6000))).toEqual([3, 3, 2, 2, 1, 1, 0, 0]);
  });

  it('la cabeza y la cola no reciben daño; cualquier segmento en pie sí; no se aturde', () => {
    const s = setup();
    const { w, b } = s;
    run(s, 300);
    const hp = b.state.hp;
    const tail = b.snake[4];
    expect(hitAt(s, tail.x, tail.y)).toBe(true);
    expect(b.state.hp).toBe(hp);
    expect(amaruPartAt(b, b.body.x, b.body.y, 2)).toBe(0);
    expect(isTargetPart(b, 0)).toBe(false);
    for (const i of [1, 2, 3]) {
      const before = b.state.hp;
      hitAt(s, b.snake[i].x, b.snake[i].y);
      expect(b.state.hp).toBeLessThan(before);
    }
    expect(stunBoss(w, 1000)).toBe(false);
  });

  it('fallar cura el 50 % sin pasar el techo: el segmento caído vuelve', () => {
    const s = setup();
    lock(s, 1);
    expect(s.b.state.hp).toBe(4800);
    expect(segmentsAlive(s.b.state.hp, 6000)).toBe(2);
    run(s, 17_000);
    expect(s.b.state.phase).toBe('COMBAT');
    expect(s.b.state.hp).toBe(6000);
    expect(segmentsAlive(s.b.state.hp, 6000)).toBe(3);
  });

  it('tras el tercer umbral no queda ningún segmento: si no hay transformación, la cabeza recibe el daño', () => {
    const s = setup();
    lock(s, 3);
    s.b.state.phase = 'COMBAT';
    s.b.state.activeMinigame = null;
    expect(isTargetPart(s.b, 0)).toBe(true);
    const hp = s.b.state.hp;
    hitAt(s, s.b.body.x, s.b.body.y);
    expect(s.b.state.hp).toBeLessThan(hp);
  });
});

describe('Amaru: reglas de los minijuegos (v0.27.4)', () => {
  it('Derrumbe: de 1 a 3 rocas válidas; Emboscada en 4 Paqarinas distintas; Reensamblaje con altar para cada piedra', () => {
    for (let i = 0; i < 80; i++) {
      const d = buildDerrumbe(new SeededRng(`d${i}`), CODEX_ENTITIES, [], 'chavin');
      expect(d.need).toBeGreaterThanOrEqual(1);
      expect(d.need).toBeLessThanOrEqual(3);
      expect(d.rocks.length).toBeGreaterThanOrEqual(4);
      const e = buildEmboscada(new SeededRng(`e${i}`), CODEX_ENTITIES, [], null);
      expect(new Set(e.pillars.map((p) => p.hole)).size).toBe(e.pillars.length);
      const orders = e.order.map((k) => e.pillars[k].glyph.order);
      expect(orders).toEqual([...orders].sort((a, b) => (e.desc ? b - a : a - b)));
      const r = buildReensamblaje(new SeededRng(`r${i}`), CODEX_ENTITIES, [], null);
      expect(r.stones).toHaveLength(3);
      expect(r.altars).toHaveLength(4);
      for (const st of r.stones) expect(r.altars.some((a) => a.glyph.id === st.glyph.id)).toBe(true);
    }
  });
});

describe('Amaru: minijuegos en la simulación (v0.27.4)', () => {
  it('Derrumbe: agarrar con E y lanzar solo las rocas válidas lo deja vulnerable; una inválida falla', () => {
    for (const good of [true, false]) {
      const s = setup(`der${good}`);
      lock(s, 1);
      const mg = mgOf(s.b);
      if (mg?.kind !== 'DERRUMBE') throw new Error('esperaba Derrumbe');
      run(s, 2500);
      const targets = good ? mg.rocks.filter((r) => r.valid) : [mg.rocks.find((r) => !r.valid)!];
      for (const rock of targets) {
        s.b.body.x = ROOM_CENTER_X;
        s.b.body.y = ROOM_CENTER_Y;
        s.p.body.x = rock.x;
        s.p.body.y = rock.y;
        expect(bossInteract(s.w, s.p)).toBe(true);
        expect(bossCarryingStone(s.w, s.p.id)).toBe(true);
        const a = Math.atan2(s.b.body.y - s.p.body.y, s.b.body.x - s.p.body.x);
        bossThrowStone(s.w, s.p.id, s.p.body.x, s.p.body.y, a);
        run(s, 1200, () => {
          s.b.body.vx = 0;
          s.b.body.vy = 0;
        });
        if (s.b.state.phase !== 'SHIELDED_MINIGAME') break;
      }
      expect(s.b.state.phase).toBe(good ? 'VULNERABLE' : 'COMBAT');
    }
  });

  it('Derrumbe: una roca que no le da se parte y vuelve a caer', () => {
    const s = setup();
    lock(s, 1);
    const mg = mgOf(s.b);
    if (mg?.kind !== 'DERRUMBE') throw new Error('esperaba Derrumbe');
    run(s, 2500);
    const rock = mg.rocks[0];
    s.p.body.x = rock.x;
    s.p.body.y = rock.y;
    bossInteract(s.w, s.p);
    // Lejos del Amaru, hacia la pared más cercana
    const a = Math.atan2(s.p.body.y - s.b.body.y, s.p.body.x - s.b.body.x);
    bossThrowStone(s.w, s.p.id, s.p.body.x, s.p.body.y, a);
    let fell = false;
    run(s, 900, () => (fell ||= rock.state === 'cae'));
    expect(fell).toBe(true);
  });

  it('Emboscada: bajo tierra; las cabezas en orden lo dejan vulnerable; fuera de orden se reinician', () => {
    const s = setup();
    lock(s, 2);
    const mg = mgOf(s.b);
    if (mg?.kind !== 'EMBOSCADA') throw new Error('esperaba Emboscada');
    expect(s.b.hidden).toBe(true);
    run(s, 500);
    const wrong = mg.order[1];
    hitAt(s, mg.pillars[mg.order[0]].x, mg.pillars[mg.order[0]].y);
    expect(mg.next).toBe(1);
    hitAt(s, mg.pillars[mg.order[2]].x, mg.pillars[mg.order[2]].y);
    expect(mg.next).toBe(0);
    expect(wrong).toBeDefined();
    for (const k of mg.order) hitAt(s, mg.pillars[k].x, mg.pillars[k].y);
    expect(s.b.state.phase).toBe('VULNERABLE');
    expect(s.b.hidden).toBe(false);
    // Vulnerable y fuera de la tierra: sus segmentos reciben el daño x2,25
    const hp = s.b.state.hp;
    hitAt(s, s.b.snake[1].x, s.b.snake[1].y);
    expect(hp - s.b.state.hp).toBe(Math.round(10 * 2.25));
  });

  it('Reensamblaje: piedras empujadas a su altar lo dejan vulnerable; una que llega al núcleo falla', () => {
    for (const good of [true, false]) {
      const s = setup(`re${good}`);
      lock(s, 3);
      const mg = mgOf(s.b);
      if (mg?.kind !== 'REENSAMBLAJE') throw new Error('esperaba Reensamblaje');
      run(s, 200);
      if (good) {
        // Por turnos: un golpe a cada piedra suelta, desde el lado opuesto a su altar
        for (let k = 0; k < 40 && s.b.state.phase === 'SHIELDED_MINIGAME'; k++) {
          for (const st of mg.stones) {
            if (st.anchored) continue;
            const altar = mg.altars.find((a) => a.glyph.id === st.glyph.id)!;
            // Si el camino recto pasa por el núcleo, primero en vertical (como lo rodearía un jugador)
            const to = nearCore(st, altar) ? { x: st.x, y: altar.y } : altar;
            const d = Math.hypot(to.x - st.x, to.y - st.y) || 1;
            hitAt(s, st.x, st.y, { x: st.x - ((to.x - st.x) / d) * 30, y: st.y - ((to.y - st.y) / d) * 30 });
          }
          run(s, 300);
        }
        expect(s.b.state.phase).toBe('VULNERABLE');
      } else {
        mg.stones[0].x = ROOM_CENTER_X + 40;
        mg.stones[0].y = ROOM_CENTER_Y;
        run(s, 3000);
        expect(s.b.state.phase).toBe('COMBAT');
      }
    }
  });
});

describe('Amaru: combate por tramos (v0.27.4)', () => {
  it('tramo 1 se desliza y golpea con la cola; tramo 2 se mete en las Paqarinas y deja barro; tramo 3 suma géiseres', () => {
    const s = setup();
    const seen: Set<string>[] = [new Set(), new Set(), new Set()];
    let mud = false;
    let hidden = false;
    for (let t = 0; t < 3; t++) {
      s.b.state.triggeredThresholds = AMARU_THRESHOLDS.map((_, i) => i < t);
      s.b.state.hp = Math.round(6000 * (1 - 0.2 * t)) - 10;
      s.b.state.phase = 'COMBAT';
      run(s, 16_000, () => {
        seen[t].add(s.b.pattern);
        if (t === 1 && s.b.mud.length) mud = true;
        if (s.b.hidden) hidden = true;
        s.w.enemyBullets.length = 0;
      });
    }
    expect(seen[0]).toContain('SLITHER');
    expect(seen[0]).toContain('TAIL_SLAM');
    expect(seen[0]).not.toContain('BURROW');
    expect(seen[1]).toContain('BURROW');
    expect(seen[2]).toContain('GEYSERS');
    expect(hidden).toBe(true);
    expect(mud).toBe(true);
    const m = s.b.mud[0] ?? { x: 0, y: 0 };
    s.b.mud.push({ x: 500, y: 500, r: 40, ms: 1000 });
    expect(bossSlowAt(s.w, 500, 500, 12)).toBeLessThan(1);
    expect(m).toBeDefined();
    expect(PAQARINAS).toHaveLength(6);
  });
});
