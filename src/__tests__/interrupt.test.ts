import { describe, expect, it } from 'vitest';
import type { SkillId } from '../data/skillCatalog';
import { addMatchPlayer, applyMatchEvent, createMatch, runOf, type GunslingerSim, type KnightSim, type SimEvent, type SimMatch, type SimPlayer, type WarriorSim } from '../sim';
import type { ClassId } from '../data/classCatalog';

/** v0.19.0: un golpe que quita vida corta cargas y canalizaciones; el guerrero tiene armadura de casteo. */
function rig(classId: ClassId, skills: SkillId[]): { m: SimMatch; p: SimPlayer } {
  const m = createMatch({ seed: 'interrupcion', classId });
  const p = addMatchPlayer(m, 'a', 500, 400, classId);
  runOf(m, p).skillsUnlocked = skills;
  return { m, p };
}

const kit = (m: SimMatch, p: SimPlayer) => m.kits[p.id];

function hit(m: SimMatch, p: SimPlayer, damage = 10): SimEvent[] {
  const out: SimEvent[] = [];
  applyMatchEvent(m, { type: 'enemyStrike', id: 1, damage, fromX: p.body.x + 20, fromY: p.body.y, playerId: p.id }, out);
  return out;
}

const texts = (out: SimEvent[]) => out.flatMap((ev) => (ev.type === 'classFx' && ev.fx.k === 'floatText' ? [ev.fx.text] : []));

function hold(m: SimMatch, p: SimPlayer, ms: number): void {
  for (let t = 0; t < ms; t += m.world.stepMs) kit(m, p).step(m.world.stepMs);
}

describe('interrupciones y armadura de casteo (v0.19.0)', () => {
  it('caballero: el golpe corta la carga del Tajo, sin onda y sin gastar maná', () => {
    const { m, p } = rig('caballero', ['tajo']);
    const k = kit(m, p);
    const sim = k.sim as KnightSim;
    k.skillDown('tajo');
    hold(m, p, 600);
    expect(sim.tajoCharging).toBe(true);
    const mana = runOf(m, p).mana;
    expect(texts(hit(m, p))).toContain('¡Interrumpido!');
    expect(sim.tajoCharging).toBe(false);
    k.skillUp('tajo');
    expect(sim.waves).toHaveLength(0);
    expect(runOf(m, p).mana).toBe(mana);
  });

  it('pistolero: el golpe corta el Full shot (no dispara) y el Dead Eye', () => {
    const { m, p } = rig('pistolero', ['fullshot', 'deadeye']);
    const k = kit(m, p);
    const sim = k.sim as GunslingerSim;
    k.skillDown('fullshot');
    hold(m, p, 900);
    expect(sim.fullCharging).toBe(true);
    const ammo = sim.gun.ammo;
    expect(texts(hit(m, p))).toContain('¡Interrumpido!');
    expect(sim.fullCharging).toBe(false);
    k.skillUp('fullshot');
    expect(sim.gun.ammo).toBe(ammo);
    expect(sim.bullets).toHaveLength(0);

    p.state.status.clear();
    k.skillDown('deadeye');
    expect(sim.deadEyeChanneling).toBe(true);
    expect(texts(hit(m, p))).toContain('¡Interrumpido!');
    expect(sim.deadEyeChanneling).toBe(false);
    expect(sim.marked).toHaveLength(0);
  });

  it('guerrero: la preparación del mazazo y del giro no se corta (armadura)', () => {
    const { m, p } = rig('guerrero', ['giro']);
    const k = kit(m, p);
    const sim = k.sim as WarriorSim;
    k.secondaryDown();
    expect(sim.slamWindupMs).toBeGreaterThan(0);
    const windup = sim.slamWindupMs;
    expect(texts(hit(m, p))).toContain('Armadura');
    expect(sim.slamWindupMs).toBe(windup);
    hold(m, p, 2000);

    p.state.status.clear();
    k.skillDown('giro');
    expect(sim.spinWindupMs).toBeGreaterThan(0);
    expect(texts(hit(m, p))).toContain('Armadura');
    expect(sim.spinWindupMs).toBeGreaterThan(0);
  });

  it('sin quitar vida (o sin nada que cortar) no hay aviso', () => {
    const { m, p } = rig('caballero', ['tajo']);
    expect(texts(hit(m, p))).toHaveLength(0);
    const k = kit(m, p);
    p.state.status.clear();
    k.skillDown('tajo');
    m.cheats.infiniteHp = true;
    expect(texts(hit(m, p))).toHaveLength(0);
    expect((k.sim as KnightSim).tajoCharging).toBe(true);
  });
});
