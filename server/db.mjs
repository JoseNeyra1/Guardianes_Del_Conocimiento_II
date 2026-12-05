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

export const pool = url ? new pg.Pool({ connectionString: url, ssl: sslFor(url), max: 8 }) : null;

export const hasDb = () => pool !== null;

export async function query(text, params = []) {
  if (!pool) throw Object.assign(new Error('Sin base de datos'), { status: 503 });
  return pool.query(text, params);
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
