import { hasDb, query } from './db.mjs';

/**
 * v0.26.1: REGISTRO DE AUDITORÍA (`audit_log`).
 * Guarda quién creó, publicó, aprobó o borró contenido, quién gestionó profesores o transfirió
 * clases, y quién cambió la configuración o descargó un backup.
 *
 * Reglas de seguridad:
 * - Nunca rompe la acción principal si falla (en transacciones usa `SAVEPOINT`).
 * - Nunca guarda contraseñas, hashes, PIN, tokens ni el texto largo de las fichas en `details`.
 */

export const ACTOR_KINDS = ['admin', 'teacher', 'system'];

/** v0.26.1: todas las acciones auditadas (el panel filtra por acción exacta o por prefijo). */
export const AUDIT_ACTIONS = [
  'ficha.crear',
  'ficha.publicar',
  'ficha.borrar',
  'ficha.aprobar',
  'ficha.devolver',
  'bloque.crear',
  'bloque.borrar',
  'bloque.grados',
  'profesor.invitar',
  'profesor.suspender',
  'profesor.reactivar',
  'profesor.reiniciar_clave',
  'clase.transferir',
  'config.mantenimiento',
  'config.depuracion',
  'config.horario',
  'backup.descargar'
];

export const AUDIT_GROUPS = ['ficha', 'bloque', 'profesor', 'clase', 'config', 'backup'];

/** v0.26.1: claves prohibidas en `details`: credenciales, secretos y campos largos del Códice. */
const FORBIDDEN_KEY_RE = /^(pass|password|pass_hash|passHash|current|pin|pin_hash|pinHash|token|secret|cookie|hash|codex_text|codexText|summary|hint|wall)$/i;
const FORBIDDEN_SUFFIX_RE = /(password|pass_hash|passHash|pin_hash|pinHash|token|secret|cookie)$/i;
const MAX_DETAIL_STR = 300;
const MAX_DEPTH = 3;

/** v0.26.1: limpia `details` para que nunca entren contraseñas, tokens ni textos completos de fichas. */
export function cleanAuditDetails(value, depth = 0) {
  if (value === null || value === undefined) return depth === 0 ? {} : null;
  if (typeof value === 'boolean' || typeof value === 'number') {
    return Number.isFinite(value) || typeof value === 'boolean' ? value : null;
  }
  if (typeof value === 'string') {
    return value.length > MAX_DETAIL_STR ? value.slice(0, MAX_DETAIL_STR) : value;
  }
  if (depth >= MAX_DEPTH) return null;
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => cleanAuditDetails(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (FORBIDDEN_KEY_RE.test(k) || FORBIDDEN_SUFFIX_RE.test(k)) continue;
      if (v === undefined) continue;
      out[k.slice(0, 48)] = cleanAuditDetails(v, depth + 1);
    }
    return out;
  }
  return null;
}

const intOrNull = (v) => (Number.isInteger(v) && v > 0 ? v : null);

/**
 * v0.26.1: escribe una entrada en `audit_log`.
 * - `actor`: `{ kind: 'admin'|'teacher'|'system', id?: number }`
 * - `action`: código como `'ficha.aprobar'` o `'config.mantenimiento'`
 * - `target`: `{ kind?: string, id?: number } | null`
 * - `details`: objeto con ids, nombres y lo que cambió
 * - `tq`: función `q(sql, params)` cuando la acción principal corre dentro de `transaction(tq)`
 */
export async function audit(actor, action, target = null, details = {}, tq = null) {
  try {
    if (!tq && !hasDb()) return false;
    const actorKind = ACTOR_KINDS.includes(actor?.kind) ? actor.kind : 'system';
    const actorId = intOrNull(actor?.id);
    const act = typeof action === 'string' && action.trim() ? action.trim().slice(0, 64) : 'unknown';
    const targetKind = typeof target?.kind === 'string' && target.kind.trim() ? target.kind.trim().slice(0, 32) : null;
    const targetId = intOrNull(target?.id);
    const safe = cleanAuditDetails(details);
    const sql =
      'INSERT INTO audit_log (actor_kind, actor_id, action, target_kind, target_id, details) VALUES ($1, $2, $3, $4, $5, $6::jsonb)';
    const params = [actorKind, actorId, act, targetKind, targetId, JSON.stringify(safe)];

    if (tq) {
      // v0.26.1: SAVEPOINT evita que un fallo de auditoría aborte la transacción principal en Postgres (25P02)
      await tq('SAVEPOINT sp_audit');
      try {
        await tq(sql, params);
        await tq('RELEASE SAVEPOINT sp_audit');
        return true;
      } catch (inner) {
        await tq('ROLLBACK TO SAVEPOINT sp_audit').catch(() => {});
        await tq('RELEASE SAVEPOINT sp_audit').catch(() => {});
        console.error('[audit]', act, inner?.message ?? inner);
        return false;
      }
    }

    await query(sql, params);
    return true;
  } catch (err) {
    console.error('[audit]', action, err?.message ?? err);
    return false;
  }
}
