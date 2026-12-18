import fs from 'node:fs';
import os from 'node:os';
import { AUDIT_ACTIONS, AUDIT_GROUPS, audit } from './audit.mjs';
import {
  burnVerifyTime,
  clearAttempts,
  clearSession,
  clientIp,
  hashSecret,
  randomClassCode,
  sessionId,
  sessionPayload,
  setSession,
  tempPassword,
  tooManyAttempts,
  verifySecret
} from './auth.mjs';
import { streamDatabaseBackup } from './backup.mjs';
import { hasDb, query, transaction } from './db.mjs';
import { getSettings, isDebugAllowedSync, isInSchoolHours, limaTimeParts, saveSettings } from './settings.mjs';
import { cleanEvents } from './telemetry.mjs';
import {
  ENTITY_COLUMNS,
  GRADES,
  LIMITS as CONTENT_LIMITS,
  cleanBlock,
  cleanEntity,
  currentGlyph,
  entityFromRow,
  entityKey,
  entityParams,
  gradeOf
} from './content.mjs';

/** v0.26.1: versión de package.json para el monitor del servidor y la cabecera del backup. */
const PKG_VERSION = (() => {
  try {
    return JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version || '0.0.0';
  } catch {
    return '0.0.0';
  }
})();

/**
 * API del juego (v0.5.0): /api/student/* para alumnos, /api/teacher/* para el panel del profesor.
 * Todas las respuestas son JSON. Los errores llevan { error: 'mensaje en español' }.
 */

const MAX_TOPIC = 78;
const KINDS = ['MC', 'VF', 'ORDER'];

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const fail = (status, message) => {
  throw new HttpError(status, message);
};

function send(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let tooBig = false;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      // v0.7.2: se sigue leyendo (sin guardar) para poder responder el 413;
      // antes se cortaba la conexión y el cliente nunca veía el error.
      if (size > 64 * 1024) tooBig = true;
      else chunks.push(c);
    });
    req.on('end', () => {
      if (tooBig) return reject(new HttpError(413, 'Petición demasiado grande'));
      if (chunks.length === 0) return resolve({});
      let data;
      try {
        data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        return reject(new HttpError(400, 'JSON inválido'));
      }
      // v0.7.2: `null`, números o listas hacían fallar a las rutas con un 500
      if (data === null || typeof data !== 'object' || Array.isArray(data)) {
        return reject(new HttpError(400, 'Se esperaba un objeto JSON'));
      }
      resolve(data);
    });
    req.on('error', reject);
  });
}

const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const nameKey = (name) =>
  name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
const validTopic = (t) => Number.isInteger(t) && t >= 1 && t <= MAX_TOPIC;

/**
 * v0.26.0: la sesión del profesor se comprueba contra la base: una cuenta suspendida o con la
 * contraseña reiniciada (otra generación de sesión) ya no entra.
 */
async function requireTeacher(req) {
  const s = sessionPayload(req, 't');
  if (!s) fail(401, 'Inicia sesión como profesor.');
  const r = await query('SELECT session_gen, suspended_at FROM teachers WHERE id = $1', [s.id]);
  if (r.rowCount === 0 || r.rows[0].session_gen !== s.gen) fail(401, 'Tu sesión terminó. Vuelve a iniciar sesión.');
  if (r.rows[0].suspended_at) fail(403, 'Tu cuenta está suspendida. Escribe al equipo del juego.');
  return s.id;
}

/** v0.26.0: el admin (el equipo del juego), con su propia sesión. */
async function requireAdmin(req) {
  const s = sessionPayload(req, 'a');
  if (!s) fail(401, 'Inicia sesión como admin.');
  const r = await query('SELECT id, name, email, session_gen FROM admins WHERE id = $1', [s.id]);
  if (r.rowCount === 0 || r.rows[0].session_gen !== s.gen) fail(401, 'Tu sesión terminó. Vuelve a iniciar sesión.');
  return r.rows[0];
}

/** v0.26.0: con admins, publicar manda la ficha a revisión; sin ninguno, la aprueba directo. */
async function publishStatus() {
  const r = await query('SELECT EXISTS (SELECT 1 FROM admins) AS any');
  return r.rows[0].any ? 'revision' : 'aprobada';
}

function requireStudent(req) {
  const id = sessionId(req, 's');
  if (!id) fail(401, 'Inicia sesión como alumno.');
  return id;
}

async function ownClass(teacherId, classId) {
  const r = await query('SELECT * FROM classes WHERE id = $1 AND teacher_id = $2', [classId, teacherId]);
  if (r.rowCount === 0) fail(404, 'Clase no encontrada.');
  return r.rows[0];
}

async function ownStudent(teacherId, studentId) {
  const r = await query(
    'SELECT s.* FROM students s JOIN classes c ON c.id = s.class_id WHERE s.id = $1 AND c.teacher_id = $2',
    [studentId, teacherId]
  );
  if (r.rowCount === 0) fail(404, 'Alumno no encontrado.');
  return r.rows[0];
}

/** Preguntas de la clase en el formato del juego (CustomQuestion). */
async function classPool(classRow) {
  const [custom, disabled] = await Promise.all([
    query('SELECT id, topic, kind, data FROM custom_questions WHERE class_id = $1 ORDER BY id', [classRow.id]),
    query('SELECT question_id FROM disabled_questions WHERE class_id = $1', [classRow.id])
  ]);
  return {
    topics: classRow.topics,
    disabled: disabled.rows.map((r) => r.question_id),
    custom: custom.rows.map((r) => ({ id: `c${r.id}`, topic: r.topic, kind: r.kind, ...r.data }))
  };
}

/**
 * v0.12.6: temas de la Crónica de un alumno (los de su clase) y cuántas veces vio cada uno: el
 * servidor de partidas reparte las hojas con esto. null si el alumno ya no existe.
 */
export async function studentCronica(studentId) {
  const [r, seen] = await Promise.all([
    query('SELECT c.topics FROM students s JOIN classes c ON c.id = s.class_id WHERE s.id = $1', [studentId]),
    query('SELECT topic, count FROM cronica_seen WHERE student_id = $1', [studentId])
  ]);
  if (r.rowCount === 0) return null;
  return { topics: r.rows[0].topics, seen: Object.fromEntries(seen.rows.map((s) => [s.topic, s.count])) };
}

/** Valida una pregunta del profesor. Devuelve { topic, kind, data }. */
function parseQuestion(body) {
  const topic = Number(body.topic);
  const kind = str(body.kind, 8);
  const text = str(body.text, 300);
  if (!validTopic(topic)) fail(400, 'Tema inválido.');
  if (!KINDS.includes(kind)) fail(400, 'Tipo de pregunta inválido.');
  if (text.length < 5) fail(400, 'Escribe el enunciado de la pregunta.');
  if (kind === 'MC') {
    const options = (Array.isArray(body.options) ? body.options : []).map((o) => str(o, 120)).filter(Boolean);
    if (options.length < 2 || options.length > 4) fail(400, 'La opción múltiple necesita entre 2 y 4 opciones.');
    if (new Set(options).size !== options.length) fail(400, 'Las opciones no pueden repetirse.');
    return { topic, kind, data: { text, options } };
  }
  if (kind === 'VF') {
    if (typeof body.answer !== 'boolean') fail(400, 'Indica si es verdadero o falso.');
    return { topic, kind, data: { text, answer: body.answer } };
  }
  const items = (Array.isArray(body.items) ? body.items : []).map((o) => str(o, 120)).filter(Boolean);
  if (items.length < 3 || items.length > 4) fail(400, 'Ordenar necesita 3 o 4 hechos.');
  return { topic, kind, data: { text, items } };
}

// ───────────────────────────── Rutas ─────────────────────────────

const routes = [];
const route = (method, pattern, handler) => {
  const keys = [];
  const re = new RegExp(
    '^' + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '(\\d+)')) + '$'
  );
  routes.push({ method, re, keys, handler });
};

/** v0.14.7: de dónde salen las cifras del servidor de partidas (lo conecta server.mjs). */
let gameStats = null;
export function setGameStats(fn) {
  gameStats = fn;
}

// v0.14.7: además, cuánta gente juega y cuánto cuesta (solo números: sin ids ni códigos de sala)
route('GET', '/api/status', async () => {
  const g = gameStats?.();
  return { db: hasDb(), game: g ? { players: g.players, rooms: g.rooms, matches: g.matches, matchTickMs: g.matchTickMs, snapshotBytes: g.snapshotBytes, limits: g.limits, ping: g.ping } : null };
});

// ── Alumno ──
route('POST', '/api/student/login', async (req, res, body) => {
  const code = str(body.code, 20).toUpperCase();
  const name = str(body.name, 40).replace(/\s+/g, ' ');
  const pin = str(body.pin, 8);
  if (!code || !name) fail(400, 'Escribe el código de clase y tu nombre.');
  if (!/^\d{4}$/.test(pin)) fail(400, 'El PIN debe tener 4 números.');
  // v0.7.2: además del límite por IP, uno por cuenta que no depende de la IP
  // (el PIN de 4 números se podía adivinar cambiando de IP o falseando X-Forwarded-For).
  const ipKey = `s:${clientIp(req)}:${code}:${nameKey(name)}`;
  const acctKey = `s:acct:${code}:${nameKey(name)}`;
  const limited = tooManyAttempts(ipKey) | tooManyAttempts(acctKey, 30, 15 * 60 * 1000);
  if (limited) fail(429, 'Demasiados intentos. Espera unos minutos.');

  const cls = await query('SELECT * FROM classes WHERE code = $1', [code]);
  if (cls.rowCount === 0) fail(404, 'Ese código de clase no existe. Pídeselo a tu profesor.');
  const klass = cls.rows[0];
  const key = nameKey(name);
  const findStudent = () => query('SELECT * FROM students WHERE class_id = $1 AND name_key = $2', [klass.id, key]);
  let found = await findStudent();

  let student;
  let created = false;
  if (found.rowCount === 0) {
    // v0.7.2: ON CONFLICT: dos primeros inicios de sesión a la vez ya no dan error 500
    const ins = await query(
      `INSERT INTO students (class_id, name, name_key, pin_hash, last_seen) VALUES ($1, $2, $3, $4, now())
       ON CONFLICT (class_id, name_key) DO NOTHING RETURNING *`,
      [klass.id, name, key, await hashSecret(pin)]
    );
    if (ins.rowCount > 0) {
      student = ins.rows[0];
      created = true;
    } else {
      found = await findStudent();
    }
  }
  if (!created) {
    student = found.rows[0];
    if (!student.pin_hash) {
      await query('UPDATE students SET pin_hash = $1, last_seen = now() WHERE id = $2', [await hashSecret(pin), student.id]);
    } else if (!(await verifySecret(pin, student.pin_hash))) {
      fail(401, 'PIN incorrecto. Si lo olvidaste, pídele a tu profesor que lo reinicie.');
    } else {
      await query('UPDATE students SET last_seen = now() WHERE id = $1', [student.id]);
    }
  }
  clearAttempts(ipKey);
  clearAttempts(acctKey);
  setSession(req, res, 's', student.id);
  return { created, name: student.name, className: klass.name };
});

route('POST', '/api/student/logout', async (req, res) => {
  clearSession(req, res, 's');
  return { ok: true };
});

route('GET', '/api/student/me', async (req) => {
  const id = requireStudent(req);
  const r = await query(
    'SELECT s.id, s.name, c.id AS class_id, c.name AS class_name, c.code, c.topics FROM students s JOIN classes c ON c.id = s.class_id WHERE s.id = $1',
    [id]
  );
  if (r.rowCount === 0) fail(401, 'Tu cuenta ya no existe.');
  const row = r.rows[0];
  await query('UPDATE students SET last_seen = now() WHERE id = $1', [id]);
  const seen = await query('SELECT topic, count FROM cronica_seen WHERE student_id = $1', [id]);
  return {
    student: { id: row.id, name: row.name },
    class: { name: row.class_name, code: row.code },
    pool: await classPool({ id: row.class_id, topics: row.topics }),
    seen: Object.fromEntries(seen.rows.map((s) => [s.topic, s.count]))
  };
});

route('POST', '/api/run/start', async (req) => {
  const id = requireStudent(req);
  const r = await query('INSERT INTO runs (student_id) VALUES ($1) RETURNING id', [id]);
  return { runId: r.rows[0].id };
});

route('POST', '/api/run/progress', async (req, res, body) => {
  const id = requireStudent(req);
  const floor = Math.max(1, Math.min(10, Number(body.floor) || 1));
  await query(
    'UPDATE runs SET max_floor = GREATEST(max_floor, $1), victory = victory OR $2, last_at = now() WHERE id = $3 AND student_id = $4',
    [floor, body.victory === true, Number(body.runId) || 0, id]
  );
  return { ok: true };
});

route('POST', '/api/answers', async (req, res, body) => {
  const id = requireStudent(req);
  const list = (Array.isArray(body.answers) ? body.answers : []).slice(0, 20);
  const runId = Number(body.runId) || null;
  for (const a of list) {
    const qid = str(a.questionId, 20);
    const topic = Number(a.topic);
    if (!/^[tyoc]\d+(-\d+)?$/.test(qid) || !validTopic(topic)) continue;
    await query(
      'INSERT INTO answers (student_id, run_id, question_id, topic, correct) SELECT $1, r.id, $3, $4, $5 FROM (SELECT $2::int AS id) x LEFT JOIN runs r ON r.id = x.id AND r.student_id = $1',
      [id, runId, qid, topic, a.correct === true]
    );
  }
  await query('UPDATE students SET last_seen = now() WHERE id = $1', [id]);
  return { ok: true };
});

// v0.25.0: telemetría del aula (ver server/telemetry.mjs). Hasta 30 eventos por petición, en una sola consulta
route('POST', '/api/events', async (req, res, body) => {
  const id = requireStudent(req);
  const list = cleanEvents(body.events);
  if (list.length > 0) {
    await query(
      'INSERT INTO game_events (student_id, run_id, type, data) SELECT $1, r.id, t.type, t.data FROM unnest($3::text[], $4::jsonb[]) AS t(type, data) LEFT JOIN runs r ON r.id = $2 AND r.student_id = $1',
      [id, Number(body.runId) || 0, list.map((e) => e.type), list.map((e) => JSON.stringify(e.data))]
    );
  }
  await query('UPDATE students SET last_seen = now() WHERE id = $1', [id]);
  return { ok: true, saved: list.length };
});

route('POST', '/api/cronica', async (req, res, body) => {
  const id = requireStudent(req);
  const topics = (Array.isArray(body.topics) ? body.topics : []).map(Number).filter(validTopic).slice(0, 10);
  for (const t of topics) {
    await query(
      'INSERT INTO cronica_seen (student_id, topic) VALUES ($1, $2) ON CONFLICT (student_id, topic) DO UPDATE SET count = cronica_seen.count + 1',
      [id, t]
    );
  }
  return { ok: true };
});

// ── Profesor: cuenta ──
route('POST', '/api/teacher/register', async (req, res, body) => {
  const name = str(body.name, 60);
  const email = str(body.email, 120).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  if (name.length < 2) fail(400, 'Escribe tu nombre.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'El correo no es válido.');
  if (password.length < 8) fail(400, 'La contraseña debe tener al menos 8 caracteres.');
  if (tooManyAttempts(`reg:${clientIp(req)}`, 5, 60 * 60 * 1000)) fail(429, 'Demasiados registros. Espera un rato.');
  const exists = await query('SELECT 1 FROM teachers WHERE email = $1', [email]);
  if (exists.rowCount > 0) fail(409, 'Ya hay una cuenta con ese correo.');
  const r = await query('INSERT INTO teachers (name, email, pass_hash) VALUES ($1, $2, $3) RETURNING id, name, email', [
    name,
    email,
    await hashSecret(password)
  ]);
  setSession(req, res, 't', r.rows[0].id);
  return { teacher: r.rows[0] };
});

route('POST', '/api/teacher/login', async (req, res, body) => {
  const email = str(body.email, 120).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  const ipKey = `t:${clientIp(req)}:${email}`;
  const acctKey = `t:acct:${email}`;
  const limited = tooManyAttempts(ipKey) | tooManyAttempts(acctKey, 30, 15 * 60 * 1000);
  if (limited) fail(429, 'Demasiados intentos. Espera unos minutos.');
  const r = await query('SELECT * FROM teachers WHERE email = $1', [email]);
  // v0.7.2: si el correo no existe se gasta el mismo tiempo, para no revelar qué correos tienen cuenta
  const ok = r.rowCount > 0 ? await verifySecret(password, r.rows[0].pass_hash) : await burnVerifyTime(password);
  if (!ok) fail(401, 'Correo o contraseña incorrectos.');
  clearAttempts(ipKey);
  clearAttempts(acctKey);
  const t = r.rows[0];
  if (t.suspended_at) fail(403, 'Tu cuenta está suspendida. Escribe al equipo del juego.');
  await query('UPDATE teachers SET last_login_at = now() WHERE id = $1', [t.id]);
  setSession(req, res, 't', t.id, t.session_gen);
  return { teacher: { id: t.id, name: t.name, email: t.email, mustChangePass: t.must_change_pass } };
});

route('POST', '/api/teacher/logout', async (req, res) => {
  clearSession(req, res, 't');
  return { ok: true };
});

route('GET', '/api/teacher/me', async (req) => {
  const id = await requireTeacher(req);
  const r = await query('SELECT id, name, email, must_change_pass FROM teachers WHERE id = $1', [id]);
  if (r.rowCount === 0) fail(401, 'Tu cuenta ya no existe.');
  const t = r.rows[0];
  return { teacher: { id: t.id, name: t.name, email: t.email, mustChangePass: t.must_change_pass } };
});

/** v0.26.0: cambiar la contraseña (obligatorio tras una invitación o un reinicio del admin). */
route('POST', '/api/teacher/password', async (req, res, body) => {
  const id = await requireTeacher(req);
  const current = typeof body.current === 'string' ? body.current : '';
  const next = typeof body.password === 'string' ? body.password : '';
  if (next.length < 8) fail(400, 'La contraseña nueva debe tener al menos 8 caracteres.');
  if (next === current) fail(400, 'La contraseña nueva tiene que ser distinta.');
  if (tooManyAttempts(`tp:${id}`, 10, 15 * 60 * 1000)) fail(429, 'Demasiados intentos. Espera unos minutos.');
  const r = await query('SELECT pass_hash, session_gen FROM teachers WHERE id = $1', [id]);
  if (!(await verifySecret(current, r.rows[0].pass_hash))) fail(400, 'La contraseña actual no es correcta.');
  // Las demás sesiones abiertas se cierran; esta sigue con la generación nueva
  const u = await query(
    'UPDATE teachers SET pass_hash = $1, must_change_pass = false, session_gen = session_gen + 1 WHERE id = $2 RETURNING session_gen',
    [await hashSecret(next), id]
  );
  setSession(req, res, 't', id, u.rows[0].session_gen);
  return { ok: true };
});

// ── Profesor: clases ──
route('GET', '/api/teacher/classes', async (req) => {
  const id = await requireTeacher(req);
  const r = await query(
    `SELECT c.id, c.name, c.code, c.topics, c.grade, c.created_at,
            (SELECT count(*)::int FROM students s WHERE s.class_id = c.id) AS students
       FROM classes c WHERE c.teacher_id = $1 ORDER BY c.created_at`,
    [id]
  );
  return { classes: r.rows };
});

route('POST', '/api/teacher/classes', async (req, res, body) => {
  const id = await requireTeacher(req);
  const name = str(body.name, 60);
  if (name.length < 1) fail(400, 'Escribe el nombre de la clase.');
  for (let i = 0; i < 8; i++) {
    try {
      const r = await query('INSERT INTO classes (teacher_id, name, code, grade) VALUES ($1, $2, $3, $4) RETURNING *', [
        id,
        name,
        randomClassCode(),
        gradeOf(body.grade)
      ]);
      return { class: { ...r.rows[0], students: 0 } };
    } catch (err) {
      if (err.code !== '23505') throw err; // código repetido: probar otro
    }
  }
  fail(500, 'No se pudo generar un código. Inténtalo de nuevo.');
});

route('PATCH', '/api/teacher/classes/:id', async (req, res, body, p) => {
  const tid = await requireTeacher(req);
  const cls = await ownClass(tid, p.id);
  const name = body.name !== undefined ? str(body.name, 60) || cls.name : cls.name;
  const topics = Array.isArray(body.topics)
    ? [...new Set(body.topics.map(Number).filter(validTopic))].sort((a, b) => a - b)
    : cls.topics;
  // v0.26.0: el grado de la clase (el admin puede apagar bloques para un grado)
  const grade = body.grade !== undefined ? gradeOf(body.grade) : cls.grade;
  const r = await query('UPDATE classes SET name = $1, topics = $2, grade = $3 WHERE id = $4 RETURNING *', [name, topics, grade, cls.id]);
  return { class: r.rows[0] };
});

route('DELETE', '/api/teacher/classes/:id', async (req, res, body, p) => {
  const tid = await requireTeacher(req);
  const cls = await ownClass(tid, p.id);
  await query('DELETE FROM classes WHERE id = $1', [cls.id]);
  return { ok: true };
});

route('GET', '/api/teacher/classes/:id/report', async (req, res, body, p) => {
  const tid = await requireTeacher(req);
  const cls = await ownClass(tid, p.id);
  // v0.7.3: antes los agregados de alumnos recorrían TODAS las respuestas y partidas
  // de la base (de todas las clases) y se lanzaban 6 consultas a la vez, ocupando
  // casi todo el pool. Ahora se filtra por la clase dentro de cada agregado y las
  // estadísticas por tema / pregunta / alumno salen de una sola consulta (GROUPING SETS).
  const [students, agg] = await Promise.all([
    query(
      `WITH cs AS (SELECT id FROM students WHERE class_id = $1)
       SELECT s.id, s.name, s.last_seen, s.created_at, (s.pin_hash IS NULL) AS pin_reset,
              COALESCE(a.answered, 0)::int AS answered, COALESCE(a.correct, 0)::int AS correct,
              COALESCE(r.runs, 0)::int AS runs, COALESCE(r.max_floor, 0)::int AS max_floor,
              COALESCE(r.victories, 0)::int AS victories
         FROM students s
         LEFT JOIN (SELECT student_id, count(*) AS answered, count(*) FILTER (WHERE correct) AS correct
                      FROM answers WHERE student_id IN (SELECT id FROM cs)
                     GROUP BY student_id) a ON a.student_id = s.id
         LEFT JOIN (SELECT student_id, count(*) AS runs, max(max_floor) AS max_floor,
                           count(*) FILTER (WHERE victory) AS victories
                      FROM runs WHERE student_id IN (SELECT id FROM cs)
                     GROUP BY student_id) r ON r.student_id = s.id
        WHERE s.class_id = $1 ORDER BY lower(s.name)`,
      [cls.id]
    ),
    query(
      `SELECT GROUPING(a.student_id, a.question_id)::int AS g, a.student_id, a.question_id, a.topic,
              count(*)::int AS answered, count(*) FILTER (WHERE a.correct)::int AS correct
         FROM answers a
        WHERE a.student_id IN (SELECT id FROM students WHERE class_id = $1)
        GROUP BY GROUPING SETS ((a.student_id, a.topic), (a.topic), (a.question_id, a.topic))`,
      [cls.id]
    )
  ]);
  // g = 1: por alumno y tema · g = 3: por tema · g = 2: por pregunta
  const topics = [];
  const missed = [];
  const byStudentTopic = [];
  for (const r of agg.rows) {
    if (r.g === 1) {
      byStudentTopic.push({ student_id: r.student_id, topic: r.topic, answered: r.answered, correct: r.correct });
    } else if (r.g === 3) {
      topics.push({ topic: r.topic, answered: r.answered, correct: r.correct });
    } else if (r.g === 2 && r.answered > r.correct) {
      missed.push({ question_id: r.question_id, topic: r.topic, answered: r.answered, wrong: r.answered - r.correct });
    }
  }
  topics.sort((x, y) => x.topic - y.topic);
  missed.sort((x, y) => y.wrong - x.wrong || y.answered - x.answered);
  return {
    class: cls,
    students: students.rows,
    topics,
    missed: missed.slice(0, 15),
    byStudentTopic,
    pool: await classPool(cls)
  };
});

/**
 * v0.25.1: la telemetría de la clase para el panel (resumen, alertas, matriz y ficha del alumno).
 * Se mandan los eventos de los últimos 120 días (con tope) y el panel los resume en el navegador,
 * donde están los datos del Códice (fichas y hojas).
 */
const KPI_DAYS = 120;
const KPI_MAX_EVENTS = 50000;
route('GET', '/api/teacher/classes/:id/kpis', async (req, res, body, p) => {
  const tid = await requireTeacher(req);
  const cls = await ownClass(tid, p.id);
  const [students, events] = await Promise.all([
    query(
      `SELECT s.id, s.name, s.last_seen, s.created_at, (s.pin_hash IS NULL) AS pin_reset,
              COALESCE(r.runs, 0)::int AS runs, COALESCE(r.max_floor, 0)::int AS max_floor,
              COALESCE(r.victories, 0)::int AS victories
         FROM students s
         LEFT JOIN (SELECT student_id, count(*) AS runs, max(max_floor) AS max_floor,
                           count(*) FILTER (WHERE victory) AS victories
                      FROM runs WHERE student_id IN (SELECT id FROM students WHERE class_id = $1)
                     GROUP BY student_id) r ON r.student_id = s.id
        WHERE s.class_id = $1 ORDER BY lower(s.name)`,
      [cls.id]
    ),
    query(
      `SELECT e.student_id AS s, e.run_id AS r, e.type AS t, e.data AS d, e.created_at AS at
         FROM game_events e
        WHERE e.student_id IN (SELECT id FROM students WHERE class_id = $1)
          AND e.created_at > now() - make_interval(days => $2)
        ORDER BY e.created_at DESC, e.id DESC
        LIMIT $3`,
      [cls.id, KPI_DAYS, KPI_MAX_EVENTS]
    )
  ]);
  return {
    class: { id: cls.id, name: cls.name, code: cls.code },
    students: students.rows,
    // del más antiguo al más nuevo (la consulta toma los más recientes si hay tope)
    events: events.rows.reverse(),
    days: KPI_DAYS,
    truncated: events.rowCount >= KPI_MAX_EVENTS
  };
});

route('GET', '/api/teacher/students/:id', async (req, res, body, p) => {
  const tid = await requireTeacher(req);
  const st = await ownStudent(tid, p.id);
  const [topics, recent] = await Promise.all([
    query(
      `SELECT topic, count(*)::int AS answered, count(*) FILTER (WHERE correct)::int AS correct
         FROM answers WHERE student_id = $1 GROUP BY topic ORDER BY topic`,
      [st.id]
    ),
    query(
      'SELECT question_id, topic, correct, created_at FROM answers WHERE student_id = $1 ORDER BY created_at DESC LIMIT 30',
      [st.id]
    )
  ]);
  return { student: { id: st.id, name: st.name }, topics: topics.rows, recent: recent.rows };
});

route('POST', '/api/teacher/students/:id/reset-pin', async (req, res, body, p) => {
  const tid = await requireTeacher(req);
  const st = await ownStudent(tid, p.id);
  await query('UPDATE students SET pin_hash = NULL WHERE id = $1', [st.id]);
  return { ok: true };
});

route('DELETE', '/api/teacher/students/:id', async (req, res, body, p) => {
  const tid = await requireTeacher(req);
  const st = await ownStudent(tid, p.id);
  await query('DELETE FROM students WHERE id = $1', [st.id]);
  return { ok: true };
});

// ── Profesor: contenido del Códice (v0.25.2) ──
async function ownBlock(teacherId, blockId) {
  const r = await query('SELECT * FROM codex_blocks WHERE id = $1 AND teacher_id = $2', [blockId, teacherId]);
  if (r.rowCount === 0) fail(404, 'Bloque no encontrado.');
  return r.rows[0];
}

async function ownEntity(teacherId, entityId) {
  const r = await query(
    'SELECT e.* FROM codex_entities e JOIN codex_blocks b ON b.id = e.block_id WHERE e.id = $1 AND b.teacher_id = $2',
    [entityId, teacherId]
  );
  if (r.rowCount === 0) fail(404, 'Ficha no encontrada.');
  return r.rows[0];
}

const blockFromRow = (b, entities) => ({
  id: b.id,
  name: b.name,
  description: b.description,
  formats: b.formats,
  gradesOff: b.grades_off ?? [],
  updatedAt: b.updated_at,
  entities
});

/** Todos los bloques del profesor con sus fichas; con ?classId, también los que están activos en esa clase. */
route('GET', '/api/teacher/content', async (req) => {
  const tid = await requireTeacher(req);
  const classId = Number(new URL(req.url ?? '/', 'http://localhost').searchParams.get('classId'));
  const [blocks, entities, active] = await Promise.all([
    query(
      `SELECT b.*, COALESCE((SELECT array_agg(o.grade ORDER BY o.grade) FROM block_grade_off o WHERE o.block_id = b.id), '{}') AS grades_off
         FROM codex_blocks b WHERE b.teacher_id = $1 ORDER BY lower(b.name), b.id`,
      [tid]
    ),
    query(
      'SELECT e.* FROM codex_entities e JOIN codex_blocks b ON b.id = e.block_id WHERE b.teacher_id = $1 ORDER BY e.position, e.id',
      [tid]
    ),
    Number.isInteger(classId) && classId > 0
      ? query(
          'SELECT cb.block_id FROM class_blocks cb JOIN classes c ON c.id = cb.class_id WHERE cb.class_id = $1 AND c.teacher_id = $2 AND cb.active ORDER BY cb.position',
          [classId, tid]
        )
      : Promise.resolve({ rows: [] })
  ]);
  const byBlock = new Map();
  for (const r of entities.rows) {
    const list = byBlock.get(r.block_id) ?? [];
    list.push(entityFromRow(r));
    byBlock.set(r.block_id, list);
  }
  return {
    blocks: blocks.rows.map((b) => blockFromRow(b, byBlock.get(b.id) ?? [])),
    activeBlockIds: active.rows.map((r) => r.block_id)
  };
});

route('POST', '/api/teacher/blocks', async (req, res, body) => {
  const tid = await requireTeacher(req);
  const { block, error } = cleanBlock(body);
  if (error) fail(400, error);
  const n = await query('SELECT count(*)::int AS n FROM codex_blocks WHERE teacher_id = $1', [tid]);
  if (n.rows[0].n >= CONTENT_LIMITS.blocksPerTeacher) fail(400, `Puedes tener hasta ${CONTENT_LIMITS.blocksPerTeacher} bloques.`);
  const r = await query('INSERT INTO codex_blocks (teacher_id, name, description, formats) VALUES ($1, $2, $3, $4) RETURNING *', [
    tid,
    block.name,
    block.description,
    block.formats
  ]);
  await audit({ kind: 'teacher', id: tid }, 'bloque.crear', { kind: 'block', id: r.rows[0].id }, { name: block.name, formats: block.formats });
  return { block: blockFromRow(r.rows[0], []) };
});

route('PATCH', '/api/teacher/blocks/:id', async (req, res, body, p) => {
  const tid = await requireTeacher(req);
  const b = await ownBlock(tid, p.id);
  const { block, error } = cleanBlock({ name: b.name, description: b.description, formats: b.formats, ...body });
  if (error) fail(400, error);
  await query('UPDATE codex_blocks SET name = $1, description = $2, formats = $3, updated_at = now() WHERE id = $4', [
    block.name,
    block.description,
    block.formats,
    b.id
  ]);
  return { ok: true };
});

route('DELETE', '/api/teacher/blocks/:id', async (req, res, body, p) => {
  const tid = await requireTeacher(req);
  const b = await ownBlock(tid, p.id);
  await query('DELETE FROM codex_blocks WHERE id = $1', [b.id]);
  await audit({ kind: 'teacher', id: tid }, 'bloque.borrar', { kind: 'block', id: b.id }, { name: b.name });
  return { ok: true };
});

/**
 * v0.28.0: el glifo es de la entidad. Al guardar una ficha, las del mismo nombre en los otros bloques
 * del profesor toman su glifo y su color (no vuelven a revisión: su contenido no cambia).
 */
async function shareGlyph(teacherId, row) {
  const key = entityKey(row.name);
  if (!key) return;
  const r = await query(
    `SELECT e.id, e.name FROM codex_entities e JOIN codex_blocks b ON b.id = e.block_id
      WHERE b.teacher_id = $1 AND e.id <> $2 AND (e.symbol <> $3 OR e.color <> $4)`,
    [teacherId, row.id, row.symbol, row.color]
  );
  const ids = r.rows.filter((e) => entityKey(e.name) === key).map((e) => e.id);
  if (ids.length > 0) await query('UPDATE codex_entities SET symbol = $1, color = $2 WHERE id = ANY($3::int[])', [row.symbol, row.color, ids]);
}

route('POST', '/api/teacher/blocks/:id/entities', async (req, res, body, p) => {
  const tid = await requireTeacher(req);
  const b = await ownBlock(tid, p.id);
  const { entity, error } = cleanEntity(body);
  if (error) fail(400, error);
  if (entity.status !== 'borrador') entity.status = await publishStatus();
  const n = await query('SELECT count(*)::int AS n, COALESCE(max(position), -1)::int AS last FROM codex_entities WHERE block_id = $1', [b.id]);
  if (n.rows[0].n >= CONTENT_LIMITS.entitiesPerBlock) fail(400, `Un bloque puede tener hasta ${CONTENT_LIMITS.entitiesPerBlock} fichas.`);
  const cols = ['block_id', 'position', ...ENTITY_COLUMNS];
  const params = [b.id, n.rows[0].last + 1, ...entityParams(entity)];
  const r = await query(
    `INSERT INTO codex_entities (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`,
    params
  );
  await query('UPDATE codex_blocks SET updated_at = now() WHERE id = $1', [b.id]);
  const created = r.rows[0];
  await shareGlyph(tid, created);
  await audit(
    { kind: 'teacher', id: tid },
    'ficha.crear',
    { kind: 'entity', id: created.id },
    { name: entity.name, symbol: entity.symbol, blockId: b.id, blockName: b.name, status: entity.status }
  );
  if (entity.status !== 'borrador') {
    await audit(
      { kind: 'teacher', id: tid },
      'ficha.publicar',
      { kind: 'entity', id: created.id },
      { name: entity.name, symbol: entity.symbol, blockId: b.id, blockName: b.name, status: entity.status }
    );
  }
  return { entity: entityFromRow(created) };
});

route('PUT', '/api/teacher/entities/:id', async (req, res, body, p) => {
  const tid = await requireTeacher(req);
  const old = await ownEntity(tid, p.id);
  const { entity, error } = cleanEntity(body);
  if (error) fail(400, error);
  let publishedNow = false;
  if (entity.status !== 'borrador') {
    // v0.26.0: publicar sin cambiar nada deja la ficha aprobada como estaba; con cambios, vuelve a revisión
    const before = entityParams(cleanEntity({ ...entityFromRow(old), publish: true }).entity);
    const same = JSON.stringify(before.slice(0, -1)) === JSON.stringify(entityParams(entity).slice(0, -1));
    const stayedApproved = same && old.status === 'aprobada';
    entity.status = stayedApproved ? 'aprobada' : await publishStatus();
    publishedNow = !stayedApproved;
  }
  const sets = ENTITY_COLUMNS.map((c, i) => `${c} = $${i + 1}`).join(', ');
  const r = await query(`UPDATE codex_entities SET ${sets}, review_note = '', updated_at = now() WHERE id = $${ENTITY_COLUMNS.length + 1} RETURNING *`, [
    ...entityParams(entity),
    old.id
  ]);
  await query('UPDATE codex_blocks SET updated_at = now() WHERE id = $1', [old.block_id]);
  await shareGlyph(tid, r.rows[0]);
  if (publishedNow) {
    await audit(
      { kind: 'teacher', id: tid },
      'ficha.publicar',
      { kind: 'entity', id: old.id },
      { name: entity.name, symbol: entity.symbol, blockId: old.block_id, prevStatus: old.status, status: entity.status }
    );
  }
  return { entity: entityFromRow(r.rows[0]) };
});

route('DELETE', '/api/teacher/entities/:id', async (req, res, body, p) => {
  const tid = await requireTeacher(req);
  const e = await ownEntity(tid, p.id);
  await query('DELETE FROM codex_entities WHERE id = $1', [e.id]);
  await audit(
    { kind: 'teacher', id: tid },
    'ficha.borrar',
    { kind: 'entity', id: e.id },
    { name: e.name, symbol: e.symbol, blockId: e.block_id, status: e.status }
  );
  return { ok: true };
});

/** Mueve una ficha un lugar arriba o abajo dentro de su bloque. */
route('POST', '/api/teacher/entities/:id/move', async (req, res, body, p) => {
  const tid = await requireTeacher(req);
  const e = await ownEntity(tid, p.id);
  const dir = body.dir === 'up' ? -1 : 1;
  await transaction(async (tq) => {
    const list = await tq('SELECT id FROM codex_entities WHERE block_id = $1 ORDER BY position, id FOR UPDATE', [e.block_id]);
    const ids = list.rows.map((r) => r.id);
    const i = ids.indexOf(e.id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    await tq('UPDATE codex_entities SET position = t.pos FROM unnest($1::int[]) WITH ORDINALITY AS t(id, pos) WHERE codex_entities.id = t.id', [ids]);
  });
  return { ok: true };
});

/** Los bloques activos de una clase, en orden (el juego los usa desde la 0.25.3). */
route('PUT', '/api/teacher/classes/:id/blocks', async (req, res, body, p) => {
  const tid = await requireTeacher(req);
  const cls = await ownClass(tid, p.id);
  const wanted = Array.isArray(body.blockIds) ? [...new Set(body.blockIds.filter((x) => Number.isInteger(x) && x > 0))] : [];
  const mine = wanted.length
    ? (await query('SELECT id FROM codex_blocks WHERE teacher_id = $1 AND id = ANY($2::int[])', [tid, wanted])).rows.map((r) => r.id)
    : [];
  const ids = wanted.filter((id) => mine.includes(id));
  // v0.25.3: los que se desactivan quedan como historial de la clase (el juego los usa de repaso)
  await transaction(async (tq) => {
    await tq('UPDATE class_blocks SET active = false WHERE class_id = $1 AND active AND NOT (block_id = ANY($2::int[]))', [cls.id, ids]);
    if (ids.length) {
      await tq(
        `INSERT INTO class_blocks (class_id, block_id, position, active, activated_at)
         SELECT $1, t.id, t.pos, true, now() FROM unnest($2::int[]) WITH ORDINALITY AS t(id, pos)
         ON CONFLICT (class_id, block_id) DO UPDATE
           SET position = EXCLUDED.position,
               activated_at = CASE WHEN class_blocks.active THEN class_blocks.activated_at ELSE now() END,
               active = true`,
        [cls.id, ids]
      );
    }
  });
  return { activeBlockIds: ids };
});

/**
 * v0.25.3: el contenido con que se arma la partida de un alumno: las fichas publicadas de los bloques
 * activos de su clase, las de los bloques que estuvieron activos antes (repaso) y los formatos
 * permitidos. Sin fichas activas, null: el juego usa las culturas de prueba.
 */
export async function studentContent(studentId) {
  const r = await query(
    `SELECT e.*, cb.active, b.formats
       FROM students s
       JOIN classes c ON c.id = s.class_id
       JOIN class_blocks cb ON cb.class_id = s.class_id
       JOIN codex_blocks b ON b.id = cb.block_id
       JOIN codex_entities e ON e.block_id = b.id AND e.status = 'aprobada'
      WHERE s.id = $1
        AND NOT EXISTS (SELECT 1 FROM block_grade_off o WHERE o.block_id = b.id AND o.grade = c.grade)
      ORDER BY cb.active DESC, cb.position, e.position, e.id`,
    [studentId]
  );
  const entities = [];
  const review = [];
  const formats = new Set();
  for (const row of r.rows) {
    if (row.active) {
      entities.push(entityFromRow(row));
      for (const f of row.formats) formats.add(f);
    } else review.push(entityFromRow(row));
  }
  if (entities.length === 0) return null;
  // Un bloque activo sin formatos marcados permite todos
  const anyAll = r.rows.some((row) => row.active && row.formats.length === 0);
  return { entities, review, formats: anyAll ? [] : [...formats] };
}

// ── Admin (v0.26.0): el equipo del juego, desde fuera del colegio ──
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const idOf = (v) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) fail(404, 'No encontrado.');
  return n;
};

route('POST', '/api/admin/login', async (req, res, body) => {
  const email = str(body.email, 120).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  const ipKey = `a:${clientIp(req)}`;
  const acctKey = `a:acct:${email}`;
  if (tooManyAttempts(ipKey, 8) | tooManyAttempts(acctKey, 15, 15 * 60 * 1000)) fail(429, 'Demasiados intentos. Espera unos minutos.');
  const r = await query('SELECT * FROM admins WHERE email = $1', [email]);
  const ok = r.rowCount > 0 ? await verifySecret(password, r.rows[0].pass_hash) : await burnVerifyTime(password);
  if (!ok) fail(401, 'Correo o contraseña incorrectos.');
  clearAttempts(ipKey);
  clearAttempts(acctKey);
  setSession(req, res, 'a', r.rows[0].id, r.rows[0].session_gen);
  return { admin: { id: r.rows[0].id, name: r.rows[0].name, email: r.rows[0].email } };
});

route('POST', '/api/admin/logout', async (req, res) => {
  clearSession(req, res, 'a');
  return { ok: true };
});

route('GET', '/api/admin/me', async (req) => {
  const a = await requireAdmin(req);
  return { admin: { id: a.id, name: a.name, email: a.email } };
});

/** Profesores con sus clases y alumnos. */
route('GET', '/api/admin/teachers', async (req) => {
  await requireAdmin(req);
  const r = await query(
    `SELECT t.id, t.name, t.email, t.created_at, t.last_login_at, t.suspended_at, t.must_change_pass,
            (SELECT count(*)::int FROM classes c WHERE c.teacher_id = t.id) AS classes,
            (SELECT count(*)::int FROM students s JOIN classes c ON c.id = s.class_id WHERE c.teacher_id = t.id) AS students
       FROM teachers t ORDER BY lower(t.name), t.id`
  );
  return { teachers: r.rows };
});

/** Invitar: crea la cuenta con una contraseña temporal que el profesor cambia al entrar. */
route('POST', '/api/admin/teachers', async (req, res, body) => {
  const a = await requireAdmin(req);
  const name = str(body.name, 60);
  const email = str(body.email, 120).toLowerCase();
  if (name.length < 2) fail(400, 'Escribe el nombre del profesor.');
  if (!EMAIL_RE.test(email)) fail(400, 'El correo no es válido.');
  const exists = await query('SELECT 1 FROM teachers WHERE email = $1', [email]);
  if (exists.rowCount > 0) fail(409, 'Ya hay una cuenta con ese correo.');
  const password = tempPassword();
  const r = await query(
    'INSERT INTO teachers (name, email, pass_hash, must_change_pass) VALUES ($1, $2, $3, true) RETURNING id, name, email',
    [name, email, await hashSecret(password)]
  );
  await audit({ kind: 'admin', id: a.id }, 'profesor.invitar', { kind: 'teacher', id: r.rows[0].id }, { name: r.rows[0].name, email: r.rows[0].email });
  return { teacher: r.rows[0], password };
});

/** Suspender o reactivar. Suspender cierra sus sesiones abiertas; sus alumnos siguen jugando. */
route('POST', '/api/admin/teachers/:id/suspend', async (req, res, body, p) => {
  const a = await requireAdmin(req);
  const on = body.suspended !== false;
  const r = await query(
    `UPDATE teachers SET suspended_at = CASE WHEN $1 THEN COALESCE(suspended_at, now()) ELSE NULL END,
            session_gen = session_gen + CASE WHEN $1 THEN 1 ELSE 0 END
      WHERE id = $2 RETURNING id, name, email, suspended_at`,
    [on, idOf(p.id)]
  );
  if (r.rowCount === 0) fail(404, 'Profesor no encontrado.');
  const row = r.rows[0];
  await audit(
    { kind: 'admin', id: a.id },
    on ? 'profesor.suspender' : 'profesor.reactivar',
    { kind: 'teacher', id: row.id },
    { name: row.name, email: row.email }
  );
  return { teacher: { id: row.id, suspended_at: row.suspended_at } };
});

/** Reiniciar la contraseña: una temporal nueva, se cierran sus sesiones y la cambia al entrar. */
route('POST', '/api/admin/teachers/:id/reset-password', async (req, res, body, p) => {
  const a = await requireAdmin(req);
  const password = tempPassword();
  const r = await query(
    'UPDATE teachers SET pass_hash = $1, must_change_pass = true, session_gen = session_gen + 1 WHERE id = $2 RETURNING id, name, email',
    [await hashSecret(password), idOf(p.id)]
  );
  if (r.rowCount === 0) fail(404, 'Profesor no encontrado.');
  const row = r.rows[0];
  await audit({ kind: 'admin', id: a.id }, 'profesor.reiniciar_clave', { kind: 'teacher', id: row.id }, { name: row.name, email: row.email });
  return { password };
});

route('GET', '/api/admin/classes', async (req) => {
  await requireAdmin(req);
  const r = await query(
    `SELECT c.id, c.name, c.code, c.grade, c.created_at, c.teacher_id, t.name AS teacher_name,
            (SELECT count(*)::int FROM students s WHERE s.class_id = c.id) AS students
       FROM classes c JOIN teachers t ON t.id = c.teacher_id ORDER BY lower(t.name), c.created_at`
  );
  return { classes: r.rows, grades: GRADES };
});

/**
 * Transferir una clase completa: alumnos, partidas, respuestas y eventos siguen con la clase. Los
 * bloques del profesor anterior que solo usa esta clase pasan al nuevo; los que también usa en otras
 * clases se copian (con sus fichas), así el nuevo los puede editar y el anterior conserva los suyos.
 */
route('POST', '/api/admin/classes/:id/transfer', async (req, res, body, p) => {
  const a = await requireAdmin(req);
  const classId = idOf(p.id);
  const to = Number(body.teacherId);
  const out = await transaction(async (tq) => {
    const c = await tq('SELECT * FROM classes WHERE id = $1 FOR UPDATE', [classId]);
    if (c.rowCount === 0) fail(404, 'Clase no encontrada.');
    const from = c.rows[0].teacher_id;
    const t = await tq('SELECT id, name FROM teachers WHERE id = $1', [Number.isInteger(to) ? to : 0]);
    if (t.rowCount === 0) fail(400, 'Elige el profesor que recibe la clase.');
    if (to === from) fail(400, 'La clase ya es de ese profesor.');
    const ft = await tq('SELECT name FROM teachers WHERE id = $1', [from]);
    const blocks = await tq(
      `SELECT b.*, EXISTS (SELECT 1 FROM class_blocks o WHERE o.block_id = b.id AND o.class_id <> $1) AS shared
         FROM class_blocks cb JOIN codex_blocks b ON b.id = cb.block_id WHERE cb.class_id = $1 AND b.teacher_id = $2`,
      [classId, from]
    );
    const n = await tq('SELECT count(*)::int AS n FROM codex_blocks WHERE teacher_id = $1', [to]);
    if (n.rows[0].n + blocks.rowCount > CONTENT_LIMITS.blocksPerTeacher) {
      fail(400, `El profesor que recibe pasaría el tope de ${CONTENT_LIMITS.blocksPerTeacher} bloques.`);
    }
    const cols = ['position', ...ENTITY_COLUMNS, 'review_note'].join(', ');
    let copied = 0;
    for (const b of blocks.rows) {
      if (!b.shared) {
        await tq('UPDATE codex_blocks SET teacher_id = $1, updated_at = now() WHERE id = $2', [to, b.id]);
        continue;
      }
      copied++;
      const nb = await tq('INSERT INTO codex_blocks (teacher_id, name, description, formats) VALUES ($1, $2, $3, $4) RETURNING id', [
        to,
        b.name,
        b.description,
        b.formats
      ]);
      const newId = nb.rows[0].id;
      await tq(`INSERT INTO codex_entities (block_id, ${cols}) SELECT $1, ${cols} FROM codex_entities WHERE block_id = $2`, [newId, b.id]);
      await tq('INSERT INTO block_grade_off (block_id, grade) SELECT $1, grade FROM block_grade_off WHERE block_id = $2', [newId, b.id]);
      await tq('UPDATE class_blocks SET block_id = $1 WHERE class_id = $2 AND block_id = $3', [newId, classId, b.id]);
    }
    await tq('UPDATE classes SET teacher_id = $1 WHERE id = $2', [to, classId]);
    const movedBlocks = blocks.rowCount - copied;
    await audit(
      { kind: 'admin', id: a.id },
      'clase.transferir',
      { kind: 'class', id: classId },
      {
        name: c.rows[0].name,
        code: c.rows[0].code,
        fromTeacherId: from,
        fromTeacherName: ft.rows[0]?.name ?? '',
        toTeacherId: to,
        toTeacherName: t.rows[0].name,
        movedBlocks,
        copiedBlocks: copied
      },
      tq
    );
    return { movedBlocks, copiedBlocks: copied };
  });
  return { ok: true, ...out };
});

/** Cola de revisión: fichas publicadas que esperan al admin, las más antiguas primero. */
route('GET', '/api/admin/review', async (req) => {
  await requireAdmin(req);
  const r = await query(
    `SELECT e.*, b.name AS block_name, t.name AS teacher_name, t.email AS teacher_email
       FROM codex_entities e JOIN codex_blocks b ON b.id = e.block_id JOIN teachers t ON t.id = b.teacher_id
      WHERE e.status = 'revision' ORDER BY e.updated_at, e.id`
  );
  return {
    entities: r.rows.map((row) => ({ ...entityFromRow(row), blockName: row.block_name, teacherName: row.teacher_name, teacherEmail: row.teacher_email }))
  };
});

/** Aprobar (entra al juego) o rechazar (vuelve a borrador con la nota para el profesor). */
route('POST', '/api/admin/entities/:id/review', async (req, res, body, p) => {
  const a = await requireAdmin(req);
  const approve = body.decision === 'aprobar';
  if (!approve && body.decision !== 'rechazar') fail(400, 'Elige aprobar o rechazar.');
  const note = str(body.note, 300);
  if (!approve && note.length < 3) fail(400, 'Escribe al profesor por qué se rechaza.');
  const r = await query(
    `UPDATE codex_entities e SET status = $1, review_note = $2, reviewed_by = $3, reviewed_at = now()
       FROM codex_blocks b
      WHERE e.id = $4 AND e.block_id = b.id AND e.status = 'revision'
      RETURNING e.id, e.status, e.name, e.symbol, e.block_id, b.name AS block_name, b.teacher_id`,
    [approve ? 'aprobada' : 'borrador', approve ? '' : note, a.id, idOf(p.id)]
  );
  if (r.rowCount === 0) fail(409, 'Esa ficha ya no está en revisión (el profesor la cambió o ya se revisó).');
  const row = r.rows[0];
  await audit(
    { kind: 'admin', id: a.id },
    approve ? 'ficha.aprobar' : 'ficha.devolver',
    { kind: 'entity', id: row.id },
    {
      name: row.name,
      symbol: currentGlyph(row.symbol) ?? '',
      blockId: row.block_id,
      blockName: row.block_name,
      teacherId: row.teacher_id,
      ...(approve ? {} : { note })
    }
  );
  return { entity: { id: row.id, status: row.status } };
});

/** Todos los bloques, con su profesor, sus fichas, las clases que los usan y los grados apagados. */
route('GET', '/api/admin/blocks', async (req) => {
  await requireAdmin(req);
  const r = await query(
    `SELECT b.id, b.name, b.teacher_id, t.name AS teacher_name,
            (SELECT count(*)::int FROM codex_entities e WHERE e.block_id = b.id AND e.status = 'aprobada') AS approved,
            (SELECT count(*)::int FROM codex_entities e WHERE e.block_id = b.id) AS total,
            COALESCE((SELECT array_agg(DISTINCT c.grade) FROM class_blocks cb JOIN classes c ON c.id = cb.class_id
                       WHERE cb.block_id = b.id AND cb.active AND c.grade IS NOT NULL), '{}') AS used_grades,
            COALESCE((SELECT array_agg(o.grade ORDER BY o.grade) FROM block_grade_off o WHERE o.block_id = b.id), '{}') AS grades_off
       FROM codex_blocks b JOIN teachers t ON t.id = b.teacher_id ORDER BY lower(t.name), lower(b.name), b.id`
  );
  return { blocks: r.rows, grades: GRADES };
});

/** Encender o apagar un bloque por grado: los alumnos de clases de un grado apagado no lo ven en el juego. */
route('PUT', '/api/admin/blocks/:id/grades', async (req, res, body, p) => {
  const a = await requireAdmin(req);
  const id = idOf(p.id);
  const off = Array.isArray(body.off) ? [...new Set(body.off.filter((g) => GRADES.includes(g)))].sort() : [];
  await transaction(async (tq) => {
    const b = await tq('SELECT id, name, teacher_id FROM codex_blocks WHERE id = $1 FOR UPDATE', [id]);
    if (b.rowCount === 0) fail(404, 'Bloque no encontrado.');
    const prev = await tq('SELECT COALESCE(array_agg(grade ORDER BY grade), $2) AS off FROM block_grade_off WHERE block_id = $1', [id, []]);
    const prevOff = prev.rows[0].off ?? [];
    await tq('DELETE FROM block_grade_off WHERE block_id = $1', [id]);
    if (off.length) await tq('INSERT INTO block_grade_off (block_id, grade) SELECT $1, unnest($2::text[])', [id, off]);
    if (JSON.stringify(prevOff) !== JSON.stringify(off)) {
      await audit(
        { kind: 'admin', id: a.id },
        'bloque.grados',
        { kind: 'block', id },
        { name: b.rows[0].name, teacherId: b.rows[0].teacher_id, prevOff, off },
        tq
      );
    }
  });
  return { off };
});

// ── v0.26.1: monitor del servidor (Oracle), configuración, backup y auditoría ──

function settingsPayload(s) {
  const masterDebug = process.env.GAME_DEBUG === '1';
  const now = new Date();
  return {
    maintenance: s.maintenance,
    debug: s.debug,
    updatedAt: s.updatedAt,
    status: {
      masterDebug,
      inSchoolHours: isInSchoolHours(s.debug.schedule, now),
      effectiveDebug: isDebugAllowedSync(masterDebug, now),
      limaTime: limaTimeParts(now)
    }
  };
}

/** Monitor del servidor: latencia a Postgres, partidas y jugadores, CPU, RAM, tiempo encendido y versión. */
route('GET', '/api/admin/server', async (req) => {
  await requireAdmin(req);
  const t0 = performance.now();
  await query('SELECT 1');
  const dbPingMs = Math.round((performance.now() - t0) * 100) / 100;
  const g = gameStats?.() ?? null;
  const mem = process.memoryUsage();
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const cores = os.cpus().length || os.availableParallelism?.() || 1;
  const loadAvg = os.loadavg().map((v) => Math.round(v * 100) / 100);
  return {
    version: PKG_VERSION,
    nodeVersion: process.version,
    platform: `${os.platform()} (${os.arch()})`,
    uptimeSec: Math.floor(process.uptime()),
    osUptimeSec: Math.floor(os.uptime()),
    db: { pingMs: dbPingMs },
    game: g,
    cpu: { cores, loadAvg },
    memory: {
      process: { rss: mem.rss, heapUsed: mem.heapUsed, heapTotal: mem.heapTotal, external: mem.external },
      system: { total: totalMem, free: freeMem, used: totalMem - freeMem }
    },
    now: new Date().toISOString()
  };
});

/** Ajustes actuales de mantenimiento y depuración en horario escolar. */
route('GET', '/api/admin/settings', async (req) => {
  await requireAdmin(req);
  return settingsPayload(await getSettings());
});

/** Guarda cambios de mantenimiento, modo de depuración y horario escolar (sin reiniciar). */
route('PUT', '/api/admin/settings', async (req, res, body) => {
  const a = await requireAdmin(req);
  const out = await saveSettings(a.id, body);
  if (out.error) fail(400, out.error);
  return settingsPayload(out.settings);
});

/** Descarga un backup completo de la base en streaming (solo admin, con límite de frecuencia). */
route('GET', '/api/admin/backup', async (req, res) => {
  const a = await requireAdmin(req);
  await streamDatabaseBackup(req, res, { admin: a, version: PKG_VERSION });
});

/** Lista paginada del registro de auditoría, la más reciente primero, con filtros por acción y profesor. */
route('GET', '/api/admin/audit', async (req) => {
  await requireAdmin(req);
  const sp = new URL(req.url ?? '/', 'http://localhost').searchParams;
  const page = Math.max(1, Number.parseInt(sp.get('page') ?? '1', 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(sp.get('limit') ?? '25', 10) || 25));
  const action = str(sp.get('action') ?? '', 64);
  const teacherId = Number.parseInt(sp.get('teacherId') ?? '', 10);

  const conds = [];
  const params = [];
  if (action) {
    if (AUDIT_ACTIONS.includes(action)) {
      params.push(action);
      conds.push(`a.action = $${params.length}`);
    } else if (AUDIT_GROUPS.includes(action)) {
      params.push(`${action}.%`);
      conds.push(`a.action LIKE $${params.length}`);
    } else {
      fail(400, 'Filtro de acción no válido.');
    }
  }
  if (Number.isInteger(teacherId) && teacherId > 0) {
    params.push(teacherId, String(teacherId));
    const iNum = params.length - 1;
    const iTxt = params.length;
    conds.push(
      `((a.actor_kind = 'teacher' AND a.actor_id = $${iNum}) OR (a.target_kind = 'teacher' AND a.target_id = $${iNum}) OR a.details->>'teacherId' = $${iTxt} OR a.details->>'fromTeacherId' = $${iTxt} OR a.details->>'toTeacherId' = $${iTxt})`
    );
  }

  const whereSql = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  const offset = (page - 1) * limit;
  const [totalRes, listRes] = await Promise.all([
    query(`SELECT count(*)::int AS total FROM audit_log a ${whereSql}`, params),
    query(
      `SELECT a.id, a.actor_kind, a.actor_id,
              COALESCE(adm.name, tch.name) AS actor_name,
              COALESCE(adm.email, tch.email) AS actor_email,
              a.action, a.target_kind, a.target_id, a.details, a.created_at
         FROM audit_log a
         LEFT JOIN admins adm ON a.actor_kind = 'admin' AND adm.id = a.actor_id
         LEFT JOIN teachers tch ON a.actor_kind = 'teacher' AND tch.id = a.actor_id
        ${whereSql}
        ORDER BY a.created_at DESC, a.id DESC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    )
  ]);

  const total = totalRes.rows[0]?.total ?? 0;
  return {
    entries: listRes.rows.map((r) => ({ ...r, id: Number(r.id) })),
    total,
    page,
    limit,
    pages: Math.max(1, Math.ceil(total / limit))
  };
});

// ── Profesor: preguntas ──
route('POST', '/api/teacher/classes/:id/questions', async (req, res, body, p) => {
  const tid = await requireTeacher(req);
  const cls = await ownClass(tid, p.id);
  const q = parseQuestion(body);
  const replaces = str(body.replaces, 20);
  // v0.7.3: crear la pregunta y desactivar la que reemplaza van juntas (o ninguna)
  const newId = await transaction(async (tq) => {
    const r = await tq('INSERT INTO custom_questions (class_id, topic, kind, data) VALUES ($1, $2, $3, $4) RETURNING id', [
      cls.id,
      q.topic,
      q.kind,
      q.data
    ]);
    if (/^[tyo]\d+(-\d+)?$/.test(replaces)) {
      await tq('INSERT INTO disabled_questions (class_id, question_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [
        cls.id,
        replaces
      ]);
    }
    return r.rows[0].id;
  });
  return { id: `c${newId}` };
});

route('PUT', '/api/teacher/classes/:id/questions/:qid', async (req, res, body, p) => {
  const tid = await requireTeacher(req);
  const cls = await ownClass(tid, p.id);
  const q = parseQuestion(body);
  const r = await query('UPDATE custom_questions SET topic = $1, kind = $2, data = $3 WHERE id = $4 AND class_id = $5', [
    q.topic,
    q.kind,
    q.data,
    p.qid,
    cls.id
  ]);
  if (r.rowCount === 0) fail(404, 'Pregunta no encontrada.');
  return { ok: true };
});

route('DELETE', '/api/teacher/classes/:id/questions/:qid', async (req, res, body, p) => {
  const tid = await requireTeacher(req);
  const cls = await ownClass(tid, p.id);
  await transaction(async (tq) => {
    await tq('DELETE FROM custom_questions WHERE id = $1 AND class_id = $2', [p.qid, cls.id]);
    await tq('DELETE FROM disabled_questions WHERE class_id = $1 AND question_id = $2', [cls.id, `c${p.qid}`]);
  });
  return { ok: true };
});

route('POST', '/api/teacher/classes/:id/toggle', async (req, res, body, p) => {
  const tid = await requireTeacher(req);
  const cls = await ownClass(tid, p.id);
  const qid = str(body.questionId, 20);
  if (!/^[tyoc]\d+(-\d+)?$/.test(qid)) fail(400, 'Pregunta inválida.');
  if (body.disabled === true) {
    await query('INSERT INTO disabled_questions (class_id, question_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [cls.id, qid]);
  } else {
    await query('DELETE FROM disabled_questions WHERE class_id = $1 AND question_id = $2', [cls.id, qid]);
  }
  return { ok: true };
});

/** Atiende /api/*. Devuelve true si la petición era de la API. */
export async function handleApi(req, res, pathname) {
  if (!pathname.startsWith('/api/')) return false;
  const method = req.method || 'GET';
  try {
    for (const r of routes) {
      if (r.method !== method) continue;
      const m = r.re.exec(pathname);
      if (!m) continue;
      const params = Object.fromEntries(r.keys.map((k, i) => [k, Number(m[i + 1])]));
      if (!hasDb() && pathname !== '/api/status') fail(503, 'El servidor no tiene base de datos configurada.');
      const body = method === 'GET' || method === 'DELETE' ? {} : await readBody(req);
      const data = await r.handler(req, res, body, params);
      // v0.26.1: rutas en streaming (como /api/admin/backup) escriben y cierran su propia respuesta
      if (res.writableEnded || res.headersSent) return true;
      send(res, 200, data);
      return true;
    }
    send(res, 404, { error: 'Ruta no encontrada.' });
  } catch (err) {
    const status = err instanceof HttpError ? err.status : err.status || 500;
    if (status >= 500) console.error('[api]', method, pathname, err);
    if (!res.headersSent) {
      send(res, status, { error: status >= 500 && !(err instanceof HttpError) ? 'Error del servidor.' : err.message });
    }
  }
  return true;
}
