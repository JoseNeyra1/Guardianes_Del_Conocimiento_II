import { describe, expect, it } from 'vitest';
import { GRADES, gradeOf } from '../content.mjs';
import { sessionPayload, setSession, tempPassword } from '../auth.mjs';
import { GRADES as TS_GRADES, gradeLabel } from '../../src/data/codexContent';

/** v0.26.0: panel del admin. */
function fakeRes() {
  const headers = {};
  return { headers, getHeader: (k) => headers[k], setHeader: (k, v) => (headers[k] = v) };
}
const reqWith = (cookie) => ({ headers: { cookie } });

describe('panel del admin (v0.26.0)', () => {
  it('los grados del servidor y del navegador son los mismos', () => {
    expect([...TS_GRADES]).toEqual(GRADES);
    expect(gradeOf('S3')).toBe('S3');
    expect(gradeOf('s3')).toBeNull();
    expect(gradeOf(undefined)).toBeNull();
    expect(gradeLabel('S3')).toBe('3.º de Secundaria');
    expect(gradeLabel('P1')).toBe('1.º de Primaria');
    expect(gradeLabel(null)).toBe('Sin grado');
  });

  it('la contraseña temporal tiene 12 caracteres sin letras que se confunden', () => {
    const seen = new Set();
    for (let i = 0; i < 200; i++) {
      const p = tempPassword();
      expect(p).toMatch(/^[a-km-zA-HJ-NP-Z2-9]{12}$/);
      expect(p).not.toMatch(/[lIO01]/);
      seen.add(p);
    }
    expect(seen.size).toBe(200);
  });

  it('la sesión lleva su generación y el admin tiene su propia cookie', () => {
    const res = fakeRes();
    setSession({ headers: {} }, res, 'a', 7, 3);
    const cookie = String(res.headers['Set-Cookie']).split(';')[0];
    expect(cookie.startsWith('gdc_a=')).toBe(true);
    expect(String(res.headers['Set-Cookie'])).toContain('Max-Age=43200');
    expect(sessionPayload(reqWith(cookie), 'a')).toEqual({ id: 7, gen: 3 });
    // Una cookie de admin no sirve como profesor
    expect(sessionPayload(reqWith(cookie.replace('gdc_a=', 'gdc_t=')), 't')).toBeNull();
    // Una sesión vieja (sin generación) cuenta como la generación 0
    const res2 = fakeRes();
    setSession({ headers: {} }, res2, 't', 5);
    expect(sessionPayload(reqWith(String(res2.headers['Set-Cookie']).split(';')[0]), 't')).toEqual({ id: 5, gen: 0 });
  });
});
