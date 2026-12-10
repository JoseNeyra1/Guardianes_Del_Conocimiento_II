import { ApiError, api, loadStudentSession, logout, playAsGuest, serverHasDb, session } from '../game/session';
import { net } from '../game/netClient';
import { MSG } from '../net/protocol';

/**
 * v0.26.3: volver a la pantalla de entrada. El invitado vuelve directo (empieza de cero); el alumno
 * tiene que cerrar sesión para elegir otra forma de entrar.
 */
export async function backToStart(): Promise<void> {
  if (session.student) {
    if (!window.confirm('¿Volver al inicio? Se cerrará tu sesión de alumno.')) return;
    await logout();
  }
  window.location.reload();
}

/**
 * PANTALLA DE ENTRADA (v0.5.0): el alumno entra con código de clase + nombre + PIN de 4 números,
 * o juega como invitado (no se guardan resultados). Si ya tenía sesión, entra directo.
 * El juego (Phaser) se crea después de esta pantalla.
 */

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

function field(label: string, input: HTMLInputElement): HTMLLabelElement {
  const l = el('label', 'login-field');
  l.appendChild(el('span', '', label));
  l.appendChild(input);
  return l;
}

/** Muestra la pantalla de entrada y resuelve cuando el jugador puede empezar. */
export async function runLoginFlow(): Promise<void> {
  if (await loadStudentSession()) {
    renderBadge();
    return;
  }
  const dbOk = await serverHasDb();
  await new Promise<void>((resolve) => showForm(dbOk, resolve));
  renderBadge();
}

function showForm(dbOk: boolean, done: () => void): void {
  const overlay = el('div', 'login-overlay');
  const card = el('div', 'gp-card login-card');
  overlay.appendChild(card);

  card.appendChild(el('div', 'login-title', 'Guardianes del Conocimiento II'));
  card.appendChild(el('p', 'gp-desc', 'Explora las mazmorras, reúne las hojas de la Crónica del Perú y responde las preguntas de la historia.'));

  const form = el('form', 'login-form');
  const code = el('input');
  code.placeholder = 'HIST-ABCD';
  code.maxLength = 12;
  code.autocomplete = 'off';
  code.style.textTransform = 'uppercase';
  const name = el('input');
  name.placeholder = 'Nombre y apellido';
  name.maxLength = 40;
  name.autocomplete = 'off';
  const pin = el('input');
  pin.placeholder = '4 números';
  pin.inputMode = 'numeric';
  pin.maxLength = 4;
  pin.type = 'password';
  pin.autocomplete = 'off';

  form.appendChild(el('div', 'gp-section-title', '🎓 Entrar con mi clase'));
  form.appendChild(field('Código de clase', code));
  form.appendChild(field('Tu nombre', name));
  form.appendChild(field('PIN', pin));
  form.appendChild(
    el('p', 'login-hint', 'La primera vez, el PIN que escribas será tu clave. Si lo olvidas, tu profesor puede reiniciarlo.')
  );
  const msg = el('p', 'login-msg');
  form.appendChild(msg);
  const enter = el('button', 'gp-btn gp-btn-primary', 'Entrar') as HTMLButtonElement;
  enter.type = 'submit';
  form.appendChild(enter);

  if (!dbOk) {
    for (const i of [code, name, pin, enter]) i.disabled = true;
    msg.textContent = 'Ahora mismo no se puede entrar con clase. Puedes jugar como invitado.';
  }

  // Phaser aún no existe, pero evitamos que otras escuchas globales capten las teclas
  form.addEventListener('keydown', (ev) => ev.stopPropagation());

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    msg.textContent = '';
    if (!/^\d{4}$/.test(pin.value)) {
      msg.textContent = 'El PIN debe tener 4 números.';
      return;
    }
    enter.disabled = true;
    enter.textContent = 'Entrando…';
    try {
      const r = await api<{ created: boolean; name: string; className: string }>('/api/student/login', {
        code: code.value.trim().toUpperCase(),
        name: name.value,
        pin: pin.value
      });
      await loadStudentSession();
      overlay.remove();
      if (r.created) {
        window.setTimeout(
          () => alertBanner(`¡Bienvenido/a, ${r.name}! Te uniste a la clase «${r.className}». Recuerda tu PIN.`),
          300
        );
      }
      done();
    } catch (err) {
      msg.textContent = err instanceof ApiError ? err.message : 'No se pudo conectar con el servidor.';
      enter.disabled = false;
      enter.textContent = 'Entrar';
    }
  });
  card.appendChild(form);

  const guestBox = el('div', 'login-guest');
  guestBox.appendChild(el('div', 'gp-section-title', '🎮 Sin clase'));
  guestBox.appendChild(el('p', 'login-hint', 'Juega con los 78 temas. No se guarda nada: si sales o recargas la página, empiezas de cero.'));
  const guest = el('button', 'gp-btn', 'Jugar como invitado') as HTMLButtonElement;
  guest.type = 'button';
  guest.addEventListener('click', () => {
    playAsGuest();
    overlay.remove();
    done();
  });
  guestBox.appendChild(guest);
  card.appendChild(guestBox);

  document.body.appendChild(overlay);
  (dbOk ? code : guest).focus();
}

function alertBanner(text: string): void {
  const b = el('div', 'login-welcome', text);
  document.body.appendChild(b);
  window.setTimeout(() => b.remove(), 6000);
}

/** Etiqueta fija arriba a la derecha: quién está jugando y botón para salir. */
function renderBadge(): void {
  document.querySelector('.player-badge')?.remove();
  const badge = el('div', 'player-badge');
  if (session.student) {
    badge.appendChild(el('span', '', `🎓 ${session.student.name} · ${session.student.className}`));
    const out = el('button', '', 'Salir') as HTMLButtonElement;
    out.type = 'button';
    out.title = 'Cerrar sesión (se reinicia la partida)';
    out.addEventListener('click', async () => {
      if (!window.confirm('¿Cerrar sesión? La partida actual se reiniciará.')) return;
      await logout();
      window.location.reload();
    });
    badge.appendChild(out);
  } else {
    badge.appendChild(el('span', '', '🎮 Invitado'));
    const enter = el('button', '', 'Entrar con clase') as HTMLButtonElement;
    enter.type = 'button';
    enter.addEventListener('click', () => {
      if (window.confirm('¿Entrar con tu clase? La partida actual se reiniciará.')) window.location.reload();
    });
    badge.appendChild(enter);
  }
  // v0.26.3: en plena partida, salir de ella sin cerrar sesión (el alumno vuelve a la sala, el invitado al inicio)
  const quit = el('button', 'player-badge-quit', '🚪 Salir de la partida') as HTMLButtonElement;
  quit.type = 'button';
  quit.hidden = true;
  quit.addEventListener('click', () => {
    const text = session.student
      ? '¿Salir de la partida? Vuelves a la sala para empezar otra.'
      : '¿Salir de la partida? Como invitado no se guarda nada: empiezas de cero.';
    if (!window.confirm(text)) return;
    net.request({ t: MSG.leaveRoom });
    window.setTimeout(() => window.location.reload(), 150);
  });
  badge.appendChild(quit);
  net.onChange((s) => {
    quit.hidden = s.room?.state !== 'playing';
  });
  document.body.appendChild(badge);
}
