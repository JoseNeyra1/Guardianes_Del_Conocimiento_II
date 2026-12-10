import { HIST_BLOCKS, HIST_TOPICS, TOPIC_BY_ID, formatYear } from '../data/history';
import { ApiError, api } from '../game/session';
import { CODEX_ENTITIES } from '../data/codexEntities';
import {
  KPI_RULES,
  classKpis,
  className,
  durationText,
  kpiCsv,
  type ClassKpis,
  type KpiEvent,
  type KpiStudent,
  type Light,
  type LightRow,
  type MasteryState,
  type StudentKpis
} from './kpis';
import { describeQuestion, templatesForTopic, type CustomQuestion, type QuestionKind, type QuestionPool } from '../rules/questionGen';

/**
 * PANEL DEL PROFESOR (v0.5.0) — /profesor
 * Cuenta con correo y contraseña; clases con código; temas avanzados; resultados por alumno,
 * estadísticas por tema, preguntas más falladas, exportar a Excel (CSV) y editor de preguntas.
 * Todo el texto que viene de la base de datos se pinta con textContent (nunca innerHTML).
 */

// ───────────────────────────── Tipos de la API ─────────────────────────────
interface Teacher {
  id: number;
  name: string;
  email: string;
}
interface ClassRow {
  id: number;
  name: string;
  code: string;
  topics: number[];
  students: number;
}
interface StudentRow {
  id: number;
  name: string;
  last_seen: string;
  pin_reset: boolean;
  answered: number;
  correct: number;
  runs: number;
  max_floor: number;
  victories: number;
}
interface TopicStat {
  topic: number;
  answered: number;
  correct: number;
}
interface Report {
  class: ClassRow;
  students: StudentRow[];
  topics: TopicStat[];
  missed: { question_id: string; topic: number; answered: number; wrong: number }[];
  byStudentTopic: (TopicStat & { student_id: number })[];
  pool: QuestionPool;
}

/** v0.25.1: «Estadísticas» (aciertos de preguntas) pasa a «Resumen» (KPIs) y se suma la matriz de dominio. */
type Tab = 'resumen' | 'alumnos' | 'matriz' | 'temas' | 'preguntas';

interface KpiPayload {
  students: KpiStudent[];
  events: KpiEvent[];
  days: number;
  truncated: boolean;
}

const state: {
  teacher: Teacher | null;
  classes: ClassRow[];
  classId: number | null;
  tab: Tab;
  report: Report | null;
  questionTopic: number;
  /** v0.25.1: la telemetría de la clase y su resumen. */
  kpiRaw: KpiPayload | null;
  kpis: ClassKpis | null;
  inactiveDays: number;
} = {
  teacher: null,
  classes: [],
  classId: null,
  tab: 'resumen',
  report: null,
  questionTopic: 1,
  kpiRaw: null,
  kpis: null,
  inactiveDays: KPI_RULES.inactiveDays
};

const app = document.getElementById('app')!;

// ───────────────────────────── Utilidades DOM ─────────────────────────────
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

const pct = (correct: number, answered: number) => (answered === 0 ? null : Math.round((correct / answered) * 100));

function pctNode(correct: number, answered: number): HTMLElement {
  const p = pct(correct, answered);
  if (p === null) return h('span', 't-muted', '—');
  return h('span', `t-pct ${p >= 70 ? 'good' : p >= 50 ? 'mid' : 'bad'}`, `${p}%`);
}

function bar(correct: number, answered: number): HTMLElement {
  const p = pct(correct, answered) ?? 0;
  const b = h('div', 't-bar');
  const fill = h('div');
  fill.style.width = `${p}%`;
  fill.style.background = p >= 70 ? '#22c55e' : p >= 50 ? '#eab308' : '#ef4444';
  b.appendChild(fill);
  return b;
}

function dateText(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString('es-PE', { day: '2-digit', month: 'short' }) + ' ' + d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
}

function topicLabel(id: number): string {
  const t = TOPIC_BY_ID[id];
  return t ? `${id}. ${t.title}` : `Tema ${id}`;
}

function errMsg(err: unknown): string {
  return err instanceof ApiError ? err.message : 'No se pudo conectar con el servidor.';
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

// ───────────────────────────── Carga de datos ─────────────────────────────
async function loadClasses(): Promise<void> {
  const r = await api<{ classes: ClassRow[] }>('/api/teacher/classes');
  state.classes = r.classes;
  if (state.classId && !state.classes.some((c) => c.id === state.classId)) state.classId = null;
  if (!state.classId && state.classes.length > 0) state.classId = state.classes[0].id;
}

async function loadReport(): Promise<void> {
  if (!state.classId) {
    state.report = null;
    state.kpiRaw = null;
    state.kpis = null;
    return;
  }
  const [report, raw] = await Promise.all([
    api<Report>(`/api/teacher/classes/${state.classId}/report`),
    api<KpiPayload>(`/api/teacher/classes/${state.classId}/kpis`)
  ]);
  state.report = report;
  state.kpiRaw = raw;
  recomputeKpis();
}

function recomputeKpis(): void {
  const raw = state.kpiRaw;
  state.kpis = raw ? classKpis(raw.students, raw.events, Date.now(), state.inactiveDays) : null;
}

async function refreshAll(): Promise<void> {
  await loadClasses();
  await loadReport();
  render();
}

// ───────────────────────────── Vistas ─────────────────────────────
function render(): void {
  app.innerHTML = '';
  const wrap = h('div', 't-wrap');
  app.appendChild(wrap);
  if (!state.teacher) {
    renderAuth(wrap);
    return;
  }
  const top = h('div', 't-top');
  const brand = h('div', 't-brand', 'Panel del Profesor');
  brand.appendChild(h('small', '', `Guardianes del Conocimiento II · ${state.teacher.name} (${state.teacher.email})`));
  top.appendChild(brand);
  const right = h('div', 't-row');
  const play = h('a', 't-btn', '🎮 Abrir el juego');
  play.href = '/';
  play.target = '_blank';
  play.style.textDecoration = 'none';
  right.appendChild(play);
  right.appendChild(
    btn('Cerrar sesión', async () => {
      await api('/api/teacher/logout', {});
      state.teacher = null;
      render();
    })
  );
  top.appendChild(right);
  wrap.appendChild(top);

  const layout = h('div', 't-layout');
  layout.appendChild(renderSidebar());
  const main = h('div', 't-card');
  layout.appendChild(main);
  wrap.appendChild(layout);

  if (!state.report) {
    main.appendChild(h('h2', '', 'Bienvenido/a'));
    const help = h('div', 't-help');
    help.textContent =
      'Crea tu primera clase a la izquierda. El panel te dará un código (por ejemplo HIST-4K7P): tus alumnos lo escriben en el juego junto con su nombre y un PIN de 4 números que eligen la primera vez.';
    main.appendChild(help);
    return;
  }
  renderClass(main, state.report);
}

function renderAuth(wrap: HTMLElement): void {
  const card = h('div', 't-card t-auth');
  card.appendChild(h('div', 't-brand', 'Panel del Profesor'));
  card.appendChild(h('p', 't-muted', 'Guardianes del Conocimiento II — Historia del Perú'));
  let mode: 'login' | 'register' = 'login';
  const tabs = h('div', 't-tabs');
  const body = h('div');
  card.appendChild(tabs);
  card.appendChild(body);

  const draw = () => {
    tabs.innerHTML = '';
    body.innerHTML = '';
    for (const [m, label] of [['login', 'Entrar'], ['register', 'Crear cuenta']] as const) {
      const t = btn(label, () => {
        mode = m;
        draw();
      }, `t-tab${mode === m ? ' active' : ''}`);
      tabs.appendChild(t);
    }
    const form = h('form');
    const name = input('text', 'Tu nombre');
    const email = input('email', 'correo@colegio.edu.pe');
    const pass = input('password', mode === 'register' ? 'Mínimo 8 caracteres' : 'Contraseña');
    if (mode === 'register') form.appendChild(field('Nombre', name));
    form.appendChild(field('Correo', email));
    form.appendChild(field('Contraseña', pass));
    const msg = h('div', 't-msg');
    form.appendChild(msg);
    const submit = h('button', 't-btn primary', mode === 'login' ? 'Entrar' : 'Crear cuenta');
    submit.type = 'submit';
    form.appendChild(submit);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      msg.textContent = '';
      submit.disabled = true;
      try {
        const r = await api<{ teacher: Teacher }>(
          mode === 'login' ? '/api/teacher/login' : '/api/teacher/register',
          mode === 'login'
            ? { email: email.value, password: pass.value }
            : { name: name.value, email: email.value, password: pass.value }
        );
        state.teacher = r.teacher;
        await refreshAll();
      } catch (err) {
        msg.textContent = errMsg(err);
        submit.disabled = false;
      }
    });
    body.appendChild(form);
    (mode === 'register' ? name : email).focus();
  };
  draw();
  wrap.appendChild(card);
}

function renderSidebar(): HTMLElement {
  const side = h('div', 't-card');
  side.appendChild(h('div', 't-block-title', 'Mis clases'));
  const list = h('div', 't-class-list');
  for (const c of state.classes) {
    const item = h('button', `t-class-item${c.id === state.classId ? ' active' : ''}`);
    item.type = 'button';
    item.appendChild(h('b', '', c.name));
    item.appendChild(h('span', 't-muted', `${c.code} · ${c.students} alumno${c.students === 1 ? '' : 's'}`));
    item.addEventListener('click', async () => {
      state.classId = c.id;
      await loadReport();
      render();
    });
    list.appendChild(item);
  }
  if (state.classes.length === 0) list.appendChild(h('div', 't-muted', 'Aún no tienes clases.'));
  side.appendChild(list);

  const form = h('form');
  const name = input('text', 'Ej. 3° A — Historia');
  name.className = 't-input';
  name.style.width = '100%';
  name.maxLength = 60;
  form.appendChild(name);
  const msg = h('div', 't-msg');
  const add = h('button', 't-btn primary', '+ Nueva clase');
  add.type = 'submit';
  add.style.marginTop = '6px';
  form.appendChild(add);
  form.appendChild(msg);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const r = await api<{ class: ClassRow }>('/api/teacher/classes', { name: name.value });
      state.classId = r.class.id;
      state.tab = 'temas';
      await refreshAll();
    } catch (err) {
      msg.textContent = errMsg(err);
    }
  });
  side.appendChild(form);
  return side;
}

function renderClass(main: HTMLElement, rep: Report): void {
  const head = h('div', 't-class-head');
  head.appendChild(h('h2', '', rep.class.name));
  const codeBox = h('div', 't-row');
  const code = h('span', 't-code', rep.class.code);
  codeBox.appendChild(h('span', 't-muted', 'Código para los alumnos:'));
  codeBox.appendChild(code);
  codeBox.appendChild(
    btn('Copiar', () => {
      void navigator.clipboard?.writeText(rep.class.code);
    }, 't-btn small')
  );
  head.appendChild(codeBox);
  main.appendChild(head);

  const actions = h('div', 't-row');
  actions.style.marginBottom = '10px';
  actions.appendChild(btn('📥 Reporte de KPIs (Excel)', () => exportKpis(rep)));
  actions.appendChild(
    btn('✏️ Renombrar', () => {
      const n = window.prompt('Nuevo nombre de la clase:', rep.class.name);
      if (!n) return;
      void api(`/api/teacher/classes/${rep.class.id}`, { name: n }, 'PATCH').then(refreshAll);
    })
  );
  actions.appendChild(
    btn('🗑️ Borrar clase', async () => {
      if (!window.confirm(`¿Borrar la clase «${rep.class.name}» con todos sus alumnos y resultados? No se puede deshacer.`)) return;
      await api(`/api/teacher/classes/${rep.class.id}`, undefined, 'DELETE');
      state.classId = null;
      await refreshAll();
    }, 't-btn danger')
  );
  actions.appendChild(btn('↻ Actualizar', () => void refreshAll()));
  main.appendChild(actions);

  const tabs = h('div', 't-tabs');
  const alertCount = state.kpis?.alerts.length ?? 0;
  const labels: [Tab, string][] = [
    ['resumen', alertCount ? `Resumen (⚠ ${alertCount})` : 'Resumen'],
    ['alumnos', `Alumnos (${rep.students.length})`],
    ['matriz', 'Matriz de dominio'],
    ['temas', `Temas avanzados (${rep.class.topics.length || 'todos'})`],
    ['preguntas', 'Preguntas']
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
  if (state.tab === 'resumen') renderSummary(body);
  else if (state.tab === 'alumnos') renderStudents(body, rep);
  else if (state.tab === 'matriz') renderMatrix(body);
  else if (state.tab === 'temas') renderTopics(body, rep);
  else renderQuestions(body, rep);
}

// ── Alumnos ──
function renderStudents(body: HTMLElement, rep: Report): void {
  if (rep.students.length === 0) {
    const help = h('div', 't-help');
    help.textContent = `Todavía no entró ningún alumno. Pídeles que abran el juego, elijan «Entrar con mi clase» y escriban el código ${rep.class.code}, su nombre y un PIN de 4 números.`;
    body.appendChild(help);
    return;
  }
  const table = h('table', 't-table');
  const head = h('tr');
  for (const [t, num] of [
    ['Alumno', false],
    ['Tiempo', true],
    ['Partidas', true],
    ['Piso máx.', true],
    ['Victorias', true],
    ['Salas sin errores', true],
    ['Perfil', false],
    ['Última conexión', false],
    ['', false]
  ] as const) {
    head.appendChild(h('th', num ? 'num' : '', t));
  }
  table.appendChild(head);
  for (const s of rep.students) {
    const tr = h('tr');
    const name = h('td');
    name.appendChild(h('b', '', s.name));
    if (s.pin_reset) name.appendChild(h('div', 't-muted', 'PIN reiniciado: elegirá uno nuevo al entrar'));
    tr.appendChild(name);
    const k = kpiOf(s.id);
    tr.appendChild(h('td', 'num', k?.playMs ? durationText(k.playMs) : '—'));
    tr.appendChild(h('td', 'num', String(s.runs)));
    tr.appendChild(h('td', 'num', s.max_floor ? String(s.max_floor) : '—'));
    tr.appendChild(h('td', 'num', String(s.victories)));
    const p = h('td', 'num');
    p.appendChild(k?.puzzles ? pctNode(k.cleanPuzzles, k.puzzles) : h('span', 't-muted', '—'));
    tr.appendChild(p);
    tr.appendChild(h('td', '', k ? PROFILE_LABEL[k.profile] : '—'));
    tr.appendChild(h('td', 't-muted', dateText(s.last_seen)));
    const act = h('td');
    const row = h('div', 't-row');
    row.appendChild(btn('Ver', () => void showStudent(s.id), 't-btn small'));
    row.appendChild(
      btn('Reiniciar PIN', async () => {
        if (!window.confirm(`¿Reiniciar el PIN de ${s.name}? La próxima vez que entre elegirá uno nuevo.`)) return;
        await api(`/api/teacher/students/${s.id}/reset-pin`, {});
        await refreshAll();
      }, 't-btn small')
    );
    row.appendChild(
      btn('Borrar', async () => {
        if (!window.confirm(`¿Borrar a ${s.name} y todos sus resultados? No se puede deshacer.`)) return;
        await api(`/api/teacher/students/${s.id}`, undefined, 'DELETE');
        await refreshAll();
      }, 't-btn small danger')
    );
    act.appendChild(row);
    tr.appendChild(act);
    table.appendChild(tr);
  }
  body.appendChild(table);
}

function kpiOf(studentId: number): StudentKpis | undefined {
  return state.kpis?.students.find((k) => k.id === studentId);
}

const PROFILE_LABEL: Record<StudentKpis['profile'], string> = {
  investigador: '🔎 Investigador',
  impulsivo: '⚡ Impulsivo',
  equilibrado: '⚖️ Equilibrado',
  'sin datos': '—'
};
const PROFILE_HELP: Record<StudentKpis['profile'], string> = {
  investigador: 'Lee el Códice antes de resolver y suele acertar a la primera.',
  impulsivo: 'Prueba sin leer el Códice: comete errores que la lectura evitaría.',
  equilibrado: 'Combina lectura y ensayo.',
  'sin datos': 'Todavía no resolvió salas ni leyó el Códice.'
};
const RESULT_LABEL: Record<string, string> = { victoria: '🏆 Victoria', derrota: '💀 Derrota', salida: '🚪 Salió' };
const MASTERY_LABEL: Record<MasteryState, string> = {
  gris: 'No encontrada',
  ambar: 'Recogida, sin leer',
  azul: 'Leída, pendiente o fallada',
  verde: 'Resuelta sin errores'
};
const LIGHT_DOT: Record<Light, string> = { verde: '🟢', ambar: '🟡', rojo: '🔴', gris: '⚪' };

// ── Ficha del alumno (v0.25.1) ──
function showStudent(id: number): void {
  const k = kpiOf(id);
  if (!k) return;
  modal(`🎓 ${k.name}`, (card, close) => {
    const stats = h('div', 't-stats');
    const stat = (label: string, value: string) => {
      const s = h('div', 't-stat');
      s.appendChild(h('b', '', value));
      s.appendChild(h('span', 't-muted', label));
      stats.appendChild(s);
    };
    stat('perfil', PROFILE_LABEL[k.profile]);
    stat('clase favorita', k.favoriteClass ? className(k.favoriteClass) : '—');
    stat('tiempo jugado', durationText(k.playMs));
    stat('salas sin errores', k.puzzles ? `${k.cleanPuzzles}/${k.puzzles}` : '—');
    stat('sellos superados', k.seals ? `${k.sealsOk}/${k.seals}` : '—');
    stat('lecturas del Códice', String(k.codexReads));
    card.appendChild(stats);
    card.appendChild(h('p', 't-muted', PROFILE_HELP[k.profile]));

    card.appendChild(h('div', 't-block-title', 'Fichas del Códice'));
    card.appendChild(masteryLegend());
    const row = h('div', 't-mastery-row');
    for (const e of CODEX_ENTITIES) {
      const c = h('span', `t-cell ${k.mastery[e.id]}`, e.shortName);
      c.title = `${e.name}: ${MASTERY_LABEL[k.mastery[e.id]]}`;
      row.appendChild(c);
    }
    card.appendChild(row);

    const bosses = Object.entries(k.bossDeaths).sort((a, b) => b[1] - a[1]);
    if (bosses.length) {
      card.appendChild(h('div', 't-block-title', 'Caídas contra jefes'));
      card.appendChild(h('p', '', bosses.map(([b, n]) => `${b}: ${n}`).join(' · ')));
    }

    card.appendChild(h('div', 't-block-title', 'Historial de partidas'));
    if (k.partidas.length === 0) card.appendChild(h('p', 't-muted', 'Todavía no terminó ninguna partida.'));
    else {
      const t = h('table', 't-table');
      const head = h('tr');
      for (const x of ['Fecha', 'Clase', 'Tiempo', 'Piso', 'Resultado', 'Compañeros']) head.appendChild(h('th', '', x));
      t.appendChild(head);
      for (const p of k.partidas.slice(0, 15)) {
        const tr = h('tr');
        tr.appendChild(h('td', 't-muted', dateText(p.at)));
        tr.appendChild(h('td', '', className(p.classId)));
        tr.appendChild(h('td', 'num', durationText(p.ms)));
        tr.appendChild(h('td', 'num', String(p.floor || '—')));
        tr.appendChild(h('td', '', RESULT_LABEL[p.result] ?? p.result));
        tr.appendChild(h('td', 't-muted', p.partners.length ? p.partners.join(', ') : 'solo'));
        t.appendChild(tr);
      }
      card.appendChild(t);
    }
    card.appendChild(btn('Cerrar', close, 't-btn primary'));
  });
}

function masteryLegend(): HTMLElement {
  const l = h('div', 't-row t-legend');
  for (const m of ['gris', 'ambar', 'azul', 'verde'] as MasteryState[]) {
    const item = h('span', 't-muted');
    item.appendChild(h('span', `t-cell ${m} t-swatch`));
    item.appendChild(document.createTextNode(MASTERY_LABEL[m]));
    l.appendChild(item);
  }
  return l;
}

// ── Resumen (v0.25.1): KPIs, semáforo y alertas ──
function renderSummary(body: HTMLElement): void {
  const k = state.kpis;
  if (!k) return;
  const s = k.summary;
  const stats = h('div', 't-stats');
  const stat = (label: string, value: string) => {
    const x = h('div', 't-stat');
    x.appendChild(h('b', '', value));
    x.appendChild(h('span', 't-muted', label));
    stats.appendChild(x);
  };
  const pctText = (v: number | null) => (v === null ? '—' : `${v}%`);
  stat(`alumnos activos (últimos ${KPI_RULES.activeDays} días)`, `${s.active}/${s.total}`);
  stat('tiempo jugado promedio', s.played ? durationText(s.avgPlayMs) : '—');
  stat(`salas resueltas sin errores (de ${s.puzzles})`, pctText(s.cleanPct));
  stat(`sellos de jefe superados (de ${s.seals})`, pctText(s.sealsOkPct));
  stat('alumnos que leen el Códice', pctText(s.codexReadersPct));
  body.appendChild(stats);
  if (state.kpiRaw?.truncated) body.appendChild(h('p', 't-muted', 'Hay muchísimos eventos: el resumen usa solo los más recientes.'));

  // Alertas
  const head = h('div', 't-block-title t-row');
  head.appendChild(document.createTextNode('Alertas'));
  const days = input('number', '', String(state.inactiveDays));
  days.className = 't-input t-days';
  days.min = '1';
  days.max = '60';
  days.addEventListener('change', () => {
    state.inactiveDays = Math.min(60, Math.max(1, Math.round(Number(days.value) || KPI_RULES.inactiveDays)));
    recomputeKpis();
    render();
  });
  const daysLabel = h('label', 't-muted');
  daysLabel.appendChild(document.createTextNode('inactivo desde '));
  daysLabel.appendChild(days);
  daysLabel.appendChild(document.createTextNode(' días'));
  head.appendChild(daysLabel);
  body.appendChild(head);
  if (k.alerts.length === 0) body.appendChild(h('p', 't-muted', 'Sin alertas.'));
  else {
    const ICON = { inactivo: '💤 Inactivo', impulsivo: '⚡ Impulsivo', bloqueado: '🛡️ Bloqueado en combate' } as const;
    const t = h('table', 't-table');
    for (const a of k.alerts) {
      const tr = h('tr');
      tr.appendChild(h('td', `t-alert ${a.kind}`, ICON[a.kind]));
      const name = h('td');
      const link = btn(a.name, () => showStudent(a.studentId), 't-link');
      name.appendChild(link);
      tr.appendChild(name);
      tr.appendChild(h('td', 't-muted', a.detail));
      t.appendChild(tr);
    }
    body.appendChild(t);
  }

  // Semáforo
  const lights = (title: string, rows: LightRow[], empty: string) => {
    body.appendChild(h('div', 't-block-title', title));
    if (rows.length === 0) {
      body.appendChild(h('p', 't-muted', empty));
      return;
    }
    const t = h('table', 't-table');
    const hr = h('tr');
    for (const [x, n] of [['', false], ['', false], ['Salas', true], ['Sin errores', true], ['Errores por sala', true]] as const) hr.appendChild(h('th', n ? 'num' : '', x));
    t.appendChild(hr);
    for (const r of rows) {
      const tr = h('tr');
      const dot = h('td', '', LIGHT_DOT[r.light]);
      dot.title = r.light === 'gris' ? `Menos de ${KPI_RULES.minSample} salas: todavía no se puede decir` : '';
      tr.appendChild(dot);
      tr.appendChild(h('td', '', r.label));
      tr.appendChild(h('td', 'num', String(r.puzzles)));
      const p = h('td', 'num');
      p.appendChild(pctNode(r.clean, r.puzzles));
      tr.appendChild(p);
      tr.appendChild(h('td', 'num', (r.mistakes / r.puzzles).toFixed(1)));
      t.appendChild(tr);
    }
    body.appendChild(t);
  };
  lights('Semáforo de formatos (de más errores a menos)', k.formats, 'Todavía no hay salas de acertijo resueltas.');
  lights('Semáforo de fichas del Códice (de más errores a menos)', k.entities, 'Todavía no hay salas de acertijo resueltas.');
}

// ── Matriz de dominio (v0.25.1): alumnos × fichas ──
function renderMatrix(body: HTMLElement): void {
  const k = state.kpis;
  if (!k || k.students.length === 0) {
    body.appendChild(h('p', 't-muted', 'La matriz aparecerá cuando entren alumnos.'));
    return;
  }
  body.appendChild(masteryLegend());
  const wrap = h('div', 't-matrix-wrap');
  const t = h('table', 't-table t-matrix');
  const head = h('tr');
  head.appendChild(h('th', '', 'Alumno'));
  for (const e of CODEX_ENTITIES) {
    const th = h('th', 't-matrix-head', e.shortName);
    th.title = `${e.name} (${e.yearLabel})`;
    head.appendChild(th);
  }
  head.appendChild(h('th', 'num', 'Sin errores'));
  t.appendChild(head);
  for (const s of k.students) {
    const tr = h('tr');
    const name = h('td');
    name.appendChild(btn(s.name, () => showStudent(s.id), 't-link'));
    tr.appendChild(name);
    for (const e of CODEX_ENTITIES) {
      const td = h('td', `t-cell ${s.mastery[e.id]}`);
      td.title = `${s.name} · ${e.name}: ${MASTERY_LABEL[s.mastery[e.id]]}`;
      tr.appendChild(td);
    }
    tr.appendChild(h('td', 'num', `${Object.values(s.mastery).filter((m) => m === 'verde').length}/${CODEX_ENTITIES.length}`));
    t.appendChild(tr);
  }
  wrap.appendChild(t);
  body.appendChild(wrap);
}

// ── Temas avanzados ──
function renderTopics(body: HTMLElement, rep: Report): void {
  const help = h('div', 't-help');
  help.textContent =
    'Marca los temas que ya avanzaste. En cada piso el alumno recibe 2 hojas de la Crónica con estos temas (primero los que menos ha visto) y las salas de preguntas le preguntan sobre ellas. Si no marcas ninguno, el juego usa los 78 temas.';
  body.appendChild(help);
  const selected = new Set(rep.class.topics);
  const boxes: HTMLInputElement[] = [];
  for (const block of HIST_BLOCKS) {
    const sec = h('div', 't-block');
    const title = h('div', 't-block-title', `${block.id}. ${block.title} (${block.period})`);
    const topics = HIST_TOPICS.filter((t) => t.block === block.id);
    const blockBoxes: HTMLInputElement[] = [];
    title.appendChild(
      btn('Todos', () => blockBoxes.forEach((b) => (b.checked = true)), 't-btn small')
    );
    title.appendChild(
      btn('Ninguno', () => blockBoxes.forEach((b) => (b.checked = false)), 't-btn small')
    );
    sec.appendChild(title);
    const grid = h('div', 't-topic-grid');
    for (const t of topics) {
      const l = h('label');
      const cb = input('checkbox');
      cb.checked = selected.has(t.id);
      cb.dataset.topic = String(t.id);
      l.appendChild(cb);
      l.appendChild(h('span', '', `${t.id}. ${t.title}`));
      grid.appendChild(l);
      boxes.push(cb);
      blockBoxes.push(cb);
    }
    sec.appendChild(grid);
    body.appendChild(sec);
  }
  const msg = h('span', 't-msg');
  const row = h('div', 't-row');
  row.appendChild(
    btn('💾 Guardar temas', async () => {
      const topics = boxes.filter((b) => b.checked).map((b) => Number(b.dataset.topic));
      try {
        await api(`/api/teacher/classes/${rep.class.id}`, { topics }, 'PATCH');
        await refreshAll();
      } catch (err) {
        msg.textContent = errMsg(err);
      }
    }, 't-btn primary')
  );
  row.appendChild(msg);
  body.appendChild(row);
}

// ── Preguntas ──
function renderQuestions(body: HTMLElement, rep: Report): void {
  const help = h('div', 't-help');
  help.textContent =
    'Aquí ves las preguntas de cada tema. Puedes desactivar las que no quieras, editar las del banco (se crea tu versión y se desactiva la original) o añadir preguntas propias. Las preguntas «generadas» se crean solas con las fechas del tema y cambian en cada partida.';
  body.appendChild(help);

  const select = h('select', 't-input');
  for (const t of HIST_TOPICS) {
    const o = h('option', '', `${t.id}. ${t.title}`);
    o.value = String(t.id);
    if (t.id === state.questionTopic) o.selected = true;
    select.appendChild(o);
  }
  select.addEventListener('change', () => {
    state.questionTopic = Number(select.value);
    render();
  });
  const row = h('div', 't-row');
  row.appendChild(select);
  row.appendChild(btn('+ Añadir pregunta', () => questionForm(rep, null), 't-btn primary'));
  row.style.marginBottom = '10px';
  body.appendChild(row);

  const topicId = state.questionTopic;
  const topic = TOPIC_BY_ID[topicId];
  if (!rep.class.topics.includes(topicId) && rep.class.topics.length > 0) {
    body.appendChild(h('p', 't-muted', '⚠ Este tema no está marcado en «Temas avanzados»: el juego no lo preguntará todavía.'));
  }
  const disabled = new Set(rep.pool.disabled);

  const item = (id: string, tag: string, tagCls: string, text: string, details: string[], extra: (row: HTMLElement) => void) => {
    const off = disabled.has(id);
    const box = h('div', `t-q${off ? ' off' : ''}`);
    const main = h('div', 't-q-body');
    const title = h('div');
    title.appendChild(h('span', `t-q-tag ${tagCls}`, tag));
    title.appendChild(document.createTextNode(text));
    main.appendChild(title);
    if (details.length) {
      const ul = h('ul', 't-q-opts');
      details.forEach((d) => ul.appendChild(h('li', '', d)));
      main.appendChild(ul);
    }
    box.appendChild(main);
    const acts = h('div', 't-row');
    acts.appendChild(
      btn(off ? 'Activar' : 'Desactivar', async () => {
        await api(`/api/teacher/classes/${rep.class.id}/toggle`, { questionId: id, disabled: !off });
        await refreshAll();
      }, 't-btn small')
    );
    extra(acts);
    box.appendChild(acts);
    body.appendChild(box);
  };

  topic.questions.forEach((q, i) => {
    const id = `t${topicId}-${i + 1}`;
    const details =
      q.kind === 'MC' ? q.options.map((o, j) => (j === 0 ? `✔ ${o}` : o)) : [`Respuesta: ${q.answer ? 'Verdadero' : 'Falso'}`];
    item(id, q.kind === 'MC' ? 'Banco · Opción múltiple' : 'Banco · V/F', '', q.text, details, (acts) => {
      acts.appendChild(
        btn('Editar', () =>
          questionForm(rep, {
            replaces: id,
            q:
              q.kind === 'MC'
                ? { id: '', topic: topicId, kind: 'MC', text: q.text, options: [...q.options] }
                : { id: '', topic: topicId, kind: 'VF', text: q.text, answer: q.answer }
          }), 't-btn small')
      );
    });
  });
  topic.events.forEach(([label, year], i) => {
    item(`y${topicId}-${i + 1}`, 'Generada · Año', 'gen', `¿En qué año ocurrió: ${label}?`, [`✔ ${formatYear(year)} (las otras opciones cambian en cada partida)`], () => {});
  });
  if (templatesForTopic(topicId, { ...rep.pool, disabled: [] }).some((t) => t.id === `o${topicId}`)) {
    item(`o${topicId}`, 'Generada · Ordenar', 'gen', 'Ordena hechos del tema (y de su bloque) del más antiguo al más reciente.', [], () => {});
  }
  for (const c of rep.pool.custom.filter((x) => x.topic === topicId)) {
    const details =
      c.kind === 'MC'
        ? (c.options ?? []).map((o, j) => (j === 0 ? `✔ ${o}` : o))
        : c.kind === 'VF'
          ? [`Respuesta: ${c.answer ? 'Verdadero' : 'Falso'}`]
          : (c.items ?? []).map((x, j) => `${j + 1}. ${x}`);
    const kindName = c.kind === 'MC' ? 'Opción múltiple' : c.kind === 'VF' ? 'V/F' : 'Ordenar';
    item(c.id, `Propia · ${kindName}`, 'custom', c.text, details, (acts) => {
      acts.appendChild(btn('Editar', () => questionForm(rep, { q: c }), 't-btn small'));
      acts.appendChild(
        btn('Borrar', async () => {
          if (!window.confirm('¿Borrar esta pregunta?')) return;
          await api(`/api/teacher/classes/${rep.class.id}/questions/${c.id.slice(1)}`, undefined, 'DELETE');
          await refreshAll();
        }, 't-btn small danger')
      );
    });
  }
}

/** Formulario para añadir/editar una pregunta. `edit.q.id` vacío = nueva (opcionalmente reemplazando una del banco). */
function questionForm(rep: Report, edit: { q: CustomQuestion; replaces?: string } | null): void {
  const editing = edit && edit.q.id ? edit.q : null;
  modal(editing ? 'Editar pregunta' : edit?.replaces ? 'Editar pregunta del banco (se crea tu versión)' : 'Nueva pregunta', (card, close) => {
    const base = edit?.q;
    const topicSel = h('select');
    for (const t of HIST_TOPICS) {
      const o = h('option', '', `${t.id}. ${t.title}`);
      o.value = String(t.id);
      if (t.id === (base?.topic ?? state.questionTopic)) o.selected = true;
      topicSel.appendChild(o);
    }
    const kindSel = h('select');
    for (const [k, label] of [
      ['MC', 'Opción múltiple'],
      ['VF', 'Verdadero / Falso'],
      ['ORDER', 'Ordenar en el tiempo']
    ] as const) {
      const o = h('option', '', label);
      o.value = k;
      if (k === (base?.kind ?? 'MC')) o.selected = true;
      kindSel.appendChild(o);
    }
    const text = h('textarea');
    text.value = base?.text ?? '';
    text.maxLength = 300;
    card.appendChild(field('Tema', topicSel));
    card.appendChild(field('Tipo', kindSel));
    card.appendChild(field('Enunciado', text));
    const specific = h('div');
    card.appendChild(specific);

    let getData: () => Partial<CustomQuestion> = () => ({});
    const drawKind = () => {
      specific.innerHTML = '';
      const kind = kindSel.value as QuestionKind;
      if (kind === 'MC') {
        const opts = [0, 1, 2, 3].map((i) => input('text', i === 0 ? 'Respuesta correcta' : `Opción incorrecta ${i}`, base?.kind === 'MC' ? base.options?.[i] ?? '' : ''));
        opts.forEach((o, i) => specific.appendChild(field(i === 0 ? '✔ Respuesta correcta' : `✘ Opción incorrecta ${i}`, o)));
        specific.appendChild(h('p', 't-muted', 'El juego mezcla el orden de las opciones. Mínimo 2 opciones.'));
        getData = () => ({ options: opts.map((o) => o.value.trim()).filter(Boolean) });
      } else if (kind === 'VF') {
        const sel = h('select');
        for (const [v, label] of [['true', 'Verdadero'], ['false', 'Falso']]) {
          const o = h('option', '', label);
          o.value = v;
          if (base?.kind === 'VF' && String(base.answer) === v) o.selected = true;
          sel.appendChild(o);
        }
        specific.appendChild(field('Respuesta correcta', sel));
        getData = () => ({ answer: sel.value === 'true' });
      } else {
        const items = [0, 1, 2, 3].map((i) => input('text', `Hecho ${i + 1}${i === 3 ? ' (opcional)' : ''}`, base?.kind === 'ORDER' ? base.items?.[i] ?? '' : ''));
        items.forEach((o, i) => specific.appendChild(field(`${i + 1}° (del más antiguo al más reciente)`, o)));
        if (!text.value) text.value = 'Ordena estos hechos del más antiguo al más reciente.';
        getData = () => ({ items: items.map((o) => o.value.trim()).filter(Boolean) });
      }
    };
    kindSel.addEventListener('change', drawKind);
    drawKind();

    const msg = h('div', 't-msg');
    card.appendChild(msg);
    const row = h('div', 't-row');
    row.appendChild(
      btn('💾 Guardar', async () => {
        const payload = { topic: Number(topicSel.value), kind: kindSel.value, text: text.value, ...getData(), replaces: edit?.replaces };
        try {
          if (editing) {
            await api(`/api/teacher/classes/${rep.class.id}/questions/${editing.id.slice(1)}`, payload, 'PUT');
          } else {
            await api(`/api/teacher/classes/${rep.class.id}/questions`, payload);
          }
          state.questionTopic = payload.topic;
          close();
          await refreshAll();
        } catch (err) {
          msg.textContent = errMsg(err);
        }
      }, 't-btn primary')
    );
    row.appendChild(btn('Cancelar', close));
    card.appendChild(row);
  });
}

// ── Exportar (v0.25.1): reporte de KPIs, sin notas ──
function exportKpis(rep: Report): void {
  if (!state.kpis) return;
  const blob = new Blob([kpiCsv(state.kpis)], { type: 'text/csv;charset=utf-8' });
  const a = h('a');
  a.href = URL.createObjectURL(blob);
  a.download = `kpis_${rep.class.name.replace(/[^\w\-]+/g, '_')}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

// ───────────────────────────── Inicio ─────────────────────────────
async function boot(): Promise<void> {
  try {
    const r = await api<{ teacher: Teacher }>('/api/teacher/me');
    state.teacher = r.teacher;
    await refreshAll();
  } catch {
    state.teacher = null;
    render();
  }
}

void boot();
