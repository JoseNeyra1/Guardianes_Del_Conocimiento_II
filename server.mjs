import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.join(__dirname, 'dist');
const PORT = Number(process.env.PORT) || 3001;
const HOST = '0.0.0.0';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav'
};

const server = http.createServer((req, res) => {
  const method = req.method || 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  const rawPath = decodeURIComponent((req.url || '/').split('?')[0]);

  if (rawPath === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(method === 'HEAD' ? undefined : JSON.stringify({ status: 'ok' }));
    return;
  }

  const relPath = rawPath === '/' ? 'index.html' : rawPath.replace(/^[/\\]+/, '');
  const resolvedPath = path.resolve(DIST_DIR, relPath);

  if (!resolvedPath.startsWith(DIST_DIR + path.sep) && resolvedPath !== DIST_DIR) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  const serveFile = (targetPath, isFallback = false) => {
    fs.readFile(targetPath, (err, content) => {
      if (err) {
        if (err.code === 'ENOENT' && !isFallback && !path.extname(relPath)) {
          serveFile(path.join(DIST_DIR, 'index.html'), true);
          return;
        }
        const code = err.code === 'ENOENT' ? 404 : 500;
        res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(code === 404 ? '404 Not Found' : '500 Internal Server Error');
        return;
      }

      const ext = path.extname(targetPath).toLowerCase();
      const cacheControl = targetPath.includes(`${path.sep}assets${path.sep}`)
        ? 'public, max-age=31536000, immutable'
        : 'no-cache';

      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': cacheControl
      });
      res.end(method === 'HEAD' ? undefined : content);
    });
  };

  serveFile(resolvedPath);
});

server.listen(PORT, HOST, () => {
  console.log(`Server listening on http://${HOST}:${PORT}`);
});
