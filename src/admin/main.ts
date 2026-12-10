import { ApiError, api } from '../game/session';
import { GRADES, gradeLabel, type TeacherEntity } from '../data/codexContent';
import { codexPreview } from '../teacher/codexPreview';

/**
 * PANEL DEL ADMIN (v0.26.0 / v0.26.1) — /admin
 * Para el equipo del juego, desde fuera del colegio: revisar las fichas que publican los profesores,
 * encender o apagar bloques por grado, invitar, suspender y reiniciar profesores, transferir clases,
 * vigilar el servidor (Oracle), ajustar mantenimiento / depuración / backups y consultar la auditoría.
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
/** v0.26.1: métricas en vivo del monitor del servidor. */
interface ServerMonitor {
  version: string;
  nodeVersion: string;
  platform: string;
  uptimeSec: number;
  osUptimeSec: number;
  db: { pingMs: number };
  game: {
    players: number;
    sockets: number;
    rooms: number;
    matches: number;
    lastTickMs: number;
    matchTickMs: { avg: number; worst: number };
    snapshotBytes: number;
    limits: { matches: number; players: number; tickBudgetMs: number };
    ping: { n: number; p50: number; p95: number; max: number } | null;
  } | null;
  cpu: { cores: number; loadAvg: [number, number, number] };
  memory: {
    process: { rss: number; heapUsed: number; heapTotal: number; external: number };
    system: { total: number; free: number; used: number };
  };
  now: string;
}
type DebugMode = 'on' | 'off' | 'school_off';
interface SchoolSchedule {
  days: number[];
  start: string;
  end: string;
  tz: string;
}
/** v0.26.1: configuración del servidor y su estado efectivo ahora mismo. */
interface AdminSettings {
  maintenance: { enabled: boolean; message: string };
  debug: { mode: DebugMode; schedule: SchoolSchedule };
  updatedAt: { maintenance: string | null; debug: string | null };
  status: {
    masterDebug: boolean;
    inSchoolHours: boolean;
    effectiveDebug: boolean;
    limaTime: { day: number; hhmm: string };
  };
}
/** v0.26.1: entrada del registro de auditoría. */
interface AuditEntry {
  id: number;
  actor_kind: 'admin' | 'teacher' | 'system';
  actor_id: number | null;
  actor_name: string | null;
  actor_email: string | null;
  action: string;
  target_kind: string | null;
  target_id: number | null;
  details: Record<string, unknown>;
  created_at: string;
}
interface AuditPage {
  entries: AuditEntry[];
  total: number;
  page: number;
  limit: number;
  pages: number;
}
type ReviewEntity = TeacherEntity & { blockName: string; teacherName: string; teacherEmail: string };
type Tab = 'revision' | 'profesores' | 'clases' | 'bloques' | 'servidor' | 'configuracion' | 'auditoria';

/** v0.26.1: refresco automático de la pestaña «Servidor» (cada 6 s mientras esté abierta). */
const SERVER_POLL_MS = 6_000;
const DAY_LABELS: [number, string][] = [
  [1, 'Lun'],
  [2, 'Mar'],
  [3, 'Mié'],
  [4, 'Jue'],
  [5, 'Vie'],
  [6, 'Sáb'],
  [0, 'Dom']
];
const DAY_NAMES: Record<number, string> = {
  0: 'Domingo',
  1: 'Lunes',
  2: 'Martes',
  3: 'Miércoles',
  4: 'Jueves',
  5: 'Viernes',
  6: 'Sábado'
};
const AUDIT_ACTION_LABELS: Record<string, string> = {
  'ficha.crear': 'Ficha creada',
  'ficha.publicar': 'Ficha publicada',
  'ficha.borrar': 'Ficha borrada',
  'ficha.aprobar': 'Ficha aprobada',
  'ficha.devolver': 'Ficha devuelta',
  'bloque.crear': 'Bloque creado',
  'bloque.borrar': 'Bloque borrado',
  'bloque.grados': 'Grados de bloque',
  'profesor.invitar': 'Profesor invitado',
  'profesor.suspender': 'Profesor suspendido',
  'profesor.reactivar': 'Profesor reactivado',
  'profesor.reiniciar_clave': 'Contraseña reiniciada',
  'clase.transferir': 'Clase transferida',
  'config.mantenimiento': 'Modo mantenimiento',
  'config.depuracion': 'Modo de depuración',
  'config.horario': 'Horario escolar',
  'backup.descargar': 'Backup descargado'
};
const AUDIT_GROUP_OPTIONS: [string, string][] = [
  ['', 'Todas las acciones'],
  ['ficha', 'Fichas (todas)'],
  ['bloque', 'Bloques (todos)'],
  ['profesor', 'Profesores (todos)'],
  ['clase', 'Clases (transferencias)'],
  ['config', 'Configuración (cambios)'],
  ['backup', 'Backups descargados']
];

const state: {
  admin: Admin | null;
  tab: Tab;
  review: ReviewEntity[];
  teachers: TeacherRow[];
  classes: ClassRow[];
  blocks: BlockRow[];
  openId: number | null;
  server: ServerMonitor | null;
  serverError: string;
  settings: AdminSettings | null;
  audit: AuditPage | null;
  auditFilter: { action: string; teacherId: string; page: number };
} = {
  admin: null,
  tab: 'revision',
  review: [],
  teachers: [],
  classes: [],
  blocks: [],
  openId: null,
  server: null,
  serverError: '',
  settings: null,
  audit: null,
  auditFilter: { action: '', teacherId: '', page: 1 }
};

const app = document.getElementById('app')!;
let serverTimer: ReturnType<typeof setInterval> | null = null;
let serverHost: HTMLElement | null = null;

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
function dateTimeText(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('es-PE', { day: '2-digit', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
}
function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
function formatUptime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const d = Math.floor(s / 86400);
  const hr = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (d > 0) return `${d}d ${hr}h ${m}m`;
  if (hr > 0) return `${hr}h ${m}m ${rem}s`;
  if (m > 0) return `${m}m ${rem}s`;
  return `${rem}s`;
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

async function loadServerMonitor(paintOnly = false): Promise<void> {
  try {
    state.server = await api<ServerMonitor>('/api/admin/server');
    state.serverError = '';
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      state.admin = null;
      syncServerPoll();
      render();
      return;
    }
    state.serverError = errMsg(err);
  }
  if (paintOnly && state.tab === 'servidor' && serverHost && serverHost.isConnected) {
    paintServerMonitor(serverHost);
  }
}

async function loadSettingsTab(): Promise<void> {
  state.settings = await api<AdminSettings>('/api/admin/settings');
}

async function loadAuditTab(): Promise<void> {
  const qs = new URLSearchParams();
  qs.set('page', String(state.auditFilter.page));
  qs.set('limit', '25');
  if (state.auditFilter.action) qs.set('action', state.auditFilter.action);
  if (state.auditFilter.teacherId) qs.set('teacherId', state.auditFilter.teacherId);
  state.audit = await api<AuditPage>(`/api/admin/audit?${qs.toString()}`);
}

function syncServerPoll(): void {
  const shouldPoll = Boolean(state.admin) && state.tab === 'servidor' && document.visibilityState !== 'hidden';
  if (!shouldPoll && serverTimer) {
    clearInterval(serverTimer);
    serverTimer = null;
  } else if (shouldPoll && !serverTimer) {
    serverTimer = setInterval(() => void loadServerMonitor(true), SERVER_POLL_MS);
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    syncServerPoll();
    if (state.admin && state.tab === 'servidor' && document.visibilityState !== 'hidden') {
      void loadServerMonitor(true);
    }
  });
}

async function switchTab(next: Tab): Promise<void> {
  state.tab = next;
  syncServerPoll();
  render();
  try {
    if (next === 'servidor') {
      await loadServerMonitor(false);
      render();
    } else if (next === 'configuracion') {
      await loadSettingsTab();
      render();
    } else if (next === 'auditoria') {
      await loadAuditTab();
      render();
    }
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) state.admin = null;
    render();
  }
}

async function refresh(): Promise<void> {
  try {
    await loadAll();
    if (state.tab === 'servidor') await loadServerMonitor(false);
    else if (state.tab === 'configuracion') await loadSettingsTab();
    else if (state.tab === 'auditoria') await loadAuditTab();
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) state.admin = null;
  }
  syncServerPoll();
  render();
}

// ───────────────────────────── Vistas ─────────────────────────────
function render(): void {
  syncServerPoll();
  serverHost = null;
  app.replaceChildren();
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
      syncServerPoll();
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
    ['bloques', 'Bloques por grado'],
    ['servidor', 'Servidor'],
    ['configuracion', 'Configuración'],
    ['auditoria', 'Auditoría']
  ];
  for (const [t, label] of labels) {
    tabs.appendChild(btn(label, () => void switchTab(t), `t-tab${state.tab === t ? ' active' : ''}`));
  }
  main.appendChild(tabs);
  const body = h('div');
  main.appendChild(body);
  if (state.tab === 'revision') renderReview(body);
  else if (state.tab === 'profesores') renderTeachers(body);
  else if (state.tab === 'clases') renderClasses(body);
  else if (state.tab === 'bloques') renderBlocks(body);
  else if (state.tab === 'servidor') renderServer(body);
  else if (state.tab === 'configuracion') renderSettings(body);
  else renderAudit(body);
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
      btn(
        p.suspended_at ? 'Reactivar' : 'Suspender',
        async () => {
          const on = !p.suspended_at;
          if (on && !window.confirm(`¿Suspender a ${p.name}? No podrá entrar al panel; sus alumnos siguen jugando.`)) return;
          await api(`/api/admin/teachers/${p.id}/suspend`, { suspended: on });
          await refresh();
        },
        `t-btn small${p.suspended_at ? '' : ' danger'}`
      )
    );
    row.appendChild(
      btn(
        'Reiniciar contraseña',
        async () => {
          if (!window.confirm(`¿Darle a ${p.name} una contraseña temporal nueva? Se cierran sus sesiones abiertas.`)) return;
          const r = await api<{ password: string }>(`/api/admin/teachers/${p.id}/reset-password`, {});
          await refresh();
          showPassword(p.name, r.password);
        },
        't-btn small'
      )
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
    h(
      'p',
      't-muted',
      'Transferir mueve la clase completa (alumnos, partidas, respuestas y progreso) a otro profesor. Los bloques del Códice que solo usa esta clase pasan al nuevo profesor; los que el anterior usa también en otras clases se copian.'
    )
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
      btn(
        'Transferir',
        async () => {
          msg.textContent = '';
          try {
            await api(`/api/admin/classes/${c.id}/transfer`, { teacherId: Number(sel.value) });
            close();
            await refresh();
          } catch (err) {
            msg.textContent = errMsg(err);
          }
        },
        't-btn primary'
      )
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
    h(
      'p',
      't-muted',
      'Marca los grados que pueden ver cada bloque. Un grado sin marcar no lo recibe en el juego aunque el profesor lo active en su clase. Las clases sin grado lo reciben siempre.'
    )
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

// ── v0.26.1: Monitor del servidor (Oracle) ──
function statCard(title: string, value: string, subtitle = ''): HTMLElement {
  const c = h('div', 't-stat');
  c.appendChild(h('span', 't-muted', title));
  c.appendChild(h('b', '', value));
  if (subtitle) c.appendChild(h('div', 't-muted', subtitle));
  return c;
}

function progressBar(ratio: number, color: string): HTMLElement {
  const bar = h('div', 't-bar');
  const fill = h('div');
  fill.style.width = `${Math.max(0, Math.min(100, Math.round(ratio * 100)))}%`;
  fill.style.background = color;
  bar.appendChild(fill);
  return bar;
}

function renderServer(body: HTMLElement): void {
  const host = h('div');
  serverHost = host;
  body.appendChild(host);
  if (!state.server && !state.serverError) {
    host.appendChild(h('p', 't-muted', 'Consultando métricas del servidor…'));
    void loadServerMonitor(true);
    return;
  }
  paintServerMonitor(host);
}

function paintServerMonitor(host: HTMLElement): void {
  host.replaceChildren();
  const head = h('div', 't-row');
  head.style.justifyContent = 'space-between';
  head.style.marginBottom = '12px';
  head.appendChild(
    h(
      'span',
      't-muted',
      state.server
        ? `Se actualiza solo cada ${SERVER_POLL_MS / 1000} s mientras esta pestaña está abierta · última lectura: ${dateTimeText(state.server.now)}`
        : 'Sin lectura reciente.'
    )
  );
  host.appendChild(head);

  if (state.serverError) {
    host.appendChild(h('div', 't-warn error', state.serverError));
  }
  const s = state.server;
  if (!s) return;

  const g = s.game;
  const stats = h('div', 't-stats');
  stats.appendChild(statCard('Ping a Postgres', `${s.db.pingMs} ms`, 'SELECT 1'));
  stats.appendChild(
    statCard('Salas activas', g ? String(g.rooms) : '—', g ? `${g.matches}/${g.limits.matches} partidas en curso` : 'Servidor de partidas apagado')
  );
  stats.appendChild(
    statCard('Jugadores conectados', g ? `${g.players}/${g.limits.players}` : '—', g ? `${g.sockets} conexiones WebSocket` : '')
  );
  stats.appendChild(statCard('Tiempo encendido', formatUptime(s.uptimeSec), `Sistema: ${formatUptime(s.osUptimeSec)}`));
  stats.appendChild(statCard('Versión', `v${s.version}`, `${s.nodeVersion} · ${s.platform}`));
  stats.appendChild(
    statCard(
      'CPU',
      `${s.cpu.cores} núcleo${s.cpu.cores === 1 ? '' : 's'}`,
      `Carga 1/5/15m: ${s.cpu.loadAvg.map((v) => v.toFixed(2)).join(' · ')}`
    )
  );
  host.appendChild(stats);

  const grid = h('div', 't-grid-2');

  // Memoria RAM (proceso y sistema)
  const memCard = h('div', 't-section');
  memCard.appendChild(h('h3', '', 'Memoria RAM'));
  const sysPct = s.memory.system.total > 0 ? s.memory.system.used / s.memory.system.total : 0;
  memCard.appendChild(
    h(
      'div',
      't-muted',
      `Sistema: ${formatBytes(s.memory.system.used)} usados de ${formatBytes(s.memory.system.total)} (${Math.round(sysPct * 100)} %, libre ${formatBytes(s.memory.system.free)})`
    )
  );
  const sysBar = progressBar(sysPct, sysPct > 0.85 ? '#ef4444' : sysPct > 0.7 ? '#f59e0b' : '#22c55e');
  sysBar.style.margin = '6px 0 12px';
  memCard.appendChild(sysBar);

  const memTable = h('table', 't-table');
  const memRows: [string, string][] = [
    ['Proceso Node (RSS)', formatBytes(s.memory.process.rss)],
    ['Heap JS usado / reservado', `${formatBytes(s.memory.process.heapUsed)} / ${formatBytes(s.memory.process.heapTotal)}`],
    ['Buffers externos (C++/red)', formatBytes(s.memory.process.external)]
  ];
  for (const [k, v] of memRows) {
    const tr = h('tr');
    tr.appendChild(h('th', '', k));
    tr.appendChild(h('td', 'num', v));
    memTable.appendChild(tr);
  }
  memCard.appendChild(memTable);
  grid.appendChild(memCard);

  // Rendimiento del bucle de partidas y red
  const gameCard = h('div', 't-section');
  gameCard.appendChild(h('h3', '', 'Simulación y red'));
  if (!g) {
    gameCard.appendChild(h('p', 't-muted', 'El servidor de partidas no está activo en este proceso.'));
  } else {
    const gameTable = h('table', 't-table');
    const pingText = g.ping ? `mediana ${g.ping.p50} ms · p95 ${g.ping.p95} ms · máx ${g.ping.max} ms (${g.ping.n})` : 'Sin jugadores midiendo ping';
    const gameRows: [string, string][] = [
      ['Último bucle global', `${g.lastTickMs} ms`],
      ['Tick por partida (prom. / pico)', `${g.matchTickMs.avg} ms / ${g.matchTickMs.worst} ms (presupuesto ${g.limits.tickBudgetMs} ms)`],
      ['Tamaño medio por foto', g.snapshotBytes ? formatBytes(g.snapshotBytes) : '—'],
      ['Ping de jugadores (RTT)', pingText]
    ];
    for (const [k, v] of gameRows) {
      const tr = h('tr');
      tr.appendChild(h('th', '', k));
      tr.appendChild(h('td', 'num', v));
      gameTable.appendChild(tr);
    }
    gameCard.appendChild(gameTable);
  }
  grid.appendChild(gameCard);
  host.appendChild(grid);
}

// ── v0.26.1: Configuración (mantenimiento, depuración en horario escolar y backup) ──
function renderSettings(body: HTMLElement): void {
  const s = state.settings;
  if (!s) {
    body.appendChild(h('p', 't-muted', 'Cargando configuración…'));
    void loadSettingsTab().then(() => render());
    return;
  }

  // 1. Modo mantenimiento
  const maintSec = h('div', 't-section');
  const maintHead = h('div', 't-row');
  maintHead.style.justifyContent = 'space-between';
  maintHead.appendChild(h('h3', '', 'Modo mantenimiento'));
  maintHead.appendChild(
    h(
      'span',
      `t-badge ${s.maintenance.enabled ? 'warn' : 'good'}`,
      s.maintenance.enabled ? '🟠 En mantenimiento (bloquea partidas nuevas)' : '🟢 Abierto a partidas nuevas'
    )
  );
  maintSec.appendChild(maintHead);
  maintSec.appendChild(
    h(
      'p',
      't-muted',
      'Cuando está activo, nadie puede crear ni unirse a salas nuevas ni arrancar una partida nueva. Las partidas que ya están en curso terminan con normalidad.'
    )
  );

  const maintCheckLabel = h('label', 't-check');
  const maintCheck = input('checkbox');
  maintCheck.checked = s.maintenance.enabled;
  maintCheckLabel.appendChild(maintCheck);
  maintCheckLabel.appendChild(h('span', '', 'Bloquear partidas nuevas (modo mantenimiento)'));
  maintCheckLabel.style.marginBottom = '10px';
  maintSec.appendChild(maintCheckLabel);

  const maintMsgInput = input(
    'text',
    'El servidor está en mantenimiento. Las partidas nuevas vuelven en unos minutos.',
    s.maintenance.message
  );
  maintMsgInput.maxLength = 240;
  maintMsgInput.className = 't-input';
  maintSec.appendChild(field('Mensaje que ven los jugadores al intentar crear o unirse', maintMsgInput));

  const maintStatus = h('div', 't-msg');
  const maintRow = h('div', 't-row');
  const saveMaintBtn = btn(
    'Guardar mantenimiento',
    async () => {
      maintStatus.textContent = '';
      maintStatus.className = 't-msg';
      saveMaintBtn.disabled = true;
      try {
        state.settings = await api<AdminSettings>(
          '/api/admin/settings',
          { maintenance: { enabled: maintCheck.checked, message: maintMsgInput.value } },
          'PUT'
        );
        render();
      } catch (err) {
        maintStatus.textContent = errMsg(err);
        saveMaintBtn.disabled = false;
      }
    },
    't-btn primary'
  );
  maintRow.appendChild(saveMaintBtn);
  if (s.updatedAt.maintenance) {
    maintRow.appendChild(h('span', 't-muted', `Último cambio: ${dateTimeText(s.updatedAt.maintenance)}`));
  }
  maintSec.appendChild(maintRow);
  maintSec.appendChild(maintStatus);
  body.appendChild(maintSec);

  // 2. Depuración en horario escolar
  const dbgSec = h('div', 't-section');
  const dbgHead = h('div', 't-row');
  dbgHead.style.justifyContent = 'space-between';
  dbgHead.appendChild(h('h3', '', 'Depuración en horario escolar'));
  dbgHead.appendChild(
    h(
      'span',
      `t-badge ${s.status.effectiveDebug ? 'warn' : 'good'}`,
      s.status.effectiveDebug ? '⚙ Depuración activa ahora' : '🔒 Depuración apagada ahora'
    )
  );
  dbgSec.appendChild(dbgHead);

  if (!s.status.masterDebug) {
    dbgSec.appendChild(
      h(
        'div',
        't-warn',
        'El interruptor maestro GAME_DEBUG no está encendido en las variables del servidor: sin GAME_DEBUG=1 nunca hay depuración, aunque aquí se cambie el ajuste.'
      )
    );
  } else {
    const dayName = DAY_NAMES[s.status.limaTime.day] ?? '';
    dbgSec.appendChild(
      h(
        'p',
        't-muted',
        `Interruptor maestro GAME_DEBUG=1 activo · Hora actual en Lima (America/Lima): ${dayName} ${s.status.limaTime.hhmm} (${s.status.inSchoolHours ? 'dentro del horario escolar' : 'fuera del horario escolar'}). El cambio aplica al instante sin reiniciar.`
      )
    );
  }

  const modeSelect = h('select', 't-input');
  const modes: [DebugMode, string][] = [
    ['on', 'Encendida (siempre que GAME_DEBUG=1 esté activo)'],
    ['school_off', 'Apagada en horario escolar (hora de Lima)'],
    ['off', 'Apagada siempre']
  ];
  for (const [val, label] of modes) {
    const opt = h('option', '', label);
    opt.value = val;
    opt.selected = s.debug.mode === val;
    modeSelect.appendChild(opt);
  }
  dbgSec.appendChild(field('Modo de depuración', modeSelect));

  dbgSec.appendChild(h('div', 't-muted', 'Días del horario escolar (America/Lima):'));
  const daysWrap = h('div', 't-days-row');
  const dayBoxes = new Map<number, HTMLInputElement>();
  for (const [dayNum, dayLabel] of DAY_LABELS) {
    const chip = h('label', 't-day-chip');
    const box = input('checkbox');
    box.checked = s.debug.schedule.days.includes(dayNum);
    dayBoxes.set(dayNum, box);
    chip.appendChild(box);
    chip.appendChild(h('span', '', dayLabel));
    daysWrap.appendChild(chip);
  }
  dbgSec.appendChild(daysWrap);

  const hoursRow = h('div', 't-row');
  const startInput = input('time', '', s.debug.schedule.start);
  startInput.className = 't-input';
  const endInput = input('time', '', s.debug.schedule.end);
  endInput.className = 't-input';
  hoursRow.appendChild(field('Hora de inicio', startInput));
  hoursRow.appendChild(field('Hora de fin', endInput));
  dbgSec.appendChild(hoursRow);

  const dbgStatus = h('div', 't-msg');
  const dbgActions = h('div', 't-row');
  const saveDbgBtn = btn(
    'Guardar depuración',
    async () => {
      dbgStatus.textContent = '';
      dbgStatus.className = 't-msg';
      saveDbgBtn.disabled = true;
      const days = [...dayBoxes.entries()]
        .filter(([, box]) => box.checked)
        .map(([d]) => d)
        .sort((a, b) => a - b);
      try {
        state.settings = await api<AdminSettings>(
          '/api/admin/settings',
          {
            debug: {
              mode: modeSelect.value as DebugMode,
              schedule: { days, start: startInput.value, end: endInput.value }
            }
          },
          'PUT'
        );
        render();
      } catch (err) {
        dbgStatus.textContent = errMsg(err);
        saveDbgBtn.disabled = false;
      }
    },
    't-btn primary'
  );
  dbgActions.appendChild(saveDbgBtn);
  dbgActions.appendChild(
    btn('Horario por defecto (Lun–Vie 07:30–15:30)', () => {
      for (const [d, box] of dayBoxes) box.checked = d >= 1 && d <= 5;
      startInput.value = '07:30';
      endInput.value = '15:30';
    })
  );
  if (s.updatedAt.debug) {
    dbgActions.appendChild(h('span', 't-muted', `Último cambio: ${dateTimeText(s.updatedAt.debug)}`));
  }
  dbgSec.appendChild(dbgActions);
  dbgSec.appendChild(dbgStatus);
  body.appendChild(dbgSec);

  // 3. Backup manual de la base de datos
  const bakSec = h('div', 't-section');
  bakSec.appendChild(h('h3', '', 'Backup manual de la base de datos'));
  bakSec.appendChild(
    h(
      'p',
      't-muted',
      'Descarga una copia consistente de todas las tablas (.json) en streaming dentro de una transacción de solo lectura, sin detener las partidas en curso. Límite: 1 descarga por minuto.'
    )
  );
  const bakMsg = h('div', 't-msg');
  const bakBtn = btn(
    '⬇ Descargar backup (.json)',
    async () => {
      bakMsg.textContent = '';
      bakMsg.className = 't-msg';
      bakBtn.disabled = true;
      bakBtn.textContent = 'Descargando…';
      try {
        const res = await fetch('/api/admin/backup', { credentials: 'same-origin' });
        if (!res.ok) {
          let errText = `Error ${res.status}`;
          try {
            const data = (await res.json()) as { error?: string };
            if (data?.error) errText = data.error;
          } catch {
            /* respuesta sin JSON */
          }
          throw new ApiError(res.status, errText);
        }
        const disp = res.headers.get('content-disposition') ?? '';
        const m = /filename="([^"]+)"/.exec(disp);
        const filename = m?.[1] ?? `gdc-backup-${new Date().toISOString().slice(0, 10)}.json`;
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = h('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        bakMsg.className = 't-msg t-ok';
        bakMsg.textContent = `✅ Backup descargado (${filename}, ${formatBytes(blob.size)}).`;
      } catch (err) {
        bakMsg.className = 't-msg';
        bakMsg.textContent = errMsg(err);
      } finally {
        bakBtn.disabled = false;
        bakBtn.textContent = '⬇ Descargar backup (.json)';
      }
    },
    't-btn primary'
  );
  bakSec.appendChild(bakBtn);
  bakSec.appendChild(bakMsg);
  body.appendChild(bakSec);
}

// ── v0.26.1: Registro de auditoría ──
function formatAuditDetail(entry: AuditEntry): string {
  const d = entry.details ?? {};
  const strOf = (k: string) => (typeof d[k] === 'string' && d[k] ? (d[k] as string) : '');
  const numOf = (k: string) => (typeof d[k] === 'number' ? (d[k] as number) : null);

  switch (entry.action) {
    case 'ficha.crear':
    case 'ficha.publicar':
    case 'ficha.borrar': {
      const sym = strOf('symbol');
      const nm = strOf('name') || (entry.target_id ? `#${entry.target_id}` : '');
      const blk = strOf('blockName');
      const st = strOf('status');
      return [`${sym ? `${sym} ` : ''}${nm}`, blk ? `bloque «${blk}»` : '', st ? `estado: ${st}` : ''].filter(Boolean).join(' · ');
    }
    case 'ficha.aprobar':
    case 'ficha.devolver': {
      const sym = strOf('symbol');
      const nm = strOf('name') || (entry.target_id ? `#${entry.target_id}` : '');
      const blk = strOf('blockName');
      const note = strOf('note');
      return [`${sym ? `${sym} ` : ''}${nm}`, blk ? `bloque «${blk}»` : '', note ? `nota: «${note}»` : ''].filter(Boolean).join(' · ');
    }
    case 'bloque.crear':
    case 'bloque.borrar':
      return strOf('name') ? `«${strOf('name')}»` : entry.target_id ? `Bloque #${entry.target_id}` : '—';
    case 'bloque.grados': {
      const nm = strOf('name') || (entry.target_id ? `#${entry.target_id}` : '');
      const off = Array.isArray(d.off) ? (d.off as string[]).join(', ') : '';
      return `«${nm}» · grados apagados: ${off || 'ninguno (todos activos)'}`;
    }
    case 'profesor.invitar':
    case 'profesor.suspender':
    case 'profesor.reactivar':
    case 'profesor.reiniciar_clave': {
      const nm = strOf('name');
      const em = strOf('email');
      return [nm, em ? `(${em})` : ''].filter(Boolean).join(' ') || (entry.target_id ? `Profesor #${entry.target_id}` : '—');
    }
    case 'clase.transferir': {
      const nm = strOf('name');
      const code = strOf('code');
      const from = strOf('fromTeacherName') || `#${numOf('fromTeacherId') ?? '?'}`;
      const to = strOf('toTeacherName') || `#${numOf('toTeacherId') ?? '?'}`;
      const moved = numOf('movedBlocks') ?? 0;
      const copied = numOf('copiedBlocks') ?? 0;
      return `«${nm}» (${code}) · de ${from} a ${to} · bloques: ${moved} movidos, ${copied} copiados`;
    }
    case 'config.mantenimiento': {
      const next = (d.next as { enabled?: boolean; message?: string } | undefined) ?? {};
      return `${next.enabled ? 'Activado' : 'Desactivado'}${next.message ? ` · mensaje: «${next.message}»` : ''}`;
    }
    case 'config.depuracion': {
      const label = (m: unknown) => (m === 'on' ? 'encendida' : m === 'off' ? 'apagada' : m === 'school_off' ? 'apagada en horario escolar' : String(m ?? ''));
      return `${label(d.prevMode)} → ${label(d.mode)}`;
    }
    case 'config.horario': {
      const next = (d.next as { days?: number[]; start?: string; end?: string } | undefined) ?? {};
      const days = Array.isArray(next.days) ? next.days.map((n) => DAY_LABELS.find(([k]) => k === n)?.[1] ?? String(n)).join(', ') : '';
      return `${days || 'sin días'} · ${next.start ?? ''} a ${next.end ?? ''} (America/Lima)`;
    }
    case 'backup.descargar': {
      const fn = strOf('filename');
      const rows = numOf('rows');
      const bytes = numOf('bytes');
      return [fn, rows !== null ? `${rows} filas` : '', bytes !== null ? formatBytes(bytes) : ''].filter(Boolean).join(' · ');
    }
    default:
      return entry.target_kind ? `${entry.target_kind}${entry.target_id ? ` #${entry.target_id}` : ''}` : '—';
  }
}

function actorText(entry: AuditEntry): string {
  const prefix = entry.actor_kind === 'admin' ? 'Admin' : entry.actor_kind === 'teacher' ? 'Prof.' : 'Sistema';
  if (entry.actor_name) return `${prefix}: ${entry.actor_name}`;
  if (entry.actor_id) return `${prefix} #${entry.actor_id}`;
  return prefix;
}

function renderAudit(body: HTMLElement): void {
  const filters = h('div', 't-row');
  filters.style.marginBottom = '12px';

  const actSel = h('select', 't-input');
  for (const [val, label] of AUDIT_GROUP_OPTIONS) {
    const opt = h('option', '', label);
    opt.value = val;
    opt.selected = state.auditFilter.action === val;
    actSel.appendChild(opt);
  }
  const exactGroup = h('optgroup');
  exactGroup.label = 'Acción específica';
  for (const [code, label] of Object.entries(AUDIT_ACTION_LABELS)) {
    const opt = h('option', '', label);
    opt.value = code;
    opt.selected = state.auditFilter.action === code;
    exactGroup.appendChild(opt);
  }
  actSel.appendChild(exactGroup);
  actSel.addEventListener('change', () => {
    state.auditFilter.action = actSel.value;
    state.auditFilter.page = 1;
    void loadAuditTab().then(() => render());
  });
  filters.appendChild(actSel);

  const teacherSel = h('select', 't-input');
  const allOpt = h('option', '', 'Todos los profesores');
  allOpt.value = '';
  teacherSel.appendChild(allOpt);
  for (const p of state.teachers) {
    const opt = h('option', '', `${p.name} (${p.email})`);
    opt.value = String(p.id);
    opt.selected = state.auditFilter.teacherId === String(p.id);
    teacherSel.appendChild(opt);
  }
  teacherSel.addEventListener('change', () => {
    state.auditFilter.teacherId = teacherSel.value;
    state.auditFilter.page = 1;
    void loadAuditTab().then(() => render());
  });
  filters.appendChild(teacherSel);

  if (state.auditFilter.action || state.auditFilter.teacherId) {
    filters.appendChild(
      btn(
        'Limpiar filtros',
        () => {
          state.auditFilter = { action: '', teacherId: '', page: 1 };
          void loadAuditTab().then(() => render());
        },
        't-btn small'
      )
    );
  }
  body.appendChild(filters);

  if (!state.audit) {
    body.appendChild(h('p', 't-muted', 'Cargando registro de auditoría…'));
    void loadAuditTab().then(() => render());
    return;
  }

  if (state.audit.entries.length === 0) {
    body.appendChild(h('div', 't-help', 'No hay registros de auditoría para estos filtros.'));
    return;
  }

  const t = h('table', 't-table');
  const hr = h('tr');
  for (const x of ['Fecha', 'Quién', 'Acción', 'Detalle']) hr.appendChild(h('th', '', x));
  t.appendChild(hr);
  for (const e of state.audit.entries) {
    const tr = h('tr');
    tr.appendChild(h('td', 't-muted', dateTimeText(e.created_at)));
    tr.appendChild(h('td', '', actorText(e)));
    const actTd = h('td');
    actTd.appendChild(h('span', 't-badge', AUDIT_ACTION_LABELS[e.action] ?? e.action));
    tr.appendChild(actTd);
    tr.appendChild(h('td', '', formatAuditDetail(e)));
    t.appendChild(tr);
  }
  body.appendChild(t);

  const pager = h('div', 't-pager');
  const curPage = state.audit.page;
  const maxPages = state.audit.pages;
  pager.appendChild(
    h('span', 't-muted', `Página ${curPage} de ${maxPages} · ${state.audit.total} registro${state.audit.total === 1 ? '' : 's'}`)
  );
  const nav = h('div', 't-row');
  const prevBtn = btn(
    '← Anterior',
    () => {
      if (state.auditFilter.page > 1) {
        state.auditFilter.page--;
        void loadAuditTab().then(() => render());
      }
    },
    't-btn small'
  );
  prevBtn.disabled = curPage <= 1;
  const nextBtn = btn(
    'Siguiente →',
    () => {
      if (state.auditFilter.page < maxPages) {
        state.auditFilter.page++;
        void loadAuditTab().then(() => render());
      }
    },
    't-btn small'
  );
  nextBtn.disabled = curPage >= maxPages;
  nav.appendChild(prevBtn);
  nav.appendChild(nextBtn);
  pager.appendChild(nav);
  body.appendChild(pager);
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
