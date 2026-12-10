import { describe, expect, it } from 'vitest';
import { classKpis, entitiesOfPage, kpiCsv, lightOf, studentKpis, type KpiEvent, type KpiStudent } from '../teacher/kpis';

/** v0.25.1: resumen, alertas, matriz de dominio y ficha del alumno desde la telemetría. */

const NOW = Date.parse('2026-12-10T12:00:00Z');
const day = (n: number) => new Date(NOW - n * 24 * 3600 * 1000).toISOString();
const st = (id: number, name: string): KpiStudent => ({ id, name, last_seen: null, runs: 0, max_floor: 0, victories: 0 });
const ev = (s: number, t: KpiEvent['t'], d: Record<string, unknown>, at = day(1), r: number | null = 1): KpiEvent => ({ s, r, t, d, at });
const puzzle = (s: number, pieces: string[], mistakes: number, kind = 'NAZCA', at = day(1)) =>
  ev(s, 'acertijo', { kind, pieces, mistakes, distractors: 0, fallback: false, self: true, floor: 1 }, at);

describe('KPIs del aula (v0.25.1)', () => {
  it('las hojas dicen qué fichas tratan', () => {
    expect(entitiesOfPage('chavin_templo')).toEqual(['chavin']);
    expect(entitiesOfPage('hoja_cronologia')).toHaveLength(10);
    expect(entitiesOfPage('hoja_sellos')).toEqual([]);
  });

  it('matriz: gris, ámbar, azul y verde', () => {
    const events = [
      ev(1, 'hoja', { page: 'paracas_mantos' }), // ámbar: recogida sin leer
      ev(1, 'codice', { ms: 5000, pages: [{ id: 'x', pages: ['mochica_valles'], ms: 3000 }] }), // azul: leída
      ev(1, 'codice', { ms: 900, pages: [{ id: 'y', pages: ['inca_cusco'], ms: 900 }] }), // muy corto: no cuenta
      puzzle(1, ['chavin', 'caral'], 0), // verde
      puzzle(1, ['nazca'], 2) // con errores y sin leer: ámbar
    ];
    const k = studentKpis(st(1, 'Ana'), events);
    expect(k.mastery.paracas).toBe('ambar');
    expect(k.mastery.mochica).toBe('azul');
    expect(k.mastery.inca).toBe('gris');
    expect(k.mastery.chavin).toBe('verde');
    expect(k.mastery.caral).toBe('verde');
    expect(k.mastery.nazca).toBe('ambar');
    expect(k.mastery.wari).toBe('gris');
    expect(k.codexReads).toBe(1);
  });

  it('resumen de la clase', () => {
    const events = [
      puzzle(1, ['chavin'], 0),
      puzzle(1, ['caral'], 1),
      puzzle(2, ['chavin'], 0),
      puzzle(2, ['wari'], 0),
      ev(1, 'sello', { boss: 'Amaru', seal: 1, of: 3, threshold: 75, ok: true, floor: 1 }),
      ev(1, 'sello', { boss: 'Amaru', seal: 2, of: 3, threshold: 50, ok: false, floor: 1 }),
      ev(2, 'codice', { ms: 4000, pages: [{ id: 'a', pages: ['chavin_tello'], ms: 4000 }] }),
      ev(1, 'partida', { classId: 'pistolero', ms: 20 * 60000, floor: 2, result: 'derrota', partners: [] }),
      ev(2, 'partida', { classId: 'caballero', ms: 10 * 60000, floor: 1, result: 'salida', partners: ['Ana'] })
    ];
    const k = classKpis([st(1, 'Ana'), st(2, 'Beto'), st(3, 'Caro')], events, NOW);
    expect(k.summary).toMatchObject({ total: 3, active: 2, played: 2, puzzles: 4, cleanPct: 75, seals: 2, sealsOkPct: 50, codexReadersPct: 50 });
    expect(k.summary.avgPlayMs).toBe(15 * 60000);
    // chavín: 2 de 2 sin errores (pocas salas → gris); el formato NAZCA tiene 4
    expect(k.formats[0]).toMatchObject({ id: 'NAZCA', puzzles: 4, clean: 3, light: 'verde' });
    expect(k.entities.find((e) => e.id === 'caral')).toMatchObject({ puzzles: 1, light: 'gris' });
    // Caro nunca jugó: alerta de inactivo
    expect(k.alerts).toEqual([{ kind: 'inactivo', studentId: 3, name: 'Caro', detail: 'Nunca jugó.' }]);
  });

  it('semáforo: verde ≥ 70 %, rojo < 40 %, gris con pocas salas', () => {
    expect(lightOf(7, 10)).toBe('verde');
    expect(lightOf(5, 10)).toBe('ambar');
    expect(lightOf(3, 10)).toBe('rojo');
    expect(lightOf(2, 2)).toBe('gris');
  });

  it('alertas: inactivo por días, impulsivo y bloqueado contra el mismo jefe', () => {
    const events = [
      // Beto: muchos errores, nunca lee
      puzzle(2, ['chavin'], 3),
      puzzle(2, ['caral'], 2),
      puzzle(2, ['wari'], 2),
      // Caro: acierta, pero cae dos veces con el mismo jefe (el sello dice cuál)
      puzzle(3, ['chavin'], 0),
      puzzle(3, ['caral'], 0),
      puzzle(3, ['wari'], 1),
      ev(3, 'sello', { boss: 'Kuntur', ok: false, floor: 2 }, day(1), 7),
      ev(3, 'muerte', { floor: 2, room: 'BOSS', cause: 'jefe', level: 4 }, day(1), 7),
      // la caída puede llegar antes que el sello de esa run: igual cuenta para el mismo jefe
      ev(3, 'muerte', { floor: 2, room: 'BOSS', cause: 'sello', level: 4 }, day(1), 8),
      ev(3, 'sello', { boss: 'Kuntur', ok: false, floor: 2 }, day(1), 8),
      // Ana jugó hace 10 días
      puzzle(1, ['chavin'], 0, 'NAZCA', day(10))
    ];
    const k = classKpis([st(1, 'Ana'), st(2, 'Beto'), st(3, 'Caro')], events, NOW);
    const kinds = k.alerts.map((a) => `${a.name}:${a.kind}`);
    expect(kinds).toEqual(['Ana:inactivo', 'Beto:impulsivo', 'Caro:bloqueado']);
    expect(k.alerts[2].detail).toContain('2 veces contra Kuntur');
    // con 14 días de margen, Ana ya no está inactiva
    expect(classKpis([st(1, 'Ana')], events, NOW, 14).alerts).toEqual([]);
    expect(k.students[1].profile).toBe('impulsivo');
  });

  it('ficha: clase favorita por tiempo, historial reciente primero y perfil investigador', () => {
    const events = [
      ev(1, 'partida', { classId: 'pistolero', ms: 5 * 60000, floor: 1, result: 'derrota', partners: [] }, day(3)),
      ev(1, 'partida', { classId: 'curandero', ms: 30 * 60000, floor: 3, result: 'victoria', partners: ['Beto'] }, day(2)),
      ev(1, 'codice', { ms: 6000, pages: [{ id: 'a', pages: ['chavin_tello'], ms: 6000 }] }),
      ev(1, 'codice', { ms: 6000, pages: [{ id: 'b', pages: ['inca_cusco'], ms: 6000 }] }),
      puzzle(1, ['chavin'], 0),
      puzzle(1, ['inca'], 0)
    ];
    const k = studentKpis(st(1, 'Ana'), events);
    expect(k.favoriteClass).toBe('curandero');
    expect(k.partidas.map((p) => p.result)).toEqual(['victoria', 'derrota']);
    expect(k.partidas[0].partners).toEqual(['Beto']);
    expect(k.profile).toBe('investigador');
  });

  it('el reporte de KPIs no tiene notas ni aciertos de preguntas', () => {
    const csv = kpiCsv(classKpis([st(1, 'Ana; la "rápida"')], [puzzle(1, ['chavin'], 0)], NOW));
    const [head, row] = csv.slice(1).split('\r\n');
    expect(head).not.toMatch(/nota|acierto|pregunta/i);
    expect(row.startsWith('"Ana; la ""rápida"""')).toBe(true);
  });
});
