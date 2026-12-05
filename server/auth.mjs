import crypto from 'node:crypto';

/**
 * Contraseñas y PIN con scrypt (incluido en Node) y sesiones en cookies firmadas con HMAC.
 * SESSION_SECRET viene de las variables de Railway (o del .env en local).
 */

const SECRET =
  process.env.SESSION_SECRET ||
  (() => {
    console.warn('[auth] SESSION_SECRET no está definida: se usa una temporal (las sesiones se pierden al reiniciar).');
    return crypto.randomBytes(32).toString('hex');
  })();

export function hashSecret(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(plain), salt, 32).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifySecret(plain, stored) {
  if (!stored) return false;
  const [, salt, hash] = stored.split('$');
  if (!salt || !hash) return false;
  const test = crypto.scryptSync(String(plain), salt, 32);
  const real = Buffer.from(hash, 'hex');
  return real.length === test.length && crypto.timingSafeEqual(real, test);
}

const COOKIE = { t: 'gdc_t', s: 'gdc_s' };
const MAX_AGE_S = 60 * 60 * 24 * 30;

function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const mac = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  return `${body}.${mac}`;
}

function unsign(token) {
  if (!token || !token.includes('.')) return null;
  const [body, mac] = token.split('.');
  const expected = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function isHttps(req) {
  return req.headers['x-forwarded-proto'] === 'https';
}

/** role: 't' profesor, 's' alumno. */
export function setSession(req, res, role, id) {
  const token = sign({ r: role, id, exp: Date.now() + MAX_AGE_S * 1000 });
  const flags = `Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE_S}${isHttps(req) ? '; Secure' : ''}`;
  appendCookie(res, `${COOKIE[role]}=${token}; ${flags}`);
}

export function clearSession(req, res, role) {
  appendCookie(res, `${COOKIE[role]}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isHttps(req) ? '; Secure' : ''}`);
}

function appendCookie(res, value) {
  const prev = res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', prev ? [].concat(prev, value) : value);
}

/** Id del profesor o alumno con sesión, o null. */
export function sessionId(req, role) {
  const payload = unsign(parseCookies(req)[COOKIE[role]]);
  return payload && payload.r === role && Number.isInteger(payload.id) ? payload.id : null;
}

/** Límite simple de intentos de inicio de sesión (en memoria). */
const attempts = new Map();
export function tooManyAttempts(key, max = 10, windowMs = 5 * 60 * 1000) {
  const now = Date.now();
  const list = (attempts.get(key) || []).filter((t) => now - t < windowMs);
  list.push(now);
  attempts.set(key, list);
  if (attempts.size > 5000) attempts.clear();
  return list.length > max;
}

export function randomClassCode() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 4; i++) s += chars[crypto.randomInt(chars.length)];
  return `HIST-${s}`;
}
