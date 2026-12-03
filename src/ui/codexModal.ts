import { BOSS_SEALS, CULTURE_GLYPHS } from '../data/codexData';
import { sfx } from '../game/soundFx';
import {
  getBossGuardianArt,
  getBossSealsArt,
  getCodexCoverArt,
  getFourCulturesShowcaseArt,
  getPageArrowArt,
  getPuzzleMechanicsArt,
  getRelicArt
} from './codexArt';

interface CodexSpread {
  id: string;
  indexTitle: string;
  leftHtml: () => string;
  rightHtml: () => string;
}

let currentSpreadIdx = 0;

function findCulture(id: string) {
  return CULTURE_GLYPHS.find((c) => c.id === id)!;
}

const CODEX_SPREADS: CodexSpread[] = [
  // SPREAD 0: ÍNDICE GENERAL (Págs. 1–2)
  {
    id: 'indice',
    indexTitle: 'Índice General',
    leftHtml: () => `
      <h2 class="codex-entry-title">El Códice</h2>
      <p class="codex-p">
        Compendio arcano-histórico hallado en las cámaras subterráneas. Sus páginas registran las cuatro grandes eras andinas y los sellos que doblegan a los Guardianes.
      </p>
      <div class="codex-art-box">
        <img src="${getCodexCoverArt()}" alt="Cofre y Glifos del Códice" />
        <span class="codex-art-caption">Cofre Sellado y los 4 Glifos Sagrados</span>
      </div>
      <p class="codex-p">
        En cada sala de acertijo, acércate al <strong>Pilar de Piedra</strong> y pulsa <strong>[E]</strong> para leer el desafío. Luego consulta estas páginas para deducir la respuesta exacta.
      </p>
    `,
    rightHtml: () => `
      <div class="codex-section-subtitle">Índice de Capítulos</div>
      <p class="codex-p">Selecciona un capítulo o pasa las hojas con las flechas de las esquinas inferiores:</p>
      <div class="codex-index-list">
        <button class="codex-index-item" data-goto-spread="1" type="button">
          <span>I. Las Cuatro Eras (Resumen)</span>
          <span class="codex-index-pg">Pág. 3</span>
        </button>
        <button class="codex-index-item" data-goto-spread="2" type="button">
          <span>II. Culturas de la Sierra</span>
          <span class="codex-index-pg">Pág. 5</span>
        </button>
        <button class="codex-index-item" data-goto-spread="3" type="button">
          <span>III. Culturas de la Costa</span>
          <span class="codex-index-pg">Pág. 7</span>
        </button>
        <button class="codex-index-item" data-goto-spread="4" type="button">
          <span>IV. Reliquias y Acertijos</span>
          <span class="codex-index-pg">Pág. 9</span>
        </button>
        <button class="codex-index-item" data-goto-spread="5" type="button">
          <span>V. Sellos Arcanos del Jefe</span>
          <span class="codex-index-pg">Pág. 11</span>
        </button>
        <button class="codex-index-item" data-goto-spread="6" type="button">
          <span>VI. Guardianes y Cataclismo</span>
          <span class="codex-index-pg">Pág. 13</span>
        </button>
      </div>
    `
  },

  // SPREAD 1: LAS CUATRO ERAS — RESUMEN CRONOLÓGICO Y REGIONES (Págs. 3–4)
  {
    id: 'cuatro_eras',
    indexTitle: 'I. Las Cuatro Eras',
    leftHtml: () => `
      <h2 class="codex-entry-title">Cuatro Eras</h2>
      <p class="codex-p">
        Cuatro civilizaciones dejaron sus glifos tallados en las bases <strong>I, II, III y IV</strong>. Su orden cronológico va desde el milenio antiguo (a.C.) hasta la era imperial (d.C.).
      </p>
      <div class="codex-art-box">
        <img src="${getFourCulturesShowcaseArt()}" alt="Las Cuatro Culturas" />
        <span class="codex-art-caption">Chavín · Paracas · Mochica · Imperio Inca</span>
      </div>
      <p class="codex-p">
        En pruebas de <strong>Secuencia</strong>, fíjate bien si el pilar pide pulsar desde la <em>más antigua a la más reciente</em> o a la inversa.
      </p>
    `,
    rightHtml: () => `
      <div class="codex-section-subtitle">Tabla Cronológica y Geográfica</div>
      <table class="codex-mini-table">
        <thead>
          <tr>
            <th>Glifo</th>
            <th>Cultura</th>
            <th>Época / Orden</th>
            <th>Región</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong style="color:#b45309;font-size:15px;">◆</strong></td>
            <td>Chavín</td>
            <td>1200 a.C. (1.ª ant.)</td>
            <td>SIERRA</td>
          </tr>
          <tr>
            <td><strong style="color:#0f766e;font-size:15px;">▲</strong></td>
            <td>Paracas</td>
            <td>700 a.C. (2.ª)</td>
            <td>COSTA</td>
          </tr>
          <tr>
            <td><strong style="color:#be123c;font-size:15px;">●</strong></td>
            <td>Mochica</td>
            <td>150 d.C. (3.ª)</td>
            <td>COSTA</td>
          </tr>
          <tr>
            <td><strong style="color:#6b21a8;font-size:15px;">✦</strong></td>
            <td>Inca</td>
            <td>1438 d.C. (4.ª rec.)</td>
            <td>SIERRA</td>
          </tr>
        </tbody>
      </table>
      <div class="codex-section-subtitle" style="margin-top:12px;">Filtro Rápido (Antorchas)</div>
      <div class="codex-craft-grid">
        <div class="codex-craft-cell">
          <span>⛰️ <strong>SIERRA:</strong> ◆ Chavín, ✦ Inca</span>
        </div>
        <div class="codex-craft-cell">
          <span>🌊 <strong>COSTA:</strong> ▲ Paracas, ● Mochica</span>
        </div>
        <div class="codex-craft-cell">
          <span>⏳ <strong>Era a.C.:</strong> ◆ Chavín, ▲ Paracas</span>
        </div>
        <div class="codex-craft-cell">
          <span>☀️ <strong>Era d.C.:</strong> ● Mochica, ✦ Inca</span>
        </div>
      </div>
    `
  },

  // SPREAD 2: CULTURAS DE LA SIERRA — CHAVÍN E INCA (Págs. 5–6)
  {
    id: 'sierra',
    indexTitle: 'II. Culturas de la Sierra',
    leftHtml: () => {
      const ch = findCulture('chavin');
      return `
        <h2 class="codex-entry-title">Chavín</h2>
        <p class="codex-p">
          <strong>Época:</strong> ${ch.yearLabel} (1.ª más antigua)<br/>
          <strong>Región:</strong> ${ch.region} (Áncash)
        </p>
        <div class="codex-art-box">
          <img src="${getRelicArt('chavin')}" alt="Lanzón de Piedra" />
          <span class="codex-art-caption">Reliquia: Lanzón de Piedra</span>
        </div>
        <p class="codex-p">${ch.summary}</p>
        <div class="codex-diagram-row">
          <span class="codex-glyph-badge" style="color:#b45309;">${ch.symbol}</span>
          <span><strong>Glifo Chavín</strong> ➔ Base del <strong>Lanzón de Piedra</strong></span>
        </div>
      `;
    },
    rightHtml: () => {
      const inc = findCulture('inca');
      return `
        <h2 class="codex-entry-title">Inca</h2>
        <p class="codex-p">
          <strong>Época:</strong> ${inc.yearLabel} (4.ª, más reciente)<br/>
          <strong>Región:</strong> ${inc.region} (Cusco)
        </p>
        <div class="codex-art-box">
          <img src="${getRelicArt('inca')}" alt="Cetro de Inti" />
          <span class="codex-art-caption">Reliquia: Cetro de Inti</span>
        </div>
        <p class="codex-p">${inc.summary}</p>
        <div class="codex-diagram-row">
          <span class="codex-glyph-badge" style="color:#6b21a8;">${inc.symbol}</span>
          <span><strong>Glifo Inca</strong> ➔ Base del <strong>Cetro de Inti</strong></span>
        </div>
      `;
    }
  },

  // SPREAD 3: CULTURAS DE LA COSTA — PARACAS Y MOCHICA (Págs. 7–8)
  {
    id: 'costa',
    indexTitle: 'III. Culturas de la Costa',
    leftHtml: () => {
      const pa = findCulture('paracas');
      return `
        <h2 class="codex-entry-title">Paracas</h2>
        <p class="codex-p">
          <strong>Época:</strong> ${pa.yearLabel} (2.ª más antigua)<br/>
          <strong>Región:</strong> ${pa.region} (Costa Sur)
        </p>
        <div class="codex-art-box">
          <img src="${getRelicArt('paracas')}" alt="Manto Ritual" />
          <span class="codex-art-caption">Reliquia: Manto Ritual</span>
        </div>
        <p class="codex-p">${pa.summary}</p>
        <div class="codex-diagram-row">
          <span class="codex-glyph-badge" style="color:#0f766e;">${pa.symbol}</span>
          <span><strong>Glifo Paracas</strong> ➔ Base del <strong>Manto Ritual</strong></span>
        </div>
      `;
    },
    rightHtml: () => {
      const mo = findCulture('mochica');
      return `
        <h2 class="codex-entry-title">Mochica</h2>
        <p class="codex-p">
          <strong>Época:</strong> ${mo.yearLabel} (3.ª en antigüedad)<br/>
          <strong>Región:</strong> ${mo.region} (Costa Norte)
        </p>
        <div class="codex-art-box">
          <img src="${getRelicArt('mochica')}" alt="Huaco Retrato" />
          <span class="codex-art-caption">Reliquia: Huaco Retrato</span>
        </div>
        <p class="codex-p">${mo.summary}</p>
        <div class="codex-diagram-row">
          <span class="codex-glyph-badge" style="color:#be123c;">${mo.symbol}</span>
          <span><strong>Glifo Mochica</strong> ➔ Base del <strong>Huaco Retrato</strong></span>
        </div>
      `;
    }
  },

  // SPREAD 4: RELIQUIAS Y SALAS DE ACERTIJOS (Págs. 9–10)
  {
    id: 'reliquias_acertijos',
    indexTitle: 'IV. Reliquias y Acertijos',
    leftHtml: () => `
      <h2 class="codex-entry-title">Acertijos</h2>
      <p class="codex-p">
        Toda cámara de acertijo contiene un <strong>Pilar Inscrito</strong> sobre el cofre. Acércate y pulsa <strong>[E]</strong> para leer el problema sin tapar tu vista al caminar.
      </p>
      <div class="codex-art-box">
        <img src="${getPuzzleMechanicsArt()}" alt="Pilar, Antorcha y Pedestal" />
        <span class="codex-art-caption">Pilar [E] · Antorchas · Pedestal con Agarre [E]</span>
      </div>
      <p class="codex-p">
        Resolver al primer intento otorga un cofre <strong>ÉPICO</strong>; fallar degrada la recompensa a Raro o Común.
      </p>
    `,
    rightHtml: () => `
      <div class="codex-section-subtitle">Mapa de Pares: Glifo ↔ Reliquia</div>
      <p class="codex-p">
        Los pilares de reliquia son pesados e inamovibles al chocar: acércate y pulsa <strong>[E]</strong> para <strong>agarrarlos</strong>, llévalos a su base (I–IV) y pulsa <strong>[E]</strong> para encajarlos:
      </p>
      <div class="codex-craft-grid">
        ${CULTURE_GLYPHS.map(
          (g) => `
          <div class="codex-craft-cell">
            <span class="codex-glyph-badge" style="color:${g.color}; border-color:${g.color}; background:#241b13;">${g.symbol}</span>
            <div>
              <div><strong>${g.relicName}</strong></div>
              <div style="font-size:11px;color:#5c4328;">${g.name}</div>
            </div>
          </div>`
        ).join('')}
      </div>
      <p class="codex-p" style="margin-top:10px;">
        Cuando las 4 reliquias reposen en sus glifos creadores, el cofre central se desbloqueará.
      </p>
    `
  },

  // SPREAD 5: SELLOS ARCANOS DEL JEFE (Págs. 11–12)
  {
    id: 'sellos_jefe',
    indexTitle: 'V. Sellos Arcanos',
    leftHtml: () => `
      <h2 class="codex-entry-title">Sellos</h2>
      <p class="codex-p">
        Durante los combates contra Jefes aparecerán cuatro sellos elementales en orbes flotantes o círculos rúnicos sobre el suelo.
      </p>
      <div class="codex-art-box">
        <img src="${getBossSealsArt()}" alt="Los 4 Orbes de Sello" />
        <span class="codex-art-caption">Eclipse (☽) · Obsidiana (⬢) · Aurora (✧) · Ceniza (❖)</span>
      </div>
      <p class="codex-p">
        Golpear un orbe equivocado curará al Jefe. ¡Jamás toques el corrupto <strong>Sello de Ceniza (❖)</strong>!
      </p>
    `,
    rightHtml: () => `
      <div class="codex-section-subtitle">Efecto de Cada Sello</div>
      <div class="codex-craft-grid" style="grid-template-columns: 1fr;">
        ${BOSS_SEALS.map(
          (s) => `
          <div class="codex-craft-cell">
            <span class="codex-glyph-badge" style="color:${s.color}; background:#1e1622; border-color:#4a3525;">${s.symbol}</span>
            <div>
              <div><strong>${s.name}</strong></div>
              <div style="font-size:11.5px; font-weight:600; color:#3d2c1d;">${s.roleDescription}</div>
            </div>
          </div>`
        ).join('')}
      </div>
    `
  },

  // SPREAD 6: GUARDIANES Y PRUEBA DEL CATACLISMO (Págs. 13–14)
  {
    id: 'guardianes',
    indexTitle: 'VI. Guardianes y Cataclismo',
    leftHtml: () => `
      <h2 class="codex-entry-title">Guardianes</h2>
      <p class="codex-p">
        Al bajar la salud del Jefe al <strong>75%, 50% y 25%</strong>, activará un escudo invulnerable hasta superar su prueba arcana.
      </p>
      <div class="codex-art-box">
        <img src="${getBossGuardianArt()}" alt="Guardián del Cráneo y Orbe de Ruptura" />
        <span class="codex-art-caption">Guardián del Cráneo y Orbe Dorado de Ruptura</span>
      </div>
      <p class="codex-p">
        Superar la prueba rompe su coraza y lo deja <strong>Vulnerable (daño x2.25)</strong> durante varios segundos.
      </p>
    `,
    rightHtml: () => `
      <div class="codex-section-subtitle">Las Dos Pruebas de Escudo</div>
      <p class="codex-p">
        <strong>1. Prueba de los 4 Orbes:</strong><br/>
        • Ante <em>"Escudo del Eclipse"</em> ➔ Golpea <strong>☽ Eclipse</strong>.<br/>
        • Ante <em>"Escudo Solar"</em> ➔ Golpea <strong>✧ Aurora</strong>.
      </p>
      <p class="codex-p">
        <strong>2. Prueba del Cataclismo (3 Fases):</strong><br/>
        • <em>Fases 1 y 2:</em> Ponte dentro del círculo seguro antes de la explosión (<strong>⬢ Obsidiana</strong> ante Fuego Telúrico; <strong>✧ Aurora</strong> ante Vacío Astral).<br/>
        • <em>Fase 3 (Final):</em> ¡Todo el suelo explotará! Corre hacia el <strong>Orbe de Ruptura</strong> amarillo y destrúyelo con tu espada para aturdir al Jefe.
      </p>
    `
  }
];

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
    renderCodexContent();

    closeBtn.addEventListener('click', () => {
      setCodexOpen(false, onToggleChange);
    });

    indexBtn?.addEventListener('click', () => {
      currentSpreadIdx = 0;
      sfx.puzzleStepOk();
      renderCodexContent();
    });

    prevBtn?.addEventListener('click', () => {
      if (currentSpreadIdx > 0) {
        currentSpreadIdx--;
        sfx.puzzleStepOk();
        renderCodexContent();
      }
    });

    nextBtn?.addEventListener('click', () => {
      if (currentSpreadIdx < CODEX_SPREADS.length - 1) {
        currentSpreadIdx++;
        sfx.puzzleStepOk();
        renderCodexContent();
      }
    });

    modal.addEventListener('click', (ev) => {
      if (ev.target === modal) {
        setCodexOpen(false, onToggleChange);
      }
    });
  }

  // Eventos de cierre para el pergamino emergente del Pilar del Problema
  const noteModal = document.getElementById('puzzle-note-modal');
  const noteCloseBtn = document.getElementById('puzzle-note-close-btn');
  noteCloseBtn?.addEventListener('click', () => closePuzzleNoteModal());
  noteModal?.addEventListener('click', (ev) => {
    if (ev.target === noteModal) {
      closePuzzleNoteModal();
    }
  });

  window.addEventListener('keydown', (ev) => {
    if (ev.key === 'Tab' || ev.key === 'c' || ev.key === 'C') {
      ev.preventDefault();
      if (isPuzzleNoteModalOpen()) {
        closePuzzleNoteModal();
      }
      toggleCodex(onToggleChange);
      return;
    }

    if (isCodexOpen()) {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        setCodexOpen(false, onToggleChange);
      } else if (ev.key === 'ArrowLeft' || ev.key === 'a' || ev.key === 'A') {
        if (currentSpreadIdx > 0) {
          ev.preventDefault();
          currentSpreadIdx--;
          sfx.puzzleStepOk();
          renderCodexContent();
        }
      } else if (ev.key === 'ArrowRight' || ev.key === 'd' || ev.key === 'D') {
        if (currentSpreadIdx < CODEX_SPREADS.length - 1) {
          ev.preventDefault();
          currentSpreadIdx++;
          sfx.puzzleStepOk();
          renderCodexContent();
        }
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

export function setCodexOpen(open: boolean, onToggleChange?: (open: boolean) => void): void {
  const modal = document.getElementById('codex-modal');
  if (!modal) return;
  if (open) {
    renderCodexContent();
    modal.classList.remove('hidden');
  } else {
    modal.classList.add('hidden');
  }
  onToggleChange?.(open);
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

  const spread = CODEX_SPREADS[currentSpreadIdx] ?? CODEX_SPREADS[0];
  leftEl.innerHTML = spread.leftHtml();
  rightEl.innerHTML = spread.rightHtml();
  leftEl.scrollTop = 0;
  rightEl.scrollTop = 0;

  // Enlaces interactivos desde el Índice a cada capítulo
  rightEl.querySelectorAll<HTMLButtonElement>('[data-goto-spread]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = Number(btn.dataset.gotoSpread);
      if (!Number.isNaN(target) && target >= 0 && target < CODEX_SPREADS.length) {
        currentSpreadIdx = target;
        sfx.puzzleStepOk();
        renderCodexContent();
      }
    });
  });

  const leftPageNumber = currentSpreadIdx * 2 + 1;
  const rightPageNumber = currentSpreadIdx * 2 + 2;
  if (leftNum) leftNum.textContent = `Pág. ${leftPageNumber}`;
  if (rightNum) rightNum.textContent = `Pág. ${rightPageNumber}`;

  if (prevBtn) {
    prevBtn.classList.toggle('invisible', currentSpreadIdx <= 0);
  }
  if (nextBtn) {
    nextBtn.classList.toggle('invisible', currentSpreadIdx >= CODEX_SPREADS.length - 1);
  }
  if (indexBtn) {
    indexBtn.style.opacity = currentSpreadIdx === 0 ? '0.65' : '1';
  }
}

/* ============================================================================
 * MODAL DEL PILAR DEL PROBLEMA (Reemplaza el antiguo banner fijo inferior)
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
