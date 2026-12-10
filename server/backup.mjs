import { audit } from './audit.mjs';
import { pool } from './db.mjs';

/**
 * v0.26.1: BACKUP MANUAL DE LA BASE DE DATOS EN STREAMING.
 *
 * Opción elegida: exportar las tablas en Node como JSON en streaming dentro de una transacción
 * `REPEATABLE READ READ ONLY` con cursores SQL (`DECLARE ... CURSOR` + `FETCH 500`), en vez de
 * instalar `postgresql-client` (`pg_dump`) en la imagen `node:22-alpine`.
 * Así funciona igual en Alpine, Railway y desarrollo local sin depender de la versión mayor del
 * servidor Postgres, mantiene la imagen mínima, usa memoria constante (~500 filas por lote) con
 * control de contrapresión (`drain`) y toma una foto consistente sin bloquear las partidas.
 */

export const DEFAULT_BACKUP_COOLDOWN_MS = 60_000;
const FETCH_BATCH = 500;
const SAFE_IDENT_RE = /^[a-z_][a-z0-9_]*$/;

/** v0.26.1: orden topológico de las tablas del esquema (las nuevas que aparezcan se agregan al final). */
export const BACKUP_TABLE_ORDER = [
  'admins',
  'teachers',
  'classes',
  'students',
  'runs',
  'answers',
  'cronica_seen',
  'custom_questions',
  'disabled_questions',
  'game_events',
  'codex_blocks',
  'codex_entities',
  'class_blocks',
  'block_grade_off',
  'app_settings',
  'audit_log'
];

let cooldownMs = DEFAULT_BACKUP_COOLDOWN_MS;
let inProgress = false;
let lastBackupAt = 0;

/** v0.26.1: comprueba si se puede iniciar un backup ahora mismo (1 a la vez y con límite de frecuencia). */
export function checkBackupRateLimit(now = Date.now()) {
  if (inProgress) {
    return { ok: false, status: 429, error: 'Ya hay un backup descargándose. Espera a que termine.' };
  }
  if (lastBackupAt > 0 && now - lastBackupAt < cooldownMs) {
    const waitSec = Math.max(1, Math.ceil((cooldownMs - (now - lastBackupAt)) / 1000));
    return { ok: false, status: 429, error: `Espera ${waitSec} s antes de descargar otro backup.` };
  }
  return { ok: true };
}

/** v0.26.1: solo para pruebas: ajusta el enfriamiento y reinicia el contador. */
export function resetBackupLimiterForTest(nextCooldownMs = DEFAULT_BACKUP_COOLDOWN_MS) {
  cooldownMs = nextCooldownMs;
  inProgress = false;
  lastBackupAt = 0;
}

/** v0.26.1: ordena las tablas existentes respetando `BACKUP_TABLE_ORDER` y descartando nombres inseguros. */
export function orderBackupTables(existingNames) {
  const valid = existingNames.filter((n) => typeof n === 'string' && SAFE_IDENT_RE.test(n));
  const set = new Set(valid);
  const ordered = BACKUP_TABLE_ORDER.filter((t) => set.has(t));
  const extras = valid.filter((t) => !BACKUP_TABLE_ORDER.includes(t)).sort();
  return [...ordered, ...extras];
}

async function writeChunk(res, chunk) {
  if (res.destroyed || res.writableEnded) return false;
  const buf = Buffer.from(chunk, 'utf8');
  if (res.write(buf)) return buf.length;
  await new Promise((resolve) => {
    const done = () => {
      res.off('drain', done);
      res.off('close', done);
      resolve();
    };
    res.on('drain', done);
    res.on('close', done);
  });
  return res.destroyed || res.writableEnded ? false : buf.length;
}

/**
 * v0.26.1: transmite toda la base como archivo `.json` descargable en una sola foto consistente
 * de solo lectura y registra la descarga en `audit_log`.
 */
export async function streamDatabaseBackup(req, res, { admin, version = '0.26.1' }) {
  if (!pool) {
    const err = new Error('El servidor no tiene base de datos configurada.');
    err.status = 503;
    throw err;
  }
  const allowed = checkBackupRateLimit();
  if (!allowed.ok) {
    const err = new Error(allowed.error);
    err.status = allowed.status;
    throw err;
  }

  inProgress = true;
  let client = null;
  let aborted = false;
  const onClose = () => {
    if (!res.writableEnded) aborted = true;
  };
  req.on('close', onClose);

  try {
    client = await pool.connect();
    await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await client.query("SET LOCAL statement_timeout = '120s'");

    const [tblRes, pkRes] = await Promise.all([
      client.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public'"),
      client.query(
        `SELECT c.relname::text AS table_name, array_agg(a.attname::text ORDER BY k.ord) AS cols
           FROM pg_index i
           JOIN pg_class c ON c.oid = i.indrelid
           JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
           JOIN LATERAL unnest(i.indkey) WITH ORDINALITY AS k(attnum, ord) ON true
           JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = k.attnum
          WHERE i.indisprimary
          GROUP BY c.relname`
      )
    ]);

    const tables = orderBackupTables(tblRes.rows.map((r) => r.tablename));
    const pkByTable = new Map();
    for (const r of pkRes.rows) {
      const rawCols = Array.isArray(r.cols) ? r.cols : [];
      const cols = rawCols.filter((c) => SAFE_IDENT_RE.test(c));
      if (cols.length) pkByTable.set(r.table_name, cols);
    }

    lastBackupAt = Date.now();
    const nowIso = new Date().toISOString();
    const stamp = nowIso.replace(/[:.]/g, '-').slice(0, 19);
    const filename = `gdc-backup-${stamp}.json`;

    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    });

    let bytes = 0;
    let totalRows = 0;
    const emit = async (text) => {
      const n = await writeChunk(res, text);
      if (n === false) return false;
      bytes += n;
      return true;
    };

    const header =
      `{\n` +
      `  "app": "Guardianes del Conocimiento II",\n` +
      `  "version": ${JSON.stringify(version)},\n` +
      `  "createdAt": ${JSON.stringify(nowIso)},\n` +
      `  "createdBy": ${JSON.stringify({ id: admin.id, email: admin.email })},\n` +
      `  "tables": {\n`;
    if (!(await emit(header))) aborted = true;

    for (let ti = 0; ti < tables.length && !aborted; ti++) {
      const table = tables[ti];
      const pk = pkByTable.get(table);
      const orderSql = pk ? ` ORDER BY ${pk.map((c) => `"${c}"`).join(', ')}` : '';
      await client.query(`DECLARE backup_cur NO SCROLL CURSOR FOR SELECT * FROM "${table}"${orderSql}`);
      try {
        if (!(await emit(`    ${JSON.stringify(table)}: [`))) {
          aborted = true;
          break;
        }
        let firstRow = true;
        while (!aborted) {
          const batch = await client.query(`FETCH ${FETCH_BATCH} FROM backup_cur`);
          if (batch.rows.length === 0) break;
          let chunk = '';
          for (const row of batch.rows) {
            chunk += (firstRow ? '\n      ' : ',\n      ') + JSON.stringify(row);
            firstRow = false;
            totalRows++;
          }
          if (!(await emit(chunk))) {
            aborted = true;
            break;
          }
        }
        const tail = `${firstRow ? '' : '\n    '}]${ti < tables.length - 1 ? ',' : ''}\n`;
        if (!aborted && !(await emit(tail))) aborted = true;
      } finally {
        await client.query('CLOSE backup_cur').catch(() => {});
      }
    }

    await client.query('COMMIT');
    client.release();
    client = null;

    if (!aborted) {
      // v0.26.1: se audita antes de cerrar la respuesta HTTP para que la fila ya exista al terminar la descarga
      await audit(
        { kind: 'admin', id: admin.id },
        'backup.descargar',
        { kind: 'backup', id: null },
        { filename, tables: tables.length, rows: totalRows, bytes }
      );
      await emit(`  },\n  "summary": ${JSON.stringify({ tables: tables.length, rows: totalRows })}\n}\n`);
      res.end();
    }
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    if (!res.headersSent) throw err;
    console.error('[backup] Error durante la transmisión:', err);
    res.destroy(err);
  } finally {
    req.off('close', onClose);
    if (client) client.release();
    inProgress = false;
  }
}
