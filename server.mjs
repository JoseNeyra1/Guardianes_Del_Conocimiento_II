import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { handleApi, setGameStats, studentContent, studentCronica } from './server/api.mjs';
import { guestId, newGuestCookie, sessionId } from './server/auth.mjs';
import { migrate, pool, query } from './server/db.mjs';
import { isDebugAllowedSync, loadSettings, maintenanceMessageSync } from './server/settings.mjs';
import { attachGameServer } from './server/game/gameServer.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.join(__dirname, 'dist');
const PORT = Number(process.env.PORT) || 3001;
const HOST = '0.0.0.0';
const gzipAsync = promisify(zlib.gzip);
const brotliAsync = promisify(zlib.brotliCompress);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav'
};

const server = http.createServer(async (req, res) => {
  const method = req.method || 'GET';
  const pathname = (req.url || '/').split('?')[0];
  if (pathname.startsWith('/api/')) {
    await handleApi(req, res, pathname);
    return;
  }
  if (method !== 'GET' && method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  // v0.7.1: una URL mal codificada (`/%E0%A4%A`) o con byte nulo tiraba el proceso.
  let rawPath;
  try {
    rawPath = decodeURIComponent(pathname);
  } catch {
    rawPath = null;
  }
  if (rawPath === null || rawPath.includes('\0')) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  if (rawPath === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(method === 'HEAD' ? undefined : JSON.stringify({ status: 'ok' }));
    return;
  }

  // Panel del profesor: /profesor sirve profesor.html (página aparte de Vite)
  const isTeacherPage = rawPath === '/profesor' || rawPath === '/profesor/';
  // v0.26.0: panel del admin (el equipo del juego)
  const isAdminPage = rawPath === '/admin' || rawPath === '/admin/';
  const relPath =
    rawPath === '/' ? 'index.html' : isTeacherPage ? 'profesor.html' : isAdminPage ? 'admin.html' : rawPath.replace(/^[/\\]+/, '');
  const resolvedPath = path.resolve(DIST_DIR, relPath);

  if (!resolvedPath.startsWith(DIST_DIR + path.sep) && resolvedPath !== DIST_DIR) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  const serveFile = async (targetPath, isFallback = false) => {
    let entry;
    try {
      entry = await loadStatic(targetPath);
    } catch (err) {
      if ((err.code === 'ENOENT' || err.code === 'EISDIR') && !isFallback && !path.extname(relPath)) {
        return serveFile(path.join(DIST_DIR, 'index.html'), true);
      }
      const code = err.code === 'ENOENT' || err.code === 'EISDIR' ? 404 : 500;
      if (code === 500) console.error('[static]', targetPath, err);
      res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(code === 404 ? '404 Not Found' : '500 Internal Server Error');
      return;
    }

    const headers = {
      'Content-Type': entry.type,
      'Cache-Control': entry.cacheControl,
      ETag: entry.etag,
      'X-Content-Type-Options': 'nosniff'
    };
    if (entry.compressible) headers.Vary = 'Accept-Encoding';

    // v0.7.1: el navegador ya tiene esta versión → 304 sin cuerpo
    if (req.headers['if-none-match'] === entry.etag) {
      res.writeHead(304, headers);
      res.end();
      return;
    }

    let body = entry.body;
    const accept = String(req.headers['accept-encoding'] || '');
    if (entry.compressible) {
      if (/\bbr\b/.test(accept)) {
        body = await entry.br();
        headers['Content-Encoding'] = 'br';
      } else if (/\bgzip\b/.test(accept)) {
        body = await entry.gzip();
        headers['Content-Encoding'] = 'gzip';
      }
    }
    headers['Content-Length'] = body.length;
    res.writeHead(200, headers);
    res.end(method === 'HEAD' ? undefined : body);
  };

  try {
    await serveFile(resolvedPath);
  } catch (err) {
    console.error('[static]', err);
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end();
  }
});

// ---------------------------------------------------------------------------
// v0.7.1: archivos estáticos en memoria, con ETag y versiones comprimidas.
// dist/ pesa ~2 MB, así que cabe entero. Cada petición solo hace un stat() para
// detectar si el archivo cambió (p. ej. tras `npm run build` en local).
// ---------------------------------------------------------------------------
const COMPRESSIBLE = new Set(['.html', '.css', '.js', '.mjs', '.json', '.svg', '.txt']);
const staticCache = new Map();

/** Comprime una sola vez y guarda la promesa (zlib asíncrono: no bloquea el servidor). */
function lazyCompress(fn, buf) {
  let p = null;
  return () => (p ??= fn(buf));
}

async function loadStatic(filePath) {
  const st = await fs.promises.stat(filePath);
  if (st.isDirectory()) throw Object.assign(new Error('directory'), { code: 'EISDIR' });
  const hit = staticCache.get(filePath);
  if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) return hit;

  const body = await fs.promises.readFile(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const compressible = COMPRESSIBLE.has(ext) && body.length > 1024;
  const entry = {
    mtimeMs: st.mtimeMs,
    size: st.size,
    body,
    type: MIME_TYPES[ext] || 'application/octet-stream',
    // Los archivos de assets/ llevan hash en el nombre: se pueden cachear para siempre.
    cacheControl: filePath.includes(`${path.sep}assets${path.sep}`)
      ? 'public, max-age=31536000, immutable'
      : 'no-cache',
    etag: `"${crypto.createHash('sha1').update(body).digest('base64url').slice(0, 22)}"`,
    compressible,
    gzip: lazyCompress((b) => gzipAsync(b, { level: 9 }), body),
    br: lazyCompress(
      (b) =>
        brotliAsync(b, {
          params: {
            [zlib.constants.BROTLI_PARAM_QUALITY]: 9,
            [zlib.constants.BROTLI_PARAM_SIZE_HINT]: b.length
          }
        }),
      body
    )
  };
  staticCache.set(filePath, entry);
  return entry;
}

/**
 * v0.7.4: si la base no está lista al arrancar (p. ej. Postgres de Railway todavía
 * levantándose), se reintenta la migración en segundo plano en vez de rendirse.
 */
async function migrateWithRetry(attempt = 1) {
  try {
    await migrate();
    // v0.26.1: precarga en caché los ajustes del servidor (mantenimiento y depuración)
    await loadSettings();
  } catch (err) {
    console.error(`[db] No se pudieron crear las tablas (intento ${attempt}):`, err.message || err.code || String(err));
    if (attempt < 6) {
      const timer = setTimeout(() => migrateWithRetry(attempt + 1), Math.min(60_000, 5_000 * attempt));
      timer.unref();
    }
  }
}

// v0.12.2: servidor de partidas por WebSocket (/ws) en el mismo puerto. Usa el protocolo y la
// simulación compilados en dist-server/ (`npm run build:server`); sin ellos, el juego por red no arranca.
let gameServer = null;
/** v0.14.7: un tope de capacidad desde una variable de entorno (entero positivo, o se ignora). */
function envLimit(key, raw) {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? { [key]: n } : {};
}
try {
  const game = await import('./dist-server/game.mjs');
  gameServer = attachGameServer(server, {
    game,
    dev: process.env.NODE_ENV !== 'production',
    // v0.14.7: topes de capacidad (sin variable, los de gameServer.mjs)
    ...envLimit('maxMatches', process.env.MAX_MATCHES),
    ...envLimit('maxPlayers', process.env.MAX_PLAYERS_ONLINE),
    // v0.26.1: GAME_DEBUG=1 es el interruptor maestro; el ajuste en base puede apagarla o limitarla en horario escolar
    debug: () => isDebugAllowedSync(process.env.GAME_DEBUG === '1'),
    // v0.26.1: modo mantenimiento (bloquea salas y partidas nuevas con el mensaje del admin)
    maintenance: () => maintenanceMessageSync(),
    // v0.12.6: la Crónica del alumno (temas de su clase); el invitado usa todos los temas
    async cronicaOf(id) {
      return id.startsWith('a:') ? studentCronica(Number(id.slice(2))) : null;
    },
    // v0.25.3: las fichas de los bloques activos de la clase del alumno (invitado: las de prueba)
    async contentOf(id) {
      return id.startsWith('a:') ? studentContent(Number(id.slice(2))) : null;
    },
    // Alumno con sesión, o invitado (con su cookie, o una nueva en la respuesta del upgrade)
    async identify(req) {
      const student = sessionId(req, 's');
      if (student) {
        // v0.12.3: el nombre que ven los demás en el lobby (sin base, un nombre genérico)
        const r = await query('SELECT name FROM students WHERE id = $1', [student]).catch(() => null);
        return { id: `a:${student}`, kind: 'alumno', name: r?.rows[0]?.name ?? 'Alumno' };
      }
      const g = guestId(req) ?? null;
      const fresh = g ? null : newGuestCookie(req);
      const id = g ?? fresh.id;
      return { id: `g:${id}`, kind: 'invitado', name: `Invitado ${id.slice(0, 4).toUpperCase()}`, setCookie: fresh?.cookie };
    }
  });
  setGameStats(() => gameServer.stats());
} catch (err) {
  console.warn('[juego] Sin servidor de partidas (¿falta `npm run build:server`?):', err.message);
}

// Como antes, se espera al primer intento para que las primeras peticiones encuentren
// las tablas; si falla, los reintentos siguen en segundo plano y el juego (invitado) funciona.
migrateWithRetry().finally(() => {
  server.listen(PORT, HOST, () => {
    console.log(`Server listening on http://${HOST}:${PORT}`);
  });
});

// v0.7.4: apagado ordenado (Railway manda SIGTERM al redesplegar): se dejan de
// aceptar conexiones, se terminan las peticiones en curso y se cierra el pool.
let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[server] ${signal} recibido: cerrando…`);
  const force = setTimeout(() => process.exit(1), 10_000);
  force.unref();
  gameServer?.close();
  server.close(async () => {
    await pool?.end().catch(() => {});
    process.exit(0);
  });
  server.closeIdleConnections?.();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
