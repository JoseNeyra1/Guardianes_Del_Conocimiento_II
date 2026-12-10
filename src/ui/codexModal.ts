import { BALANCE } from '../data/balanceConfig';
import {
  CODEX_PAGES,
  CODEX_SECTIONS,
  pagesOfSection,
  type CodexArtRef,
  type CodexPage,
  type CodexSectionId
} from '../data/codexPages';
import { SKILL_CATALOG } from '../data/skillCatalog';
import { HIST_BLOCKS, TOPIC_BY_ID, formatYear } from '../data/history';
import { session } from '../game/session';
import { chosenClass } from '../game/runContext';
import { createRunState, type RunState } from '../rules/runState';
import { sfx } from '../game/soundFx';
import { affinityTierFromPages, globalCodexPct, markPageRead, sectionProgress } from '../rules/codexBook';
import { gameEvents } from '../game/gameEvents';
import {
  getBossGuardianArt,
  getBossSealsArt,
  getCodexCoverArt,
  getFourCulturesShowcaseArt,
  getPageArrowArt,
  getPuzzleMechanicsArt,
  getRelicArt
} from './codexArt';
import { isGamePanelOpen } from './gamePanel';
import { paginateHtml, takePendingImages, type PageBox } from './codexPaginate';
import { chronologyPageHtml, regionsPageHtml, relicsPageHtml } from '../data/codexKeyPages';
import { escapeHtml, fichaPageHtml, fichaPageId, type MatchContent } from '../data/codexContent';
import type { CodexEntity } from '../data/codexEntities';

/**
 * v0.25.3: el contenido de la clase con que se arma la partida (lo enlaza la escena de juego).
 * Con él, las hojas clave listan las fichas del profesor y aparece la sección «Fichas de la clase».
 */
let contentSource: (() => MatchContent | null) | null = null;
export function bindCodexContent(source: () => MatchContent | null): void {
  contentSource = source;
}
function classContent(): MatchContent | null {
  return contentSource?.() ?? null;
}

/** Las hojas clave con las fichas de la clase (las de esta semana y las de repaso). */
function keyPageHtml(page: CodexPage): string {
  const c = classContent();
  if (!c) return page.html;
  const list = [...c.entities, ...c.review];
  if (page.id === 'hoja_cronologia') return chronologyPageHtml(list);
  if (page.id === 'hoja_regiones') return regionsPageHtml(list, true);
  if (page.id === 'hoja_reliquias') return relicsPageHtml(list);
  return page.html;
}

function fichaHtml(e: CodexEntity | undefined): string {
  if (!e) return `<p class="codex-p" style="opacity:.5;text-align:center;margin-top:40%">— fin de la sección —</p>`;
  return `
    <div class="codex-section-subtitle">Fichas de la clase</div>
    <h2 class="codex-entry-title">${escapeHtml(e.name)}</h2>
    ${fichaPageHtml(e)}`;
}

/**
 * v0.11.6: de qué run lee el Códice (la de la partida en curso; la escena de juego la enlaza).
 * Sin partida todavía, una run vacía de la clase elegida.
 */
let runSource: (() => RunState) | null = null;
let emptyRun: RunState | null = null;
export function bindCodexRun(source: () => RunState): void {
  runSource = source;
}
function codexRun(): RunState {
  if (runSource) return runSource();
  return (emptyRun ??= createRunState(chosenClass()));
}

/**
 * EL CÓDICE v0.6 — libro de hojas COLECCIONABLES (estilo Patchouli).
 * Empieza vacío: cada hoja se consigue en cofres, el Santuario o el atril de inicio.
 * Las hojas que faltan se ven como huecos; las hojas clave muestran su título para saber qué buscar.
 * Una hoja cuenta como "leída" (telemetría) tras estar BALANCE.codex.minReadSeconds en pantalla.
 */

interface CodexSpread {
  id: string;
  section: CodexSectionId | 'index' | 'cronica' | 'clase';
  left: () => string;
  right: () => string;
  pageIds: string[];
}

let currentSpreadIdx = 0;
let readTimer: number | null = null;

function artFor(ref?: CodexArtRef): string {
  if (!ref) return '';
  if (ref === 'cover') return getCodexCoverArt();
  if (ref === 'cultures') return getFourCulturesShowcaseArt();
  if (ref === 'puzzles') return getPuzzleMechanicsArt();
  if (ref === 'seals') return getBossSealsArt();
  if (ref === 'guardian') return getBossGuardianArt();
  return getRelicArt(ref.split(':')[1] as 'chavin' | 'paracas' | 'mochica' | 'inca');
}

function sectionTitle(id: CodexSectionId): string {
  return CODEX_SECTIONS.find((s) => s.id === id)?.title ?? id;
}

function pageHtml(page: CodexPage | undefined): string {
  if (!page) {
    return `<p class="codex-p" style="opacity:.5;text-align:center;margin-top:40%">— fin de la sección —</p>`;
  }
  const run = codexRun();
  const owned = run.pagesOwned.includes(page.id);
  if (!owned) {
    return `
      <div class="codex-missing">
        <div class="codex-missing-icon">📜</div>
        <div class="codex-section-subtitle">${sectionTitle(page.section)}</div>
        ${
          page.isKey
            ? `<h3 class="codex-entry-title" style="font-size:18px">Hoja clave: «${page.title}»</h3>
               <p class="codex-p">Esta hoja la necesita un acertijo o un jefe. Está garantizada en un cofre <strong>antes</strong> de la sala que la pide. Si el Pilar te avisa, mira la sala marcada con ★ en el minimapa.</p>`
            : `<h3 class="codex-entry-title" style="font-size:18px">Hoja perdida</h3>
               <p class="codex-p">Ábrela en cofres de tesoro, salas secretas o cofres de recompensa.</p>`
        }
      </div>`;
  }
  const art = page.art
    ? `<div class="codex-art-box"><img src="${artFor(page.art)}" alt="${page.title}" /></div>`
    : '';
  const read = run.pagesRead.includes(page.id) ? '' : ' <span class="codex-new-badge">NUEVA</span>';
  return `
    <div class="codex-section-subtitle">${sectionTitle(page.section)}${page.isKey ? ' · 🗝️ Hoja clave' : ''}</div>
    <h2 class="codex-entry-title">${page.title}${read}</h2>
    ${art}
    ${keyPageHtml(page)}`;
}

/** v0.5.0: hoja de la Crónica del Perú (un tema del temario del curso). */
function cronicaPageHtml(topicId: number | undefined): string {
  const topic = topicId === undefined ? undefined : TOPIC_BY_ID[topicId];
  if (!topic) {
    return `<p class="codex-p" style="opacity:.5;text-align:center;margin-top:40%">— fin de la Crónica —</p>`;
  }
  const block = HIST_BLOCKS.find((b) => b.id === topic.block);
  const events =
    topic.events.length > 0
      ? `<div class="codex-section-subtitle">Fechas clave</div><ul class="codex-p" style="margin:4px 0 0 18px;padding:0">${topic.events
          .map(([label, year]) => `<li><strong>${formatYear(year)}</strong> — ${label}</li>`)
          .join('')}</ul>`
      : '';
  return `
    <div class="codex-section-subtitle">📜 Crónica del Perú · ${block?.title ?? ''}</div>
    <h2 class="codex-entry-title">Tema ${topic.id}: ${topic.title}</h2>
    <p class="codex-p" style="font-style:italic">${topic.period}</p>
    <p class="codex-p">${topic.summary}</p>
    ${events}`;
}

function cronicaEmptyHtml(): string {
  return `
    <div class="codex-missing">
      <div class="codex-missing-icon">📜</div>
      <h3 class="codex-entry-title" style="font-size:18px">Crónica del Perú</h3>
      <p class="codex-p">Al llegar a cada piso recibes <strong>2 hojas nuevas</strong> con temas de la historia del Perú. Léelas en esta sección del Códice.</p>
    </div>`;
}

function progressBar(owned: number, total: number, color: string): string {
  const pct = total === 0 ? 0 : Math.round((owned / total) * 100);
  return `<div class="codex-progress"><div class="codex-progress-fill" style="width:${pct}%;background:${color}"></div></div>`;
}

function indexLeft(): string {
  const run = codexRun();
  const pct = Math.round(globalCodexPct(run) * 100);
  const owned = CODEX_PAGES.filter((p) => run.pagesOwned.includes(p.id)).length;
  return `
    <h2 class="codex-entry-title">El Códice</h2>
    <div class="codex-art-box">
      <img src="${getCodexCoverArt()}" alt="Cofre y Glifos del Códice" />
    </div>
    <p class="codex-p">El libro empieza <strong>vacío</strong>. Cada cofre te da una hoja. Las <strong>hojas clave</strong> (Guía del Guardián) resuelven acertijos y jefes; las <strong>hojas culturales</strong> potencian tus habilidades.</p>
    <div class="codex-section-subtitle">Progreso del libro: ${owned}/${CODEX_PAGES.length} hojas (${pct}%)</div>
    ${progressBar(owned, CODEX_PAGES.length, '#b45309')}
    <p class="codex-p" style="font-size:12px">Cada % del libro aumenta el maná que ganas por golpe de espada.</p>`;
}

function indexRight(spreads: CodexSpread[]): string {
  const run = codexRun();
  const rows = CODEX_SECTIONS.map((s) => {
    const prog = sectionProgress(run, s.id);
    const target = spreads.findIndex((sp) => sp.section === s.id);
    const skill = SKILL_CATALOG.find((k) => k.affinity === s.id && k.classId === run.classId);
    const tier = skill ? affinityTierFromPages(prog.owned) : null;
    const affinity = skill
      ? `<div style="font-size:11px;color:#3d2c1d">${skill.icon} ${skill.name} [${skill.key}] · Tier ${tier} · +${Math.round(
          prog.owned * BALANCE.codex.damagePerAffinityPage * 100
        )}% daño</div>`
      : '';
    return `
      <button class="codex-index-item" data-goto-spread="${target}" type="button">
        <span style="flex:1;text-align:left">${s.icon} ${s.title}${affinity}${progressBar(prog.owned, prog.total, s.color)}</span>
        <span class="codex-index-pg">${prog.owned}/${prog.total}</span>
      </button>`;
  }).join('');
  const claseIdx = spreads.findIndex((sp) => sp.section === 'clase');
  const fichasN = classContent()?.entities.length ?? 0;
  const clase =
    claseIdx >= 0
      ? `
      <button class="codex-index-item" data-goto-spread="${claseIdx}" type="button">
        <span style="flex:1;text-align:left">🏫 Fichas de la clase<div style="font-size:11px;color:#3d2c1d">Lo que preparó tu profesor: las salas de acertijo usan estas fichas</div></span>
        <span class="codex-index-pg">${fichasN}</span>
      </button>`
      : '';
  const cronicaIdx = spreads.findIndex((sp) => sp.section === 'cronica');
  const cronOwned = run.cronica.length;
  const cronTotal = session.pool.topics.length;
  const cronica = `
      <button class="codex-index-item" data-goto-spread="${cronicaIdx}" type="button">
        <span style="flex:1;text-align:left">📜 Crónica del Perú<div style="font-size:11px;color:#3d2c1d">Temas de historia de esta partida · las preguntas salen de aquí</div>${progressBar(cronOwned, cronTotal, '#7c2d12')}</span>
        <span class="codex-index-pg">${cronOwned}/${cronTotal}</span>
      </button>`;
  return `
    <div class="codex-section-subtitle">Secciones</div>
    <p class="codex-p" style="font-size:12px">Afinidad: ${BALANCE.codex.tier2Pages} hojas de una cultura = Tier II de su habilidad; ${BALANCE.codex.tier3Pages} hojas = Tier III.</p>
    <div class="codex-index-list">${clase}${cronica}${rows}</div>`;
}

/** v0.26.4: una hoja del Códice (antes de repartirla en páginas del libro). */
interface CodexSheetSrc {
  html: () => string;
  pageId?: string;
}

/**
 * v0.26.4: el tamaño de una página del libro, para repartir lo que no cabe. Sin libro abierto, o en
 * pantallas angostas (una sola columna que se desplaza), no se reparte.
 */
function pageBox(): PageBox | null {
  if (typeof document === 'undefined') return null; // pruebas sin navegador
  const inner = document.getElementById('codex-left-content');
  const host = inner?.parentElement;
  if (!inner || !host || !isCodexOpen() || !window.matchMedia('(min-width: 761px)').matches) return null;
  return { width: inner.clientWidth, height: inner.clientHeight, host };
}

/**
 * Las hojas de una sección, repartidas en páginas del libro y emparejadas de a dos (izquierda y
 * derecha). Cada sección empieza en una doble página nueva; si queda una página suelta, se cierra con
 * `filler`.
 */
function sectionSpreads(section: CodexSpread['section'], sources: CodexSheetSrc[], filler: () => string, box: PageBox | null): CodexSpread[] {
  const sheets: { html: string; pageId?: string }[] = [];
  for (const src of sources) for (const html of paginateHtml(src.html(), box)) sheets.push({ html, pageId: src.pageId });
  const out: CodexSpread[] = [];
  for (let i = 0; i < sheets.length; i += 2) {
    const a = sheets[i];
    const b = sheets[i + 1];
    const right = b ? b.html : filler();
    out.push({
      id: `${section}_${i}`,
      section,
      left: () => a.html,
      right: () => right,
      pageIds: [...new Set([a.pageId, b?.pageId].filter((x): x is string => Boolean(x)))]
    });
  }
  return out;
}

const END_OF_SECTION = () => `<p class="codex-p" style="opacity:.5;text-align:center;margin-top:40%">— fin de la sección —</p>`;

function buildSpreads(): CodexSpread[] {
  const box = pageBox();
  const spreads: CodexSpread[] = [];
  for (const s of CODEX_SECTIONS) {
    const pages = pagesOfSection(s.id);
    spreads.push(...sectionSpreads(s.id, pages.map((p) => ({ html: () => pageHtml(p), pageId: p.id })), END_OF_SECTION, box));
  }
  // v0.25.3: lo que escribió el profesor para cada ficha de esta semana (siempre a mano, no se busca)
  const fichas = classContent()?.entities ?? [];
  spreads.push(...sectionSpreads('clase', fichas.map((e) => ({ html: () => fichaHtml(e), pageId: fichaPageId(e.id) })), END_OF_SECTION, box));
  // v0.5.0: Crónica del Perú, en orden del temario
  const topics = [...codexRun().cronica].sort((a, b) => a - b);
  if (topics.length === 0) {
    spreads.push({ id: 'cronica_0', section: 'cronica', left: cronicaEmptyHtml, right: () => cronicaPageHtml(undefined), pageIds: [] });
  } else {
    spreads.push(...sectionSpreads('cronica', topics.map((t) => ({ html: () => cronicaPageHtml(t) })), () => cronicaPageHtml(undefined), box));
  }
  // v0.26.4: el índice también se reparte si no cabe. Sus botones llevan a las secciones, que se corren
  // tantas dobles páginas como ocupe el índice: se calcula de nuevo si cambia ese número.
  const left = paginateHtml(indexLeft(), box);
  let count = 1;
  let indexSheets: string[] = [];
  for (let pass = 0; pass < 3; pass++) {
    const placeholder: CodexSpread = { id: 'index', section: 'index', left: () => '', right: () => '', pageIds: [] };
    indexSheets = [...left, ...paginateHtml(indexRight([...Array.from({ length: count }, () => placeholder), ...spreads]), box)];
    const need = Math.ceil(indexSheets.length / 2);
    if (need === count) break;
    count = need;
  }
  const index: CodexSpread[] = [];
  for (let i = 0; i < indexSheets.length; i += 2) {
    const a = indexSheets[i];
    const b = indexSheets[i + 1] ?? '';
    index.push({ id: i === 0 ? 'index' : `index_${i}`, section: 'index', left: () => a, right: () => b, pageIds: [] });
  }
  return [...index, ...spreads];
}

// v0.26.4: se arma al abrir el libro (repartir las hojas necesita la página en pantalla)
let spreadsCache: CodexSpread[] = [];

function scheduleReadTracking(spread: CodexSpread): void {
  if (readTimer !== null) window.clearTimeout(readTimer);
  readTimer = window.setTimeout(() => {
    readTimer = null;
    if (!isCodexOpen()) return;
    const run = codexRun();
    let changed = false;
    for (const id of spread.pageIds) {
      if (run.pagesOwned.includes(id) && markPageRead(run, id)) {
        gameEvents.emit('page-read', { pageId: id, level: run.level, floor: run.floor });
        changed = true;
      }
    }
    if (changed) {
      gameEvents.emit('codex-progress', { pct: Math.round(globalCodexPct(run) * 100), read: run.pagesRead.length });
      renderCodexContent();
    }
  }, BALANCE.codex.minReadSeconds * 1000);
}

function goTo(idx: number): void {
  if (idx < 0 || idx >= spreadsCache.length || idx === currentSpreadIdx) return;
  currentSpreadIdx = idx;
  sfx.puzzleStepOk();
  renderCodexContent();
}

export function initCodexModal(onToggleChange?: (open: boolean) => void): void {
  const modal = document.getElementById('codex-modal');
  const closeBtn = document.getElementById('codex-close-btn');
  const indexBtn = document.getElementById('codex-index-btn');
  const prevBtn = document.getElementById('codex-prev-btn');
  const nextBtn = document.getElementById('codex-next-btn');
  const prevImg = document.getElementById('codex-prev-img') as HTMLImageElement | null;
  const nextImg = document.getElementById('codex-next-img') as HTMLImageElement | null;

  if (prevImg) prevImg.src = getPageArrowArt('prev');
  if (nextImg) nextImg.src = getPageArrowArt('next');

  if (modal && closeBtn) {
    closeBtn.addEventListener('click', () => setCodexOpen(false, onToggleChange));
    indexBtn?.addEventListener('click', () => goTo(0));
    prevBtn?.addEventListener('click', () => goTo(currentSpreadIdx - 1));
    nextBtn?.addEventListener('click', () => goTo(currentSpreadIdx + 1));
    modal.addEventListener('click', (ev) => {
      if (ev.target === modal) setCodexOpen(false, onToggleChange);
    });
  }

  // Eventos de cierre para el pergamino emergente del Pilar del Problema
  const noteModal = document.getElementById('puzzle-note-modal');
  const noteCloseBtn = document.getElementById('puzzle-note-close-btn');
  noteCloseBtn?.addEventListener('click', () => closePuzzleNoteModal());
  noteModal?.addEventListener('click', (ev) => {
    if (ev.target === noteModal) closePuzzleNoteModal();
  });

  window.addEventListener('keydown', (ev) => {
    // No interferir con campos de texto (semilla) ni con los paneles de juego (nivel, tienda…)
    const target = ev.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) return;
    if (isGamePanelOpen()) return;

    if (ev.key === 'Tab' || ev.key === 'c' || ev.key === 'C') {
      ev.preventDefault();
      if (isPuzzleNoteModalOpen()) closePuzzleNoteModal();
      toggleCodex(onToggleChange);
      return;
    }

    if (isCodexOpen()) {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        setCodexOpen(false, onToggleChange);
      } else if (ev.key === 'ArrowLeft' || ev.key === 'a' || ev.key === 'A') {
        ev.preventDefault();
        goTo(currentSpreadIdx - 1);
      } else if (ev.key === 'ArrowRight' || ev.key === 'd' || ev.key === 'D') {
        ev.preventDefault();
        goTo(currentSpreadIdx + 1);
      }
      return;
    }

    if (isPuzzleNoteModalOpen() && ev.key === 'Escape') {
      ev.preventDefault();
      closePuzzleNoteModal();
    }
  });
}

export function isCodexOpen(): boolean {
  const modal = document.getElementById('codex-modal');
  return Boolean(modal && !modal.classList.contains('hidden'));
}

export function toggleCodex(onToggleChange?: (open: boolean) => void): boolean {
  const next = !isCodexOpen();
  setCodexOpen(next, onToggleChange);
  return next;
}

// v0.25.0: cuánto tiempo está abierto el Códice y cuánto en cada doble página (telemetría del aula)
let openedAt: number | null = null;
let spreadSince = 0;
let spreadShown: CodexSpread | null = null;
let readLog: { id: string; pages: string[]; ms: number }[] = [];

/** Suma el tiempo de la doble página que se estaba viendo. */
function logSpreadTime(now: number): void {
  if (!spreadShown) return;
  const ms = now - spreadSince;
  const entry = readLog.find((x) => x.id === spreadShown!.id);
  if (entry) entry.ms += ms;
  else readLog.push({ id: spreadShown.id, pages: spreadShown.pageIds, ms });
  spreadSince = now;
}

/** v0.25.0: el Códice se cierra (o se va la página): sale el evento con los tiempos. */
export function flushCodexReading(): void {
  if (openedAt === null) return;
  const now = Date.now();
  logSpreadTime(now);
  const ms = now - openedAt;
  const spreads = readLog.filter((x) => x.ms >= 250).map((x) => ({ ...x, ms: Math.round(x.ms) }));
  openedAt = null;
  spreadShown = null;
  readLog = [];
  gameEvents.emit('codex-closed', { ms: Math.round(ms), spreads });
}

export function setCodexOpen(open: boolean, onToggleChange?: (open: boolean) => void): void {
  const modal = document.getElementById('codex-modal');
  if (!modal) return;
  if (open) {
    if (openedAt === null) {
      openedAt = Date.now();
      spreadSince = openedAt;
      spreadShown = null;
      readLog = [];
    }
    modal.classList.remove('hidden');
    renderCodexContent();
  } else {
    if (!modal.classList.contains('hidden')) flushCodexReading();
    modal.classList.add('hidden');
    if (readTimer !== null) {
      window.clearTimeout(readTimer);
      readTimer = null;
    }
  }
  onToggleChange?.(open);
}

/** Abre el libro directamente en la hoja indicada (p. ej. al recoger una hoja nueva). */
/** v0.26.4: la hoja que hay que mostrar al abrir (se busca ya repartida, con el libro en pantalla). */
let pendingPageId: string | null = null;

export function openCodexAtPage(pageId: string): void {
  pendingPageId = pageId;
  if (isCodexOpen()) renderCodexContent();
  else setCodexOpen(true);
}

function renderCodexContent(): void {
  const leftEl = document.getElementById('codex-left-content');
  const rightEl = document.getElementById('codex-right-content');
  const prevBtn = document.getElementById('codex-prev-btn');
  const nextBtn = document.getElementById('codex-next-btn');
  const leftNum = document.getElementById('codex-page-num-left');
  const rightNum = document.getElementById('codex-page-num-right');
  const indexBtn = document.getElementById('codex-index-btn');
  if (!leftEl || !rightEl) return;

  spreadsCache = buildSpreads();
  if (pendingPageId !== null) {
    const idx = spreadsCache.findIndex((s) => s.pageIds.includes(pendingPageId!));
    if (idx >= 0) currentSpreadIdx = idx;
    pendingPageId = null;
  }
  currentSpreadIdx = Math.min(Math.max(0, currentSpreadIdx), spreadsCache.length - 1);
  const spread = spreadsCache[currentSpreadIdx];
  // v0.25.0: cambió la doble página: se anota cuánto estuvo en la anterior
  if (openedAt !== null && spreadShown?.id !== spread.id) {
    logSpreadTime(Date.now());
    spreadShown = spread;
  }
  leftEl.innerHTML = spread.left();
  rightEl.innerHTML = spread.right();
  leftEl.scrollTop = 0;
  rightEl.scrollTop = 0;

  [leftEl, rightEl].flatMap((side) => [...side.querySelectorAll<HTMLButtonElement>('[data-goto-spread]')]).forEach((btn) => {
    btn.addEventListener('click', () => goTo(Number(btn.dataset.gotoSpread)));
  });

  if (leftNum) leftNum.textContent = `Pág. ${currentSpreadIdx * 2 + 1}`;
  if (rightNum) rightNum.textContent = `Pág. ${currentSpreadIdx * 2 + 2}`;
  prevBtn?.classList.toggle('invisible', currentSpreadIdx <= 0);
  nextBtn?.classList.toggle('invisible', currentSpreadIdx >= spreadsCache.length - 1);
  if (indexBtn) indexBtn.style.opacity = currentSpreadIdx === 0 ? '0.65' : '1';

  if (isCodexOpen()) scheduleReadTracking(spread);

  // v0.26.4: si alguna imagen no estaba lista, la hoja se midió sin ella: se vuelve a repartir al cargar
  const waiting = takePendingImages();
  if (waiting.length && isCodexOpen()) {
    let left = waiting.length;
    const again = () => {
      if (--left === 0 && isCodexOpen()) renderCodexContent();
    };
    for (const img of waiting) {
      if (img.complete && img.naturalHeight > 0) again();
      else {
        img.addEventListener('load', again, { once: true });
        img.addEventListener('error', again, { once: true });
      }
    }
  }
}

// v0.26.4: al cambiar el tamaño de la ventana cambia lo que entra en cada página
let resizeTimer: number | null = null;
if (typeof window !== 'undefined') window.addEventListener('resize', () => {
  if (resizeTimer !== null) window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    resizeTimer = null;
    if (isCodexOpen()) renderCodexContent();
  }, 150);
});

/* ============================================================================
 * MODAL DEL PILAR DEL PROBLEMA
 * ============================================================================ */
export function isPuzzleNoteModalOpen(): boolean {
  const el = document.getElementById('puzzle-note-modal');
  return Boolean(el && !el.classList.contains('hidden'));
}

export function openPuzzleNoteModal(title: string, text: string, subHint: string): void {
  const modal = document.getElementById('puzzle-note-modal');
  const titleEl = document.getElementById('puzzle-note-title');
  const bodyEl = document.getElementById('puzzle-note-body');
  const hintEl = document.getElementById('puzzle-note-hint');
  if (!modal || !titleEl || !bodyEl || !hintEl) return;

  titleEl.textContent = `🗿 ${title}`;
  bodyEl.textContent = text;
  hintEl.textContent = `${subHint}  ·  Pulsa [E] o [ESC] para cerrar.`;
  modal.classList.remove('hidden');
}

export function closePuzzleNoteModal(): void {
  const modal = document.getElementById('puzzle-note-modal');
  if (!modal) return;
  modal.classList.add('hidden');
}

export function hideNoteBanner(): void {
  closePuzzleNoteModal();
}
