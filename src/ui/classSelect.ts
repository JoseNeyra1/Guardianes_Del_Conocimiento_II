import { CLASS_CATALOG, type ClassDef, type ClassId } from '../data/classCatalog';
import { SKILL_BY_ID } from '../data/skillCatalog';
import { createRunState } from '../rules/runState';
import { computePlayerStats } from '../rules/stats';

/**
 * v0.9.0: ELECCIÓN DE PERSONAJE. La clase vale para toda la partida (también al empezar una run
 * nueva con [N]). v0.12.3: se elige en el lobby, una clase por sala.
 */

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

/** Dibuja al personaje quieto mirando hacia abajo (fila 2 de la hoja LPC, cuadro 0). */
function portrait(cls: ClassDef): HTMLCanvasElement {
  const canvas = el('canvas', 'class-portrait');
  canvas.width = 96;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  const img = new Image();
  img.onload = () => {
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    // Cuerpo de 64×64 centrado en el cuadro de 128×128
    ctx.drawImage(img, 32, 2 * 128 + 32, 64, 64, 0, 0, 96, 96);
  };
  img.src = cls.sheet.url;
  return canvas;
}

function statRow(label: string, value: number, max: number, color: string): HTMLElement {
  const row = el('div', 'class-stat');
  row.appendChild(el('span', 'class-stat-label', label));
  const bar = el('span', 'class-stat-bar');
  const fill = el('span', 'class-stat-fill');
  fill.style.width = `${Math.round((value / max) * 100)}%`;
  fill.style.background = color;
  bar.appendChild(fill);
  row.appendChild(bar);
  row.appendChild(el('span', 'class-stat-value', String(value)));
  return row;
}

export interface ClassListOptions {
  /** La clase elegida por este jugador (se marca). */
  picked: ClassId | null;
  /** Quién ya tiene cada clase en la sala (si no es este jugador, no se puede elegir). */
  takenBy: (id: ClassId) => string | null;
  /** Todo bloqueado (p. ej. ya marcó "listo"). */
  locked: boolean;
  onPick: (id: ClassId) => void;
}

/**
 * v0.12.3: las tarjetas de las clases para el lobby (antes, pantalla propia). Una clase que ya
 * eligió otro jugador de la sala aparece ocupada.
 */
export function buildClassList(opts: ClassListOptions): HTMLElement {
  const list = el('div', 'class-list');
  const stats = CLASS_CATALOG.map((c) => computePlayerStats(createRunState(c.id)));
  const maxOf = (f: (s: (typeof stats)[number]) => number) => Math.max(...stats.map(f));

  CLASS_CATALOG.forEach((cls, i) => {
    const s = stats[i];
    const taken = opts.takenBy(cls.id);
    const picked = opts.picked === cls.id;
    const box = el('button', `class-card${picked ? ' picked' : ''}`) as HTMLButtonElement;
    box.type = 'button';
    box.disabled = !!taken || opts.locked;
    box.appendChild(portrait(cls));
    box.appendChild(el('div', 'class-name', `${cls.icon} ${cls.name}`));
    box.appendChild(el('div', 'class-tagline', cls.tagline));
    box.appendChild(el('p', 'class-desc', cls.description));
    box.appendChild(statRow('Vida', s.maxHp, maxOf((x) => x.maxHp), '#ef4444'));
    box.appendChild(statRow('Daño', s.swordDamage, maxOf((x) => x.swordDamage), '#f59e0b'));
    box.appendChild(statRow('Velocidad', s.moveSpeed, maxOf((x) => x.moveSpeed), '#22c55e'));
    box.appendChild(statRow('Maná', s.maxMana, maxOf((x) => x.maxMana), '#3b82f6'));
    const skills = el('div', 'class-skills');
    for (const id of cls.skills) {
      const d = SKILL_BY_ID[id];
      const chip = el('span', 'class-skill', `${d.icon} [${d.key}] ${d.name}`);
      chip.title = d.description;
      skills.appendChild(chip);
    }
    box.appendChild(skills);
    const label = taken ? `Ocupada: ${taken}` : picked ? '✔ Tu guardián' : `Elegir ${cls.name.split(' ')[0].toLowerCase()}`;
    box.appendChild(el('div', taken ? 'class-pick taken' : 'class-pick', label));
    box.addEventListener('click', () => opts.onPick(cls.id));
    list.appendChild(box);
  });
  return list;
}
