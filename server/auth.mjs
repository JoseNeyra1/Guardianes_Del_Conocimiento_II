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

/**
 * v0.7.2: scrypt asíncrono. La versión síncrona congelaba todo el servidor
 * (~50-100 ms por cada inicio de sesión), incluidos los archivos del juego.
 */
const scryptAsync = (plain, salt) =>
  new Promise((resolve, reject) =>
    crypto.scrypt(String(plain), salt, 32, (err, key) => (err ? reject(err) : resolve(key)))
  );

export async function hashSecret(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = (await scryptAsync(plain, salt)).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export async function verifySecret(plain, stored) {
  if (!stored) return false;
  const [, salt, hash] = stored.split('$');
  if (!salt || !hash) return false;
  const test = await scryptAsync(plain, salt);
  const real = Buffer.from(hash, 'hex');
  return real.length === test.length && crypto.timingSafeEqual(real, test);
}

/** Hash de relleno: permite gastar el mismo tiempo cuando el correo no existe. */
const DUMMY_HASH = `scrypt$${crypto.randomBytes(16).toString('hex')}$${'0'.repeat(64)}`;
export async function burnVerifyTime(plain) {
  await verifySecret(plain, DUMMY_HASH);
  return false;
}

const COOKIE = { t: 'gdc_t', s: 'gdc_s', g: 'gdc_g', a: 'gdc_a' };
const MAX_AGE_S = 60 * 60 * 24 * 30;
/** v0.26.0: la sesión del admin dura menos (12 h). */
const MAX_AGE_BY_ROLE = { a: 60 * 60 * 12 };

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

/**
 * role: 't' profesor, 's' alumno, 'a' admin (v0.26.0).
 * v0.26.0: `gen` = generación de la sesión de la cuenta; al reiniciar la contraseña o suspender,
 * sube y las sesiones abiertas con la anterior dejan de valer.
 */
export function setSession(req, res, role, id, gen = 0) {
  const maxAge = MAX_AGE_BY_ROLE[role] ?? MAX_AGE_S;
  const token = sign({ r: role, id, g: gen, exp: Date.now() + maxAge * 1000 });
  const flags = `Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${isHttps(req) ? '; Secure' : ''}`;
  appendCookie(res, `${COOKIE[role]}=${token}; ${flags}`);
}

export function clearSession(req, res, role) {
  appendCookie(res, `${COOKIE[role]}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isHttps(req) ? '; Secure' : ''}`);
}

function appendCookie(res, value) {
  const prev = res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', prev ? [].concat(prev, value) : value);
}

/** v0.26.0: id y generación de la sesión, o null. */
export function sessionPayload(req, role) {
  const payload = unsign(parseCookies(req)[COOKIE[role]]);
  return payload && payload.r === role && Number.isInteger(payload.id) ? { id: payload.id, gen: Number.isInteger(payload.g) ? payload.g : 0 } : null;
}

/** Contraseña temporal para invitar o reiniciar (12 caracteres, sin letras que se confunden). */
export function tempPassword() {
  const abc = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(12);
  return [...bytes].map((b) => abc[b % abc.length]).join('');
}

/** Id del profesor o alumno con sesión, o null. */
export function sessionId(req, role) {
  const payload = unsign(parseCookies(req)[COOKIE[role]]);
  return payload && payload.r === role && Number.isInteger(payload.id) ? payload.id : null;
}

/**
 * v0.12.2: id anónimo y firmado del INVITADO para el servidor de partidas (no toca la base
 * de datos). Sirve para reconocerlo al reconectar.
 */
export function guestId(req) {
  const payload = unsign(parseCookies(req)[COOKIE.g]);
  return payload && payload.r === 'g' && typeof payload.id === 'string' && /^[a-z0-9]{12}$/.test(payload.id) ? payload.id : null;
}

/** Crea un invitado nuevo: su id y la cabecera Set-Cookie que lo guarda en el navegador. */
export function newGuestCookie(req) {
  const id = crypto.randomBytes(9).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, '0').slice(0, 12).padEnd(12, '0');
  const token = sign({ r: 'g', id, exp: Date.now() + MAX_AGE_S * 1000 });
  const flags = `Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE_S}${isHttps(req) ? '; Secure' : ''}`;
  return { id, cookie: `${COOKIE.g}=${token}; ${flags}` };
}

/** Límite simple de intentos de inicio de sesión (en memoria). */
const attempts = new Map();
const MAX_WINDOW_MS = 60 * 60 * 1000; // la ventana más larga que se usa (registro)
const MAX_KEYS = 20000;

export function tooManyAttempts(key, max = 10, windowMs = 5 * 60 * 1000) {
  const now = Date.now();
  const list = (attempts.get(key) || []).filter((t) => now - t < windowMs);
  list.push(now);
  attempts.delete(key); // reinsertar = queda al final (más reciente) en el orden del Map
  attempts.set(key, list);
  if (attempts.size > MAX_KEYS) pruneAttempts(now);
  return list.length > max;
}

/** Tras un inicio de sesión correcto, los intentos de esa clave dejan de contar. */
export function clearAttempts(key) {
  attempts.delete(key);
}

/**
 * v0.7.2: antes se vaciaba el mapa entero al llegar a 5000 claves, así que bastaba
 * con mandar claves distintas para borrar todos los contadores. Ahora se quitan
 * solo las caducadas y, si aún sobran, las más antiguas.
 */
function pruneAttempts(now) {
  for (const [k, list] of attempts) {
    if (now - list[list.length - 1] >= MAX_WINDOW_MS) attempts.delete(k);
  }
  for (const k of attempts.keys()) {
    if (attempts.size <= MAX_KEYS * 0.75) break;
    attempts.delete(k);
  }
}

/**
 * IP del cliente. Railway (como la mayoría de proxies) AÑADE la IP real al final de
 * X-Forwarded-For; las primeras entradas las puede inventar el cliente.
 */
export function clientIp(req) {
  const xff = String(req.headers['x-forwarded-for'] || '');
  const last = xff.split(',').pop().trim();
  return last || String(req.socket.remoteAddress || '');
}

export function randomClassCode() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 4; i++) s += chars[crypto.randomInt(chars.length)];
  return `HIST-${s}`;
}
