import pg from 'pg';

/**
 * Conexión a PostgreSQL (Railway). DATABASE_URL viene de las variables del servicio
 * (en producción, la dirección interna; en local, la pública del .env).
 * Sin DATABASE_URL el juego funciona igual, solo como invitado.
 */

const url = process.env.DATABASE_URL;

function sslFor(connectionString) {
  try {
    const host = new URL(connectionString).hostname;
    if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.railway.internal')) return false;
  } catch {
    return false;
  }
  return { rejectUnauthorized: false };
}

export const pool = url
  ? new pg.Pool({
      connectionString: url,
      ssl: sslFor(url),
      max: 8,
      // v0.7.2: si la base no responde, fallar en 10 s en vez de esperar para siempre
      connectionTimeoutMillis: 10_000,
      idleTimeoutMillis: 30_000
    })
  : null;

// v0.7.2: sin este listener, una conexión inactiva que se corta (p. ej. Postgres de
// Railway reiniciándose) emite 'error' y tumba todo el proceso.
pool?.on('error', (err) => console.error('[db] Error en una conexión inactiva:', err.message));

export const hasDb = () => pool !== null;

export async function query(text, params = []) {
  if (!pool) throw Object.assign(new Error('Sin base de datos'), { status: 503 });
  return pool.query(text, params);
}

/**
 * v0.7.3: ejecuta `fn(q)` dentro de una transacción. `q(text, params)` usa la misma
 * conexión; si `fn` lanza un error se deshace todo.
 */
export async function transaction(fn) {
  if (!pool) throw Object.assign(new Error('Sin base de datos'), { status: 503 });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn((text, params = []) => client.query(text, params));
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS teachers (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  pass_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS classes (
  id SERIAL PRIMARY KEY,
  teacher_id INT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  topics INT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS students (
  id SERIAL PRIMARY KEY,
  class_id INT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  pin_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (class_id, name_key)
);
CREATE TABLE IF NOT EXISTS runs (
  id SERIAL PRIMARY KEY,
  student_id INT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  max_floor INT NOT NULL DEFAULT 1,
  victory BOOLEAN NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS answers (
  id BIGSERIAL PRIMARY KEY,
  student_id INT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  run_id INT REFERENCES runs(id) ON DELETE SET NULL,
  question_id TEXT NOT NULL,
  topic INT NOT NULL,
  correct BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS answers_student_idx ON answers(student_id);
CREATE TABLE IF NOT EXISTS cronica_seen (
  student_id INT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  topic INT NOT NULL,
  count INT NOT NULL DEFAULT 1,
  PRIMARY KEY (student_id, topic)
);
CREATE TABLE IF NOT EXISTS custom_questions (
  id SERIAL PRIMARY KEY,
  class_id INT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  topic INT NOT NULL,
  kind TEXT NOT NULL,
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS disabled_questions (
  class_id INT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL,
  PRIMARY KEY (class_id, question_id)
);
-- v0.7.3: índices para las consultas del panel del profesor y los borrados en cascada
CREATE INDEX IF NOT EXISTS classes_teacher_idx ON classes(teacher_id);
CREATE INDEX IF NOT EXISTS runs_student_idx ON runs(student_id);
CREATE INDEX IF NOT EXISTS answers_run_idx ON answers(run_id);
CREATE INDEX IF NOT EXISTS answers_student_created_idx ON answers(student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS custom_questions_class_idx ON custom_questions(class_id);
-- v0.25.0: telemetría del aula (acertijos, Códice, hojas, sellos, muertes y partidas)
CREATE TABLE IF NOT EXISTS game_events (
  id BIGSERIAL PRIMARY KEY,
  student_id INT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  run_id INT REFERENCES runs(id) ON DELETE SET NULL,
  type TEXT NOT NULL,
  data JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS game_events_student_idx ON game_events(student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS game_events_type_idx ON game_events(type, created_at DESC);
CREATE INDEX IF NOT EXISTS game_events_run_idx ON game_events(run_id);
-- v0.25.2: contenido del profesor (bloques y fichas del Códice) y los bloques activos de cada clase
CREATE TABLE IF NOT EXISTS codex_blocks (
  id SERIAL PRIMARY KEY,
  teacher_id INT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  formats TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS codex_blocks_teacher_idx ON codex_blocks(teacher_id);
CREATE TABLE IF NOT EXISTS codex_entities (
  id SERIAL PRIMARY KEY,
  block_id INT NOT NULL REFERENCES codex_blocks(id) ON DELETE CASCADE,
  position INT NOT NULL DEFAULT 0,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  symbol TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#f59e0b',
  ord INT NOT NULL DEFAULT 1,
  period_name TEXT NOT NULL DEFAULT '',
  year INT,
  year_label TEXT NOT NULL DEFAULT '',
  region TEXT,
  zona TEXT,
  era TEXT NOT NULL DEFAULT 'DC',
  tags TEXT[] NOT NULL DEFAULT '{}',
  relic_name TEXT NOT NULL DEFAULT '',
  relic_icon TEXT NOT NULL DEFAULT '',
  hito TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  codex_text TEXT NOT NULL DEFAULT '',
  hint TEXT NOT NULL DEFAULT '',
  wall TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'borrador',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS codex_entities_block_idx ON codex_entities(block_id, position);
CREATE TABLE IF NOT EXISTS class_blocks (
  class_id INT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  block_id INT NOT NULL REFERENCES codex_blocks(id) ON DELETE CASCADE,
  position INT NOT NULL DEFAULT 0,
  PRIMARY KEY (class_id, block_id)
);
CREATE INDEX IF NOT EXISTS class_blocks_block_idx ON class_blocks(block_id);
-- v0.25.3: desactivar un bloque no lo borra de la clase: queda como historial (repaso)
ALTER TABLE class_blocks ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE class_blocks ADD COLUMN IF NOT EXISTS activated_at TIMESTAMPTZ NOT NULL DEFAULT now();
-- v0.26.0: panel del admin (el equipo del juego)
CREATE TABLE IF NOT EXISTS admins (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  pass_hash TEXT NOT NULL,
  session_gen INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ;
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS must_change_pass BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS session_gen INT NOT NULL DEFAULT 0;
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;
ALTER TABLE classes ADD COLUMN IF NOT EXISTS grade TEXT;
ALTER TABLE codex_entities ADD COLUMN IF NOT EXISTS review_note TEXT NOT NULL DEFAULT '';
ALTER TABLE codex_entities ADD COLUMN IF NOT EXISTS reviewed_by INT REFERENCES admins(id) ON DELETE SET NULL;
ALTER TABLE codex_entities ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS codex_entities_status_idx ON codex_entities(status) WHERE status = 'revision';
-- Bloques apagados por el admin para un grado (sin fila = encendido)
CREATE TABLE IF NOT EXISTS block_grade_off (
  block_id INT NOT NULL REFERENCES codex_blocks(id) ON DELETE CASCADE,
  grade TEXT NOT NULL,
  PRIMARY KEY (block_id, grade)
);
-- v0.26.1: ajustes del servidor (mantenimiento, depuración y horario escolar) y registro de auditoría
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_by INT REFERENCES admins(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS audit_log (
  id BIGSERIAL PRIMARY KEY,
  actor_kind TEXT NOT NULL CHECK (actor_kind IN ('admin', 'teacher', 'system')),
  actor_id INT,
  action TEXT NOT NULL,
  target_kind TEXT,
  target_id INT,
  details JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_log_created_idx ON audit_log(created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS audit_log_action_idx ON audit_log(action, created_at DESC);
`;

/** Crea las tablas si no existen. Se llama al arrancar el servidor. */
export async function migrate() {
  if (!pool) {
    console.warn('[db] DATABASE_URL no está definida: solo modo invitado.');
    return;
  }
  await pool.query(SCHEMA);
  console.log('[db] Tablas listas.');
}
