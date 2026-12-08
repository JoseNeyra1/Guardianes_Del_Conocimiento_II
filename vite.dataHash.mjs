// v0.14.7: HUELLA DE LOS DATOS DEL JUEGO. Un resumen (sha256, 12 letras) de todos los archivos
// de src/data/ (salas, habilidades, objetos, balance…). Vite la pone en el navegador y en
// dist-server; al presentarse, si no coinciden, el servidor pide recargar la página
// (un navegador con datos viejos simularía distinto que el servidor).
// Va junto a los vite.config (no en tools/) porque el Dockerfile la copia para compilar.
//   node vite.dataHash.mjs   → imprime la huella actual
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DATA_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'src/data');

function files(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]))
    .sort();
}

export function dataHash(dir = DATA_DIR) {
  const h = crypto.createHash('sha256');
  for (const f of files(dir)) {
    h.update(path.relative(dir, f).split(path.sep).join('/'));
    h.update('\0');
    // Sin \r: la huella es la misma en Windows y en Linux (Railway)
    h.update(fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n'));
    h.update('\0');
  }
  return h.digest('hex').slice(0, 12);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(dataHash());
