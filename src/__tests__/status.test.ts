import { describe, expect, it } from 'vitest';
import { STATUS } from '../data/statusCatalog';
import { resolveHit, type DamageModifier } from '../rules/damage';
import { STATUS_TAG, StatusSet, statusDamageModifiers, type StatusDef } from '../rules/status';

describe('estados con etiquetas (v0.8.9)', () => {
  it('dura lo indicado y se quita solo', () => {
    const s = new StatusSet();
    s.add(STATUS.aturdido, 650);
    expect(s.has(STATUS_TAG.stunned)).toBe(true);
    expect(s.tick(600)).toBe(0);
    expect(s.remainingMs('aturdido')).toBe(50);
    expect(s.tick(50)).toBe(1);
    expect(s.has(STATUS_TAG.stunned)).toBe(false);
    expect(s.size).toBe(0);
  });

  it('refrescar se queda con la duración mayor (como Math.max de antes)', () => {
    const s = new StatusSet();
    s.add(STATUS.aturdido, 650);
    s.add(STATUS.aturdido, 300);
    expect(s.remainingMs('aturdido')).toBe(650);
    s.tick(500);
    s.add(STATUS.aturdido, 300);
    expect(s.remainingMs('aturdido')).toBe(300);
    expect(s.size).toBe(1);
  });

  it('acumular suma e ignorar no cambia nada', () => {
    const veneno: StatusDef = { id: 'veneno', tags: ['dano.continuo'], durationMs: 1000, stacking: 'acumular' };
    const marca: StatusDef = { id: 'marca', tags: ['marcado'], durationMs: 500, stacking: 'ignorar' };
    const s = new StatusSet();
    s.add(veneno);
    s.add(veneno, 400);
    expect(s.remainingMs('veneno')).toBe(1400);
    s.add(marca);
    s.add(marca, 2000);
    expect(s.remainingMs('marca')).toBe(500);
  });

  it('se pregunta por etiqueta y se quita por etiqueta o por id', () => {
    const congelado: StatusDef = { id: 'congelado', tags: [STATUS_TAG.stunned], durationMs: 800, stacking: 'refrescar' };
    const s = new StatusSet();
    s.add(congelado);
    s.add(STATUS.empujado);
    // Un estado nuevo con una etiqueta existente aturde sin tocar el código que pregunta
    expect(s.has(STATUS_TAG.stunned)).toBe(true);
    s.remove(STATUS_TAG.stunned);
    expect(s.has(STATUS_TAG.stunned)).toBe(false);
    expect(s.has(STATUS_TAG.knockback)).toBe(true);
    s.remove('empujado');
    expect(s.size).toBe(0);
  });

  it('varios estados terminan en el mismo tick sin perder ninguno', () => {
    const s = new StatusSet();
    s.add(STATUS.aturdido, 100);
    s.add(STATUS.empujado, 100);
    s.add(STATUS.invulnerable, 500);
    expect(s.tick(100)).toBe(2);
    expect(s.size).toBe(1);
    expect(s.has(STATUS_TAG.immune)).toBe(true);
  });

  it('inmune.dano hace que el pipeline de daño ignore el golpe', () => {
    const s = new StatusSet();
    const mods: DamageModifier[] = [];
    statusDamageModifiers(s, mods);
    expect(mods).toEqual([]);
    s.add(STATUS.invulnerable, 680);
    statusDamageModifiers(s, mods);
    expect(resolveHit({ amount: 20, sourceTeam: 'hostil' }, { team: 'jugador', modifiers: mods }).applied).toBe('ignorado');
  });

  it('una duración de 0 o menos no aplica el estado', () => {
    const s = new StatusSet();
    s.add(STATUS.aturdido, 0);
    expect(s.size).toBe(0);
  });
});
