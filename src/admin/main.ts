import { ApiError, api } from '../game/session';
import { GRADES, gradeLabel, type TeacherEntity } from '../data/codexContent';
import { codexPreview } from '../teacher/codexPreview';

/**
 * PANEL DEL ADMIN (v0.26.0) — /admin
 * Para el equipo del juego, desde fuera del colegio: revisar las fichas que publican los profesores,
 * encender o apagar bloques por grado, invitar, suspender y reiniciar profesores, y transferir clases.
 * Todo el texto que viene de la base se pinta con textContent (nunca innerHTML).
 */

interface Admin {
  id: number;
  name: string;
  email: string;
}
interface TeacherRow {
  id: number;
  name: string;
  email: string;
  created_at: string;
  last_login_at: string | null;
  suspended_at: string | null;
  must_change_pass: boolean;
  classes: number;
  students: number;
}
interface ClassRow {
  id: number;
  name: string;
  code: string;
  grade: string | null;
  teacher_id: number;
  teacher_name: string;
  students: number;
}
interface BlockRow {
  id: number;
  name: string;
  teacher_id: number;
  teacher_name: string;
  approved: number;
  total: number;
  used_grades: string[];
  grades_off: string[];
}
type ReviewEntity = TeacherEntity & { blockName: string; teacherName: string; teacherEmail: string };
type Tab = 'revision' | 'profesores' | 'clases' | 'bloques';

const state: {
  admin: Admin | null;
  tab: Tab;
  review: ReviewEntity[];
  teachers: TeacherRow[];
  classes: ClassRow[];
  blocks: BlockRow[];
  /** La ficha abierta en la cola de revisión. */
  openId: number | null;
} = { admin: null, tab: 'revision', review: [], teachers: [], classes: [], blocks: [], openId: null };

const app = document.getElementById('app')!;

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}
function btn(label: string, onClick: () => void, cls = 't-btn'): HTMLButtonElement {
  const b = h('button', cls, label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}
function input(type = 'text', placeholder = '', value = ''): HTMLInputElement {
  const i = h('input');
  i.type = type;
  i.placeholder = placeholder;
  i.value = value;
  return i;
}
function field(label: string, control: HTMLElement): HTMLLabelElement {
  const l = h('label', 't-field');
  l.appendChild(h('span', '', label));
  l.appendChild(control);
  return l;
}
const errMsg = (err: unknown) => (err instanceof ApiError ? err.message : 'No se pudo conectar con el servidor.');
function dateText(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: '2-digit' });
}
function modal(title: string, build: (card: HTMLElement, close: () => void) => void): void {
  const back = h('div', 't-modal');
  const card = h('div', 't-card');
  card.appendChild(h('h3', '', title));
  const close = () => back.remove();
  back.addEventListener('click', (e) => {
    if (e.target === back) close();
  });
  build(card, close);
  back.appendChild(card);
  document.body.appendChild(back);
}
/** Muestra una contraseña temporal una sola vez, para pasársela al profesor. */
function showPassword(who: string, password: string): void {
  modal('Contraseña temporal', (card, close) => {
    card.appendChild(h('p', '', `Pásale esta contraseña a ${who}. Al entrar al panel tendrá que cambiarla. No se vuelve a mostrar.`));
    const code = h('div', 't-code', password);
    code.style.userSelect = 'all';
    card.appendChild(code);
    const row = h('div', 't-row');
    row.style.marginTop = '10px';
    row.appendChild(btn('Copiar', () => void navigator.clipboard?.writeText(password), 't-btn primary'));
    row.appendChild(btn('Listo', close));
    card.appendChild(row);
  });
}

// ───────────────────────────── Datos ─────────────────────────────
async function loadAll(): Promise<void> {
  const [r, t, c, b] = await Promise.all([
    api<{ entities: ReviewEntity[] }>('/api/admin/review'),
    api<{ teachers: TeacherRow[] }>('/api/admin/teachers'),
    api<{ classes: ClassRow[] }>('/api/admin/classes'),
    api<{ blocks: BlockRow[] }>('/api/admin/blocks')
  ]);
  state.review = r.entities;
  state.teachers = t.teachers;
  state.classes = c.classes;
  state.blocks = b.blocks;
  if (state.openId && !state.review.some((e) => e.id === state.openId)) state.openId = null;
  if (!state.openId && state.review.length) state.openId = state.review[0].id;
}
async function refresh(): Promise<void> {
  try {
    await loadAll();
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) state.admin = null;
  }
  render();
}

// ───────────────────────────── Vistas ─────────────────────────────
function render(): void {
  app.innerHTML = '';
  const wrap = h('div', 't-wrap');
  app.appendChild(wrap);
  if (!state.admin) {
    renderLogin(wrap);
    return;
  }
  const top = h('div', 't-top');
  const brand = h('div', 't-brand', 'Panel del Admin');
  brand.appendChild(h('small', '', `Guardianes del Conocimiento II · ${state.admin.name} (${state.admin.email})`));
  top.appendChild(brand);
  const right = h('div', 't-row');
  right.appendChild(btn('↻ Actualizar', () => void refresh()));
  right.appendChild(
    btn('Cerrar sesión', async () => {
      await api('/api/admin/logout', {});
      state.admin = null;
      render();
    })
  );
  top.appendChild(right);
  wrap.appendChild(top);

  const main = h('div', 't-card');
  wrap.appendChild(main);
  const tabs = h('div', 't-tabs');
  const labels: [Tab, string][] = [
    ['revision', state.review.length ? `Revisión de fichas (${state.review.length})` : 'Revisión de fichas'],
    ['profesores', `Profesores (${state.teachers.length})`],
    ['clases', `Clases (${state.classes.length})`],
    ['bloques', 'Bloques por grado']
  ];
  for (const [t, label] of labels) {
    tabs.appendChild(
      btn(label, () => {
        state.tab = t;
        render();
      }, `t-tab${state.tab === t ? ' active' : ''}`)
    );
  }
  main.appendChild(tabs);
  const body = h('div');
  main.appendChild(body);
  if (state.tab === 'revision') renderReview(body);
  else if (state.tab === 'profesores') renderTeachers(body);
  else if (state.tab === 'clases') renderClasses(body);
  else renderBlocks(body);
}

function renderLogin(wrap: HTMLElement): void {
  const card = h('div', 't-card t-auth');
  card.appendChild(h('div', 't-brand', 'Panel del Admin'));
  card.appendChild(h('p', 't-muted', 'Solo para el equipo del juego. Los profesores entran en /profesor.'));
  const form = h('form');
  const email = input('email', 'correo');
  const pass = input('password', 'Contraseña');
  form.appendChild(field('Correo', email));
  form.appendChild(field('Contraseña', pass));
  const msg = h('div', 't-msg');
  form.appendChild(msg);
  const submit = h('button', 't-btn primary', 'Entrar');
  submit.type = 'submit';
  form.appendChild(submit);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    msg.textContent = '';
    submit.disabled = true;
    try {
      const r = await api<{ admin: Admin }>('/api/admin/login', { email: email.value, password: pass.value });
      state.admin = r.admin;
      await refresh();
    } catch (err) {
      msg.textContent = errMsg(err);
      submit.disabled = false;
    }
  });
  card.appendChild(form);
  wrap.appendChild(card);
  email.focus();
}

// ── Revisión de fichas ──
function renderReview(body: HTMLElement): void {
  if (state.review.length === 0) {
    body.appendChild(h('div', 't-help', 'No hay fichas esperando revisión. Cuando un profesor publique una ficha, aparecerá aquí.'));
    return;
  }
  const layout = h('div', 't-review');
  const list = h('div', 't-class-list');
  for (const e of state.review) {
    const item = h('button', `t-class-item${e.id === state.openId ? ' active' : ''}`);
    item.type = 'button';
    item.appendChild(h('b', '', `${e.symbol} ${e.name}`));
    item.appendChild(h('span', 't-muted', `${e.teacherName} · ${e.blockName}`));
    item.addEventListener('click', () => {
      state.openId = e.id;
      render();
    });
    list.appendChild(item);
  }
  layout.appendChild(list);
  const e = state.review.find((x) => x.id === state.openId) ?? state.review[0];
  const right = h('div');
  right.appendChild(h('div', 't-muted', `De ${e.teacherName} (${e.teacherEmail}) · bloque «${e.blockName}»`));
  const facts = h('table', 't-table');
  const rows: [string, string][] = [
    ['Orden', `${e.order}${e.periodName ? ` · ${e.periodName}` : ''}`],
    ['Año', `${e.year ?? '—'} (${e.yearLabel || 'sin etiqueta'})`],
    ['Región · zona · era', [e.region ?? '—', e.zona ?? '—', e.era].join(' · ')],
    ['Etiquetas', e.tags.join(', ') || '—']
  ];
  for (const [k, v] of rows) {
    const tr = h('tr');
    tr.appendChild(h('th', '', k));
    tr.appendChild(h('td', '', v));
    facts.appendChild(tr);
  }
  right.appendChild(facts);
  right.appendChild(codexPreview(e));
  const note = h('textarea', 't-input');
  note.rows = 2;
  note.maxLength = 300;
  note.placeholder = 'Si la devuelves, dile al profesor qué corregir (fecha, etiqueta, texto…)';
  note.style.width = '100%';
  right.appendChild(field('Nota para el profesor', note));
  const msg = h('div', 't-msg');
  const decide = (decision: 'aprobar' | 'rechazar') => async () => {
    msg.textContent = '';
    try {
      await api(`/api/admin/entities/${e.id}/review`, { decision, note: note.value });
      state.openId = null;
      await refresh();
    } catch (err) {
      msg.textContent = errMsg(err);
    }
  };
  const row = h('div', 't-row');
  row.appendChild(btn('✅ Aprobar (entra al juego)', decide('aprobar'), 't-btn primary'));
  row.appendChild(btn('↩️ Devolver al profesor', decide('rechazar'), 't-btn danger'));
  right.appendChild(row);
  right.appendChild(msg);
  layout.appendChild(right);
  body.appendChild(layout);
}

// ── Profesores ──
function renderTeachers(body: HTMLElement): void {
  const form = h('form', 't-row');
  const name = input('text', 'Nombre del profesor');
  const email = input('email', 'correo@colegio.edu.pe');
  name.className = email.className = 't-input';
  form.appendChild(name);
  form.appendChild(email);
  const add = h('button', 't-btn primary', '✉️ Invitar');
  add.type = 'submit';
  form.appendChild(add);
  const msg = h('div', 't-msg');
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    msg.textContent = '';
    try {
      const r = await api<{ teacher: TeacherRow; password: string }>('/api/admin/teachers', { name: name.value, email: email.value });
      await refresh();
      showPassword(r.teacher.name, r.password);
    } catch (err) {
      msg.textContent = errMsg(err);
    }
  });
  body.appendChild(form);
  body.appendChild(msg);

  const t = h('table', 't-table');
  const hr = h('tr');
  for (const x of ['Profesor', 'Clases', 'Alumnos', 'Último ingreso', 'Estado', '']) hr.appendChild(h('th', '', x));
  t.appendChild(hr);
  for (const p of state.teachers) {
    const tr = h('tr');
    const nm = h('td');
    nm.appendChild(h('b', '', p.name));
    nm.appendChild(h('div', 't-muted', p.email));
    tr.appendChild(nm);
    tr.appendChild(h('td', 'num', String(p.classes)));
    tr.appendChild(h('td', 'num', String(p.students)));
    tr.appendChild(h('td', '', dateText(p.last_login_at)));
    tr.appendChild(
      h('td', p.suspended_at ? 't-pct bad' : '', p.suspended_at ? '⛔ Suspendido' : p.must_change_pass ? '🔑 Clave temporal' : '✅ Activo')
    );
    const act = h('td');
    const row = h('div', 't-row');
    row.appendChild(
      btn(p.suspended_at ? 'Reactivar' : 'Suspender', async () => {
        const on = !p.suspended_at;
        if (on && !window.confirm(`¿Suspender a ${p.name}? No podrá entrar al panel; sus alumnos siguen jugando.`)) return;
        await api(`/api/admin/teachers/${p.id}/suspend`, { suspended: on });
        await refresh();
      }, `t-btn small${p.suspended_at ? '' : ' danger'}`)
    );
    row.appendChild(
      btn('Reiniciar contraseña', async () => {
        if (!window.confirm(`¿Darle a ${p.name} una contraseña temporal nueva? Se cierran sus sesiones abiertas.`)) return;
        const r = await api<{ password: string }>(`/api/admin/teachers/${p.id}/reset-password`, {});
        await refresh();
        showPassword(p.name, r.password);
      }, 't-btn small')
    );
    act.appendChild(row);
    tr.appendChild(act);
    t.appendChild(tr);
  }
  body.appendChild(t);
}

// ── Clases ──
function renderClasses(body: HTMLElement): void {
  body.appendChild(
    h('p', 't-muted', 'Transferir mueve la clase completa (alumnos, partidas, respuestas y progreso) a otro profesor. Los bloques del Códice que solo usa esta clase pasan al nuevo profesor; los que el anterior usa también en otras clases se copian.')
  );
  const t = h('table', 't-table');
  const hr = h('tr');
  for (const x of ['Clase', 'Código', 'Grado', 'Profesor', 'Alumnos', '']) hr.appendChild(h('th', '', x));
  t.appendChild(hr);
  for (const c of state.classes) {
    const tr = h('tr');
    tr.appendChild(h('td', '', c.name));
    tr.appendChild(h('td', '', c.code));
    tr.appendChild(h('td', c.grade ? '' : 't-muted', gradeLabel(c.grade)));
    tr.appendChild(h('td', '', c.teacher_name));
    tr.appendChild(h('td', 'num', String(c.students)));
    const act = h('td');
    act.appendChild(btn('Transferir…', () => transferClass(c), 't-btn small'));
    tr.appendChild(act);
    t.appendChild(tr);
  }
  body.appendChild(t);
}

function transferClass(c: ClassRow): void {
  modal(`Transferir «${c.name}»`, (card, close) => {
    card.appendChild(h('p', 't-muted', `Ahora es de ${c.teacher_name}, con ${c.students} alumno${c.students === 1 ? '' : 's'}.`));
    const sel = h('select', 't-input');
    for (const p of state.teachers.filter((x) => x.id !== c.teacher_id)) {
      const o = h('option', '', `${p.name} (${p.email})${p.suspended_at ? ' — suspendido' : ''}`);
      o.value = String(p.id);
      sel.appendChild(o);
    }
    card.appendChild(field('Profesor que la recibe', sel));
    const msg = h('div', 't-msg');
    const row = h('div', 't-row');
    row.appendChild(
      btn('Transferir', async () => {
        msg.textContent = '';
        try {
          await api(`/api/admin/classes/${c.id}/transfer`, { teacherId: Number(sel.value) });
          close();
          await refresh();
        } catch (err) {
          msg.textContent = errMsg(err);
        }
      }, 't-btn primary')
    );
    row.appendChild(btn('Cancelar', close));
    card.appendChild(row);
    card.appendChild(msg);
    if (!sel.options.length) {
      msg.textContent = 'No hay otro profesor. Invita uno primero.';
      (row.firstChild as HTMLButtonElement).disabled = true;
    }
  });
}

// ── Bloques por grado ──
function renderBlocks(body: HTMLElement): void {
  body.appendChild(
    h('p', 't-muted', 'Marca los grados que pueden ver cada bloque. Un grado sin marcar no lo recibe en el juego aunque el profesor lo active en su clase. Las clases sin grado lo reciben siempre.')
  );
  if (state.blocks.length === 0) {
    body.appendChild(h('div', 't-help', 'Todavía ningún profesor creó bloques.'));
    return;
  }
  const t = h('table', 't-table t-grade-table');
  const hr = h('tr');
  for (const x of ['Bloque', 'Fichas', ...GRADES]) hr.appendChild(h('th', '', x));
  t.appendChild(hr);
  for (const b of state.blocks) {
    const tr = h('tr');
    const nm = h('td');
    nm.appendChild(h('b', '', b.name));
    nm.appendChild(h('div', 't-muted', b.teacher_name));
    tr.appendChild(nm);
    tr.appendChild(h('td', 'num', `${b.approved}/${b.total}`));
    for (const g of GRADES) {
      const td = h('td', 'num');
      const box = input('checkbox');
      box.checked = !b.grades_off.includes(g);
      box.title = `${gradeLabel(g)}${b.used_grades.includes(g) ? ' · lo usa una clase de este grado' : ''}`;
      if (b.used_grades.includes(g)) td.classList.add('t-used');
      box.addEventListener('change', async () => {
        const off = GRADES.filter((x) => (x === g ? !box.checked : b.grades_off.includes(x)));
        try {
          await api(`/api/admin/blocks/${b.id}/grades`, { off }, 'PUT');
          b.grades_off = off;
        } catch (err) {
          box.checked = !box.checked;
          window.alert(errMsg(err));
        }
      });
      td.appendChild(box);
      tr.appendChild(td);
    }
    t.appendChild(tr);
  }
  body.appendChild(t);
  body.appendChild(h('p', 't-muted', 'Las celdas resaltadas son grados con una clase que tiene el bloque activo.'));
}

async function boot(): Promise<void> {
  try {
    const r = await api<{ admin: Admin }>('/api/admin/me');
    state.admin = r.admin;
    await loadAll();
  } catch {
    state.admin = null;
  }
  render();
}

void boot();
