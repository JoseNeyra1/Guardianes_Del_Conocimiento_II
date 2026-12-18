import { HIST_BLOCKS, HIST_TOPICS, TOPIC_BY_ID, formatYear } from '../data/history';
import { ApiError, api } from '../game/session';
import { CODEX_ENTITIES } from '../data/codexEntities';
import {
  CONTENT_LIMITS,
  GLYPHS,
  entityKey,
  GRADES,
  gradeLabel,
  blockWarnings,
  emptyEntity,
  entityWarnings,
  sharedTags,
  type ContentWarning,
  type EntityDraft,
  type TeacherBlock,
  type TeacherEntity
} from '../data/codexContent';
import { PUZZLE_FORMATS, type PuzzleKind } from '../rules/puzzleRules';
import { GLYPH_LIBRARY, glyphOf } from '../data/glyphs';
import { REGION_LABEL, ZONE_LABEL, codexPreview } from './codexPreview';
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
  type StudentKpis,
  type KpiEntity,
  TEST_CATALOG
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
  /** v0.26.0: cuenta invitada o reiniciada por el admin: tiene que cambiar la contraseña. */
  mustChangePass?: boolean;
}
interface ClassRow {
  id: number;
  name: string;
  code: string;
  topics: number[];
  grade?: string | null;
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
/** v0.25.2: «Preguntas» cambia de uso: pasa a «Contenido» (bloques y fichas del Códice). */
type Tab = 'resumen' | 'alumnos' | 'matriz' | 'temas' | 'contenido';

interface ContentPayload {
  blocks: TeacherBlock[];
  activeBlockIds: number[];
}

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
  /** v0.25.2: los bloques del profesor y el que está abierto en el editor. */
  content: ContentPayload | null;
  blockId: number | null;
} = {
  teacher: null,
  classes: [],
  classId: null,
  tab: 'resumen',
  report: null,
  questionTopic: 1,
  kpiRaw: null,
  kpis: null,
  inactiveDays: KPI_RULES.inactiveDays,
  content: null,
  blockId: null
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
  const [report, raw, content] = await Promise.all([
    api<Report>(`/api/teacher/classes/${state.classId}/report`),
    api<KpiPayload>(`/api/teacher/classes/${state.classId}/kpis`),
    api<ContentPayload>(`/api/teacher/content?classId=${state.classId}`)
  ]);
  state.report = report;
  state.kpiRaw = raw;
  state.content = content;
  if (state.blockId && !content.blocks.some((b) => b.id === state.blockId)) state.blockId = null;
  recomputeKpis();
}

/**
 * v0.25.3: las fichas que mide la matriz: las publicadas de los bloques activos de la clase (como en
 * el juego), o las 10 culturas de prueba si la clase todavía no tiene contenido.
 */
function kpiCatalog(): readonly KpiEntity[] {
  const c = state.content;
  if (!c) return TEST_CATALOG;
  const active = new Set(c.activeBlockIds);
  const list = c.blocks
    .filter((b) => active.has(b.id))
    .flatMap((b) => b.entities)
    .filter((e) => e.status === 'aprobada')
    .map((e) => ({ id: `t${e.id}`, name: e.name, shortName: e.shortName || e.name }));
  return list.length ? list : TEST_CATALOG;
}

function recomputeKpis(): void {
  const raw = state.kpiRaw;
  state.kpis = raw ? classKpis(raw.students, raw.events, Date.now(), state.inactiveDays, kpiCatalog()) : null;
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
  if (state.teacher.mustChangePass) {
    renderPasswordChange(wrap);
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

/** v0.26.0: la primera vez tras una invitación o un reinicio del admin, la contraseña temporal se cambia. */
function renderPasswordChange(wrap: HTMLElement): void {
  const card = h('div', 't-card t-auth');
  card.appendChild(h('div', 't-brand', 'Elige tu contraseña'));
  card.appendChild(h('p', 't-muted', 'Entraste con una contraseña temporal del equipo del juego. Cámbiala para seguir.'));
  const form = h('form');
  const cur = input('password', 'La temporal que te dieron');
  const next = input('password', 'Mínimo 8 caracteres');
  const again = input('password', 'Repítela');
  form.appendChild(field('Contraseña temporal', cur));
  form.appendChild(field('Contraseña nueva', next));
  form.appendChild(field('Repite la nueva', again));
  const msg = h('div', 't-msg');
  form.appendChild(msg);
  const submit = h('button', 't-btn primary', 'Guardar y entrar');
  submit.type = 'submit';
  form.appendChild(submit);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    msg.textContent = '';
    if (next.value !== again.value) {
      msg.textContent = 'Las dos contraseñas nuevas no son iguales.';
      return;
    }
    try {
      await api('/api/teacher/password', { current: cur.value, password: next.value });
      if (state.teacher) state.teacher.mustChangePass = false;
      await refreshAll();
    } catch (err) {
      msg.textContent = errMsg(err);
    }
  });
  card.appendChild(form);
  card.appendChild(
    btn('Cerrar sesión', async () => {
      await api('/api/teacher/logout', {});
      state.teacher = null;
      render();
    }, 't-btn small')
  );
  wrap.appendChild(card);
  cur.focus();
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
  // v0.26.0: el grado de la clase (el equipo del juego puede apagar bloques para un grado)
  const gradeSel = h('select', 't-input');
  for (const g of ['', ...GRADES]) {
    const o = h('option', '', g ? gradeLabel(g) : 'Grado: sin elegir');
    o.value = g;
    gradeSel.appendChild(o);
  }
  gradeSel.value = rep.class.grade ?? '';
  gradeSel.title = 'Grado de la clase';
  gradeSel.addEventListener('change', () => {
    void api(`/api/teacher/classes/${rep.class.id}`, { grade: gradeSel.value || null }, 'PATCH').then(refreshAll);
  });
  head.appendChild(gradeSel);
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
    ['contenido', activeLabel(state.content?.activeBlockIds.length ?? 0)]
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
  else renderContent(body, rep);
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
    for (const e of kpiCatalog()) {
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
  for (const e of kpiCatalog()) {
    const th = h('th', 't-matrix-head', e.shortName);
    th.title = e.name;
    head.appendChild(th);
  }
  head.appendChild(h('th', 'num', 'Sin errores'));
  t.appendChild(head);
  for (const s of k.students) {
    const tr = h('tr');
    const name = h('td');
    name.appendChild(btn(s.name, () => showStudent(s.id), 't-link'));
    tr.appendChild(name);
    for (const e of kpiCatalog()) {
      const td = h('td', `t-cell ${s.mastery[e.id]}`);
      td.title = `${s.name} · ${e.name}: ${MASTERY_LABEL[s.mastery[e.id]]}`;
      tr.appendChild(td);
    }
    tr.appendChild(h('td', 'num', `${Object.values(s.mastery).filter((m) => m === 'verde').length}/${kpiCatalog().length}`));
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

// ── Contenido (v0.25.2): bloques y fichas del Códice ──
function activeLabel(n: number): string {
  return n === 0 ? 'Contenido' : `Contenido (${n} activo${n === 1 ? '' : 's'})`;
}

const STATUS_LABEL: Record<TeacherEntity['status'], string> = {
  borrador: '✏️ Borrador',
  revision: '⏳ En revisión',
  aprobada: '✅ Publicada'
};

function warningList(list: ContentWarning[]): HTMLElement {
  const box = h('div', 't-warnings');
  for (const w of list) box.appendChild(h('div', `t-warn ${w.level}`, `${w.level === 'error' ? '⛔' : '⚠️'} ${w.text}`));
  return box;
}

async function reloadContent(): Promise<void> {
  if (!state.classId) return;
  state.content = await api<ContentPayload>(`/api/teacher/content?classId=${state.classId}`);
  render();
}

function renderContent(body: HTMLElement, rep: Report): void {
  const content = state.content;
  if (!content) return;
  const open = content.blocks.find((b) => b.id === state.blockId);
  if (open) {
    renderBlock(body, rep, open);
    return;
  }
  const help = h('div', 't-help');
  help.textContent =
    'Aquí cargas tu propio contenido. Un bloque es un tema (por ejemplo «Culturas preincas»); cada ficha es un elemento del tema con su glifo, su orden y su texto del Códice. Los bloques son tuyos y sirven para todas tus clases: marca cuáles están activos en esta. Desde la próxima versión el juego arma las salas con las fichas de los bloques activos.';
  body.appendChild(help);

  const msg = h('div', 't-msg');
  const form = h('div', 't-row');
  const name = input('text', 'Nombre del bloque (ej. Culturas preincas)');
  name.className = 't-input';
  name.maxLength = CONTENT_LIMITS.blockName;
  form.appendChild(name);
  form.appendChild(
    btn('+ Nuevo bloque', async () => {
      msg.textContent = '';
      try {
        const r = await api<{ block: TeacherBlock }>('/api/teacher/blocks', { name: name.value });
        state.blockId = r.block.id;
        await reloadContent();
      } catch (err) {
        msg.textContent = errMsg(err);
      }
    }, 't-btn primary')
  );
  body.appendChild(form);
  body.appendChild(msg);

  if (content.blocks.length === 0) {
    body.appendChild(h('p', 't-muted', 'Todavía no tienes bloques. Mientras tanto, el juego usa las 10 culturas de prueba.'));
    return;
  }
  const active = new Set(content.activeBlockIds);
  const t = h('table', 't-table');
  const head = h('tr');
  for (const [x, n] of [['Activo en esta clase', false], ['Bloque', false], ['Fichas', true], ['Avisos', false], ['', false]] as const) {
    head.appendChild(h('th', n ? 'num' : '', x));
  }
  t.appendChild(head);
  for (const b of content.blocks) {
    const tr = h('tr');
    const on = h('td');
    const box = input('checkbox');
    box.checked = active.has(b.id);
    box.title = `Usar «${b.name}» en la clase ${rep.class.name}`;
    box.addEventListener('change', async () => {
      const ids = content.blocks.filter((x) => (x.id === b.id ? box.checked : active.has(x.id))).map((x) => x.id);
      await api(`/api/teacher/classes/${rep.class.id}/blocks`, { blockIds: ids }, 'PUT');
      await reloadContent();
    });
    on.appendChild(box);
    tr.appendChild(on);
    const nm = h('td');
    nm.appendChild(btn(b.name, () => {
      state.blockId = b.id;
      render();
    }, 't-link'));
    if (b.description) nm.appendChild(h('div', 't-muted', b.description));
    tr.appendChild(nm);
    const published = b.entities.filter((e) => e.status !== 'borrador').length;
    tr.appendChild(h('td', 'num', `${published}/${b.entities.length}`));
    const warns = blockWarnings(b);
    tr.appendChild(h('td', warns.length ? 't-pct mid' : 't-pct good', warns.length ? `⚠️ ${warns.length}` : '✔'));
    const act = h('td');
    const row = h('div', 't-row');
    row.appendChild(btn('Abrir', () => {
      state.blockId = b.id;
      render();
    }, 't-btn small'));
    row.appendChild(
      btn('Borrar', async () => {
        if (!window.confirm(`¿Borrar el bloque «${b.name}» con sus ${b.entities.length} fichas? Se quita de todas tus clases. No se puede deshacer.`)) return;
        await api(`/api/teacher/blocks/${b.id}`, undefined, 'DELETE');
        await reloadContent();
      }, 't-btn small danger')
    );
    act.appendChild(row);
    tr.appendChild(act);
    t.appendChild(tr);
  }
  body.appendChild(t);
}

function renderBlock(body: HTMLElement, rep: Report, b: TeacherBlock): void {
  const back = btn('← Todos los bloques', () => {
    state.blockId = null;
    render();
  }, 't-btn small');
  body.appendChild(back);

  // Datos del bloque y formatos permitidos
  const card = h('div', 't-block');
  const msg = h('div', 't-msg');
  const name = input('text', 'Nombre del bloque', b.name);
  name.className = 't-input';
  name.maxLength = CONTENT_LIMITS.blockName;
  const desc = h('textarea', 't-input');
  desc.rows = 2;
  desc.maxLength = CONTENT_LIMITS.blockDescription;
  desc.value = b.description;
  desc.placeholder = 'Para qué semana o unidad es (opcional)';
  card.appendChild(field('Nombre', name));
  card.appendChild(field('Descripción', desc));
  card.appendChild(h('div', 't-block-title', 'Formatos de sala permitidos (ninguno marcado = todos)'));
  const fmts = h('div', 't-topic-grid');
  const checks: [PuzzleKind, HTMLInputElement][] = [];
  for (const def of Object.values(PUZZLE_FORMATS)) {
    const l = h('label', 't-check');
    const c = input('checkbox');
    c.checked = b.formats.includes(def.kind);
    checks.push([def.kind, c]);
    l.appendChild(c);
    l.appendChild(document.createTextNode(` ${def.title}`));
    fmts.appendChild(l);
  }
  card.appendChild(fmts);
  const save = btn('Guardar bloque', async () => {
    msg.textContent = '';
    try {
      await api(`/api/teacher/blocks/${b.id}`, { name: name.value, description: desc.value, formats: checks.filter(([, c]) => c.checked).map(([k]) => k) }, 'PATCH');
      await reloadContent();
    } catch (err) {
      msg.textContent = errMsg(err);
    }
  }, 't-btn primary');
  card.appendChild(save);
  card.appendChild(msg);
  body.appendChild(card);

  // Avisos del bloque (dejan publicar)
  const warns = blockWarnings(b);
  if (warns.length) body.appendChild(warningList(warns));
  const shared = sharedTags(b.entities.filter((e) => e.status !== 'borrador'));
  body.appendChild(h('p', 't-muted', shared.length ? `Etiquetas compartidas: ${shared.join(', ')}` : 'Todavía no hay etiquetas compartidas.'));

  // Fichas
  const head = h('div', 't-block-title t-row');
  head.appendChild(document.createTextNode(`Fichas (${b.entities.length}/${CONTENT_LIMITS.entitiesPerBlock})`));
  head.appendChild(btn('+ Nueva ficha', () => entityForm(b, null), 't-btn small primary'));
  body.appendChild(head);
  if (b.entities.length === 0) {
    body.appendChild(h('p', 't-muted', 'Crea la primera ficha del bloque.'));
    return;
  }
  const t = h('table', 't-table');
  const hr = h('tr');
  for (const x of ['', 'Ficha', 'Orden', 'Año', 'Región', 'Etiquetas', 'Estado', '']) hr.appendChild(h('th', '', x));
  t.appendChild(hr);
  b.entities.forEach((e, i) => {
    const tr = h('tr');
    const g = h('td', 't-glyph', e.symbol);
    g.title = glyphOf(e.symbol)?.name ?? '';
    g.style.color = e.color;
    tr.appendChild(g);
    const nm = h('td');
    nm.appendChild(h('b', '', e.name));
    const ew = entityWarnings(e);
    if (ew.length) nm.appendChild(h('div', ew.some((w) => w.level === 'error') ? 't-pct bad' : 't-muted', `⚠️ ${ew.length} aviso${ew.length === 1 ? '' : 's'}`));
    tr.appendChild(nm);
    tr.appendChild(h('td', '', `${e.order}${e.periodName ? ` · ${e.periodName}` : ''}`));
    tr.appendChild(h('td', '', e.yearLabel || '—'));
    tr.appendChild(h('td', '', [e.region ? REGION_LABEL[e.region] : '', e.zona ? ZONE_LABEL[e.zona] : ''].filter(Boolean).join(' · ') || '—'));
    tr.appendChild(h('td', 't-muted', e.tags.join(', ') || '—'));
    const st = h('td', '', STATUS_LABEL[e.status]);
    // v0.26.0: el admin la devolvió con una nota
    if (e.status === 'borrador' && e.reviewNote) st.appendChild(h('div', 't-pct bad', `↩️ Devuelta: ${e.reviewNote}`));
    tr.appendChild(st);
    const act = h('td');
    const row = h('div', 't-row');
    row.appendChild(btn('Editar', () => entityForm(b, e), 't-btn small'));
    const move = (dir: 'up' | 'down') => async () => {
      await api(`/api/teacher/entities/${e.id}/move`, { dir });
      await reloadContent();
    };
    if (i > 0) row.appendChild(btn('↑', move('up'), 't-btn small'));
    if (i < b.entities.length - 1) row.appendChild(btn('↓', move('down'), 't-btn small'));
    row.appendChild(
      btn('Borrar', async () => {
        if (!window.confirm(`¿Borrar la ficha «${e.name}»? No se puede deshacer.`)) return;
        await api(`/api/teacher/entities/${e.id}`, undefined, 'DELETE');
        await reloadContent();
      }, 't-btn small danger')
    );
    act.appendChild(row);
    tr.appendChild(act);
    t.appendChild(tr);
  });
  body.appendChild(t);
  void rep;
}

/** Igual que el servidor (server/content.mjs): MAYÚSCULAS, sin tildes, «_» entre palabras. */
function cleanTag(t: string): string {
  return t
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, CONTENT_LIMITS.tag);
}

/** Texto del año a partir del número: -1200 → «1200 a.C.». */
function entityForm(b: TeacherBlock, edit: TeacherEntity | null): void {
  const draft: EntityDraft = edit ? { ...emptyEntity(), ...edit, tags: [...edit.tags] } : emptyEntity();
  // v0.28.0: el glifo es de la entidad. Quién usa cada uno en este bloque y en los demás
  const others = (state.content?.blocks ?? []).flatMap((x) => x.entities.filter((e) => e.id !== edit?.id).map((e) => ({ e, block: x })));
  const twinOf = (name: string) => (entityKey(name) ? others.find((o) => entityKey(o.e.name) === entityKey(name)) : undefined);
  const userOf = (symbol: string) => {
    const same = others.filter((o) => o.e.symbol === symbol && entityKey(o.e.name) !== entityKey(draft.name));
    return same.find((o) => o.block.id === b.id) ?? same[0];
  };
  if (!edit) draft.symbol = GLYPHS.find((g) => !userOf(g)) ?? GLYPHS[0];
  modal(edit ? `Editar ficha — ${edit.name}` : `Nueva ficha — ${b.name}`, (card, close) => {
    card.classList.add('t-wide');
    const cols = h('div', 't-editor');
    const form = h('div', 't-editor-form');
    const side = h('div', 't-editor-side');
    cols.appendChild(form);
    cols.appendChild(side);
    card.appendChild(cols);
    const warnBox = h('div');
    const refresh = () => {
      side.innerHTML = '';
      side.appendChild(h('div', 't-block-title', 'Vista previa de la página del Códice'));
      side.appendChild(codexPreview(draft));
      warnBox.innerHTML = '';
      const w = entityWarnings(draft);
      if (w.length) warnBox.appendChild(warningList(w));
    };
    const textIn = (label: string, key: keyof EntityDraft, max: number, placeholder = '') => {
      const i = input('text', placeholder, String(draft[key] ?? ''));
      i.className = 't-input';
      i.maxLength = max;
      i.addEventListener('input', () => {
        (draft as unknown as Record<string, unknown>)[key] = i.value;
        refresh();
      });
      form.appendChild(field(label, i));
      return i;
    };
    const area = (label: string, key: 'codexText' | 'summary', max: number, rows: number, placeholder: string) => {
      const a = h('textarea', 't-input');
      a.rows = rows;
      a.maxLength = max;
      a.placeholder = placeholder;
      a.value = draft[key];
      a.addEventListener('input', () => {
        draft[key] = a.value;
        refresh();
      });
      form.appendChild(field(label, a));
    };
    const select = (label: string, options: [string, string][], value: string, set: (v: string) => void) => {
      const s = h('select', 't-input');
      for (const [v, t] of options) {
        const o = h('option', '', t);
        o.value = v;
        if (v === value) o.selected = true;
        s.appendChild(o);
      }
      s.addEventListener('change', () => {
        set(s.value);
        refresh();
      });
      return field(label, s);
    };

    form.appendChild(h('div', 't-block-title', 'Identidad'));
    const nameIn = textIn('Nombre', 'name', CONTENT_LIMITS.name, 'Cultura Chavín');
    textIn('Nombre corto (tablas y notas)', 'shortName', CONTENT_LIMITS.shortName, 'Chavín');
    const glyphs = h('div');
    const glyphNote = h('div', 't-glyph-note');
    const paintGlyphs = () => {
      glyphs.innerHTML = '';
      for (const group of new Set(GLYPH_LIBRARY.map((g) => g.group))) {
        glyphs.appendChild(h('div', 't-glyph-group', group));
        const grid = h('div', 't-glyph-grid');
        for (const g of GLYPH_LIBRARY.filter((x) => x.group === group)) {
          const user = userOf(g.char);
          const gb = btn(g.char, () => {
            draft.symbol = g.char;
            paintGlyphs();
            refresh();
          }, `t-glyph-btn${draft.symbol === g.char ? ' active' : ''}${user ? ' used' : ''}`);
          gb.title = user ? `${g.name} — lo usa ${user.e.name}` : g.name;
          gb.setAttribute('aria-label', gb.title);
          gb.setAttribute('aria-pressed', String(draft.symbol === g.char));
          gb.style.color = draft.color;
          grid.appendChild(gb);
        }
        glyphs.appendChild(grid);
      }
      const twin = twinOf(draft.name);
      const user = userOf(draft.symbol);
      glyphNote.textContent = [
        `Elegido: ${glyphOf(draft.symbol)?.name ?? '—'}.`,
        user ? `⚠️ Ya es el glifo de ${user.e.name} («${user.block.name}»): conviene otro.` : '',
        twin ? `${twin.e.name} también está en «${twin.block.name}»: las dos llevan siempre el mismo glifo y color; si lo cambias aquí, cambia allá.` : ''
      ].filter(Boolean).join(' ');
    };
    paintGlyphs();
    // Sin <label>: un clic entre los botones elegiría el primero
    const glyphField = h('div', 't-field');
    glyphField.appendChild(h('span', '', 'Glifo'));
    glyphField.append(glyphs, glyphNote);
    form.appendChild(glyphField);
    const colorIn = input('color', '', draft.color);
    nameIn.addEventListener('input', () => {
      // La misma entidad en otro bloque ya tiene glifo: se toma ese
      const twin = twinOf(draft.name);
      if (twin) {
        draft.symbol = twin.e.symbol;
        draft.color = twin.e.color;
        colorIn.value = draft.color;
      }
      paintGlyphs();
      refresh();
    });
    colorIn.addEventListener('input', () => {
      draft.color = colorIn.value;
      paintGlyphs();
      refresh();
    });
    form.appendChild(field('Color del glifo', colorIn));

    form.appendChild(h('div', 't-block-title', 'Orden y época'));
    const orderIn = input('number', '1', String(draft.order));
    orderIn.className = 't-input';
    orderIn.min = '1';
    orderIn.max = '99';
    orderIn.addEventListener('input', () => {
      draft.order = Math.min(99, Math.max(1, Math.round(Number(orderIn.value) || 1)));
      refresh();
    });
    form.appendChild(field('Orden (1 = más antiguo; mismo número = misma época)', orderIn));
    textIn('Periodo', 'periodName', CONTENT_LIMITS.periodName, 'Horizonte Temprano');
    const yearIn = input('number', '-1200 (negativo = a.C.)', draft.year === null ? '' : String(draft.year));
    yearIn.className = 't-input';
    yearIn.addEventListener('input', () => {
      const v = yearIn.value.trim() === '' ? null : Math.round(Number(yearIn.value));
      draft.year = v === null || !Number.isFinite(v) ? null : Math.min(2100, Math.max(-10000, v));
      if (draft.year !== null) draft.era = draft.year < 0 ? 'AC' : 'DC';
      refresh();
    });
    form.appendChild(field('Año aproximado (negativo = a.C.)', yearIn));
    textIn('Texto del año (si lo dejas vacío se arma solo)', 'yearLabel', CONTENT_LIMITS.yearLabel, '1200 a.C.');

    form.appendChild(h('div', 't-block-title', 'Etiquetas'));
    const dims = h('div', 't-row');
    dims.appendChild(select('Región', [['', '—'], ['COSTA', 'Costa'], ['SIERRA', 'Sierra']], draft.region ?? '', (v) => (draft.region = (v || null) as EntityDraft['region'])));
    dims.appendChild(select('Zona', [['', '—'], ['NORTE', 'Norte'], ['CENTRO', 'Centro'], ['SUR', 'Sur']], draft.zona ?? '', (v) => (draft.zona = (v || null) as EntityDraft['zona'])));
    dims.appendChild(select('Era', [['AC', 'a.C.'], ['DC', 'd.C.']], draft.era, (v) => (draft.era = v as EntityDraft['era'])));
    form.appendChild(dims);
    const tagsIn = input('text', 'PREINCA, TEXTILERIA (separadas por comas)', draft.tags.join(', '));
    tagsIn.className = 't-input';
    tagsIn.addEventListener('input', () => {
      draft.tags = tagsIn.value
        .split(',')
        .map((t) => cleanTag(t))
        .filter(Boolean)
        .slice(0, CONTENT_LIMITS.tags);
      refresh();
    });
    form.appendChild(field('Etiquetas libres', tagsIn));

    form.appendChild(h('div', 't-block-title', 'Vínculos'));
    textIn('Reliquia u obra (vínculo 1 a 1)', 'relicName', CONTENT_LIMITS.relicName, 'Lanzón de Piedra');
    textIn('Ícono de la reliquia (un emoji)', 'relicIcon', CONTENT_LIMITS.relicIcon, '🗿');
    textIn('Hito', 'hito', CONTENT_LIMITS.hito, 'Templo de Chavín de Huántar');

    form.appendChild(h('div', 't-block-title', 'Textos'));
    area('Resumen (una o dos líneas)', 'summary', CONTENT_LIMITS.summary, 2, 'Lo esencial, como lo diría la hoja clave.');
    area('Texto del Códice', 'codexText', CONTENT_LIMITS.codexText, 6, 'Lo que el alumno lee en su hoja del Códice. Deja una línea en blanco entre párrafos.');
    textIn('Pista poética', 'hint', CONTENT_LIMITS.hint, 'Donde el jaguar mira desde la piedra…');
    textIn('Frase del Muro del Cronista (palabras escondidas entre llaves)', 'wall', CONTENT_LIMITS.wall, 'La cultura {Chavín} levantó el {Lanzón de Piedra}.');

    form.appendChild(warnBox);
    const msg = h('div', 't-msg');
    const saveAs = (publish: boolean) => async () => {
      msg.textContent = '';
      if (publish && entityWarnings(draft).some((w) => w.level === 'error')) {
        msg.textContent = 'Corrige los errores marcados con ⛔ antes de publicar (puedes guardarla como borrador).';
        return;
      }
      try {
        const payload = { ...draft, publish };
        if (edit) await api(`/api/teacher/entities/${edit.id}`, payload, 'PUT');
        else await api(`/api/teacher/blocks/${b.id}/entities`, payload);
        close();
        await reloadContent();
      } catch (err) {
        msg.textContent = errMsg(err);
      }
    };
    const row = h('div', 't-row');
    row.appendChild(btn('Publicar', saveAs(true), 't-btn primary'));
    row.appendChild(btn('Guardar borrador', saveAs(false)));
    row.appendChild(btn('Cancelar', close));
    form.appendChild(row);
    form.appendChild(msg);
    if (edit?.reviewNote) form.insertBefore(h('div', 't-msg', `↩️ El equipo del juego la devolvió: ${edit.reviewNote}`), form.firstChild);
    form.appendChild(h('p', 't-muted', 'Al publicar, la ficha pasa a revisión del equipo del juego y entra al juego cuando la aprueban. Si la publicas sin cambios, sigue aprobada.'));
    refresh();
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
