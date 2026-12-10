/**
 * v0.26.0: crea (o reinicia) una cuenta de admin del equipo del juego. No hay registro web de admins.
 *
 *   node --env-file-if-exists=.env tools/createAdmin.mjs <correo> "<nombre>"
 *
 * Imprime una contraseña temporal una sola vez. Si la cuenta ya existe, le pone una contraseña nueva
 * y cierra sus sesiones abiertas.
 */
import { hashSecret, tempPassword } from '../server/auth.mjs';
import { migrate, pool, query } from '../server/db.mjs';

const [email = '', ...nameParts] = process.argv.slice(2);
const name = nameParts.join(' ').trim() || 'Admin';
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('Uso: node --env-file-if-exists=.env tools/createAdmin.mjs <correo> "<nombre>"');
  process.exit(1);
}
if (!pool) {
  console.error('Falta DATABASE_URL.');
  process.exit(1);
}
await migrate();
const password = tempPassword();
const r = await query(
  `INSERT INTO admins (name, email, pass_hash) VALUES ($1, $2, $3)
   ON CONFLICT (email) DO UPDATE SET pass_hash = EXCLUDED.pass_hash, session_gen = admins.session_gen + 1
   RETURNING id, (xmax <> 0) AS existed`,
  [name, email.toLowerCase(), await hashSecret(password)]
);
console.log(`${r.rows[0].existed ? 'Contraseña reiniciada' : 'Admin creado'} (id ${r.rows[0].id}). Contraseña temporal: ${password}`);
await pool.end();
