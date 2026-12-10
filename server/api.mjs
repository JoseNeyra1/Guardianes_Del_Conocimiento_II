import {
  burnVerifyTime,
  clearAttempts,
  clearSession,
  clientIp,
  hashSecret,
  randomClassCode,
  sessionId,
  setSession,
  tooManyAttempts,
  verifySecret
} from './auth.mjs';
import { hasDb, query, transaction } from './db.mjs';
import { cleanEvents } from './telemetry.mjs';
import { ENTITY_COLUMNS, LIMITS as CONTENT_LIMITS, cleanBlock, cleanEntity, entityFromRow, entityParams } from './content.mjs';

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

function requireTeacher(req) {
  const id = sessionId(req, 't');
  if (!id) fail(401, 'Inicia sesión como profesor.');
  return id;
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
  setSession(req, res, 't', r.rows[0].id);
  return { teacher: { id: r.rows[0].id, name: r.rows[0].name, email: r.rows[0].email } };
});

route('POST', '/api/teacher/logout', async (req, res) => {
  clearSession(req, res, 't');
  return { ok: true };
});

route('GET', '/api/teacher/me', async (req) => {
  const id = requireTeacher(req);
  const r = await query('SELECT id, name, email FROM teachers WHERE id = $1', [id]);
  if (r.rowCount === 0) fail(401, 'Tu cuenta ya no existe.');
  return { teacher: r.rows[0] };
});

// ── Profesor: clases ──
route('GET', '/api/teacher/classes', async (req) => {
  const id = requireTeacher(req);
  const r = await query(
    `SELECT c.id, c.name, c.code, c.topics, c.created_at,
            (SELECT count(*)::int FROM students s WHERE s.class_id = c.id) AS students
       FROM classes c WHERE c.teacher_id = $1 ORDER BY c.created_at`,
    [id]
  );
  return { classes: r.rows };
});

route('POST', '/api/teacher/classes', async (req, res, body) => {
  const id = requireTeacher(req);
  const name = str(body.name, 60);
  if (name.length < 1) fail(400, 'Escribe el nombre de la clase.');
  for (let i = 0; i < 8; i++) {
    try {
      const r = await query('INSERT INTO classes (teacher_id, name, code) VALUES ($1, $2, $3) RETURNING *', [
        id,
        name,
        randomClassCode()
      ]);
      return { class: { ...r.rows[0], students: 0 } };
    } catch (err) {
      if (err.code !== '23505') throw err; // código repetido: probar otro
    }
  }
  fail(500, 'No se pudo generar un código. Inténtalo de nuevo.');
});

route('PATCH', '/api/teacher/classes/:id', async (req, res, body, p) => {
  const tid = requireTeacher(req);
  const cls = await ownClass(tid, p.id);
  const name = body.name !== undefined ? str(body.name, 60) || cls.name : cls.name;
  const topics = Array.isArray(body.topics)
    ? [...new Set(body.topics.map(Number).filter(validTopic))].sort((a, b) => a - b)
    : cls.topics;
  const r = await query('UPDATE classes SET name = $1, topics = $2 WHERE id = $3 RETURNING *', [name, topics, cls.id]);
  return { class: r.rows[0] };
});

route('DELETE', '/api/teacher/classes/:id', async (req, res, body, p) => {
  const tid = requireTeacher(req);
  const cls = await ownClass(tid, p.id);
  await query('DELETE FROM classes WHERE id = $1', [cls.id]);
  return { ok: true };
});

route('GET', '/api/teacher/classes/:id/report', async (req, res, body, p) => {
  const tid = requireTeacher(req);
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
  const tid = requireTeacher(req);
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
  const tid = requireTeacher(req);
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
  const tid = requireTeacher(req);
  const st = await ownStudent(tid, p.id);
  await query('UPDATE students SET pin_hash = NULL WHERE id = $1', [st.id]);
  return { ok: true };
});

route('DELETE', '/api/teacher/students/:id', async (req, res, body, p) => {
  const tid = requireTeacher(req);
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
  updatedAt: b.updated_at,
  entities
});

/** Todos los bloques del profesor con sus fichas; con ?classId, también los que están activos en esa clase. */
route('GET', '/api/teacher/content', async (req) => {
  const tid = requireTeacher(req);
  const classId = Number(new URL(req.url ?? '/', 'http://localhost').searchParams.get('classId'));
  const [blocks, entities, active] = await Promise.all([
    query('SELECT * FROM codex_blocks WHERE teacher_id = $1 ORDER BY lower(name), id', [tid]),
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
  const tid = requireTeacher(req);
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
  return { block: blockFromRow(r.rows[0], []) };
});

route('PATCH', '/api/teacher/blocks/:id', async (req, res, body, p) => {
  const tid = requireTeacher(req);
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
  const tid = requireTeacher(req);
  const b = await ownBlock(tid, p.id);
  await query('DELETE FROM codex_blocks WHERE id = $1', [b.id]);
  return { ok: true };
});

route('POST', '/api/teacher/blocks/:id/entities', async (req, res, body, p) => {
  const tid = requireTeacher(req);
  const b = await ownBlock(tid, p.id);
  const { entity, error } = cleanEntity(body);
  if (error) fail(400, error);
  const n = await query('SELECT count(*)::int AS n, COALESCE(max(position), -1)::int AS last FROM codex_entities WHERE block_id = $1', [b.id]);
  if (n.rows[0].n >= CONTENT_LIMITS.entitiesPerBlock) fail(400, `Un bloque puede tener hasta ${CONTENT_LIMITS.entitiesPerBlock} fichas.`);
  const cols = ['block_id', 'position', ...ENTITY_COLUMNS];
  const params = [b.id, n.rows[0].last + 1, ...entityParams(entity)];
  const r = await query(
    `INSERT INTO codex_entities (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`,
    params
  );
  await query('UPDATE codex_blocks SET updated_at = now() WHERE id = $1', [b.id]);
  return { entity: entityFromRow(r.rows[0]) };
});

route('PUT', '/api/teacher/entities/:id', async (req, res, body, p) => {
  const tid = requireTeacher(req);
  const old = await ownEntity(tid, p.id);
  const { entity, error } = cleanEntity(body);
  if (error) fail(400, error);
  const sets = ENTITY_COLUMNS.map((c, i) => `${c} = $${i + 1}`).join(', ');
  const r = await query(`UPDATE codex_entities SET ${sets}, updated_at = now() WHERE id = $${ENTITY_COLUMNS.length + 1} RETURNING *`, [
    ...entityParams(entity),
    old.id
  ]);
  await query('UPDATE codex_blocks SET updated_at = now() WHERE id = $1', [old.block_id]);
  return { entity: entityFromRow(r.rows[0]) };
});

route('DELETE', '/api/teacher/entities/:id', async (req, res, body, p) => {
  const tid = requireTeacher(req);
  const e = await ownEntity(tid, p.id);
  await query('DELETE FROM codex_entities WHERE id = $1', [e.id]);
  return { ok: true };
});

/** Mueve una ficha un lugar arriba o abajo dentro de su bloque. */
route('POST', '/api/teacher/entities/:id/move', async (req, res, body, p) => {
  const tid = requireTeacher(req);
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
  const tid = requireTeacher(req);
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
       JOIN class_blocks cb ON cb.class_id = s.class_id
       JOIN codex_blocks b ON b.id = cb.block_id
       JOIN codex_entities e ON e.block_id = b.id AND e.status = 'aprobada'
      WHERE s.id = $1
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

// ── Profesor: preguntas ──
route('POST', '/api/teacher/classes/:id/questions', async (req, res, body, p) => {
  const tid = requireTeacher(req);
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
  const tid = requireTeacher(req);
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
  const tid = requireTeacher(req);
  const cls = await ownClass(tid, p.id);
  await transaction(async (tq) => {
    await tq('DELETE FROM custom_questions WHERE id = $1 AND class_id = $2', [p.qid, cls.id]);
    await tq('DELETE FROM disabled_questions WHERE class_id = $1 AND question_id = $2', [cls.id, `c${p.qid}`]);
  });
  return { ok: true };
});

route('POST', '/api/teacher/classes/:id/toggle', async (req, res, body, p) => {
  const tid = requireTeacher(req);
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
      send(res, 200, data);
      return true;
    }
    send(res, 404, { error: 'Ruta no encontrada.' });
  } catch (err) {
    const status = err instanceof HttpError ? err.status : err.status || 500;
    if (status >= 500) console.error('[api]', method, pathname, err);
    send(res, status, { error: status >= 500 && !(err instanceof HttpError) ? 'Error del servidor.' : err.message });
  }
  return true;
}
