import { CODEX_CRITERIA, CODEX_ENTITIES, entityMatches, type CodexEntity } from './codexEntities';

/**
 * v0.22.0: las 3 hojas clave de las salas de acertijo se arman con las fichas del Códice
 * (`codexEntities.ts`), así que siempre dicen lo mismo que piden las salas.
 */

/** Color de tinta para el pergamino del libro (los colores de la sala son claros, para fondo oscuro). */
function ink(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const k = 0.55;
  const r = Math.round(((n >> 16) & 255) * k);
  const g = Math.round(((n >> 8) & 255) * k);
  const b = Math.round((n & 255) * k);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

/** v0.25.3: las fichas pueden venir del profesor: todo texto de ficha se escapa. */
const esc = (t: string | undefined): string =>
  (t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const safeColor = (c: string) => (/^#[0-9a-f]{6}$/i.test(c) ? c : '#f59e0b');

const glyph = (e: CodexEntity) => `<strong class="codex-glyph" style="color:${ink(safeColor(e.color))}">${esc(e.symbol)}</strong>`;

/** Línea del Tiempo (salas de INTERRUPTORES). */
export function chronologyPageHtml(entities: readonly CodexEntity[] = CODEX_ENTITIES): string {
  const sorted = [...entities].sort((a, b) => a.order - b.order || a.year - b.year);
  const rows = sorted
    .map((e) => `<tr><td>${e.order}.º</td><td>${glyph(e)}</td><td>${esc(e.shortName)}</td><td>${esc(e.periodName)}</td><td>${esc(e.yearLabel)}</td></tr>`)
    .join('');
  return `
      <p class="codex-p">Hoja clave de las salas de <strong>INTERRUPTORES</strong> (ordena las culturas por periodo, de la más antigua a la más reciente) del <strong>MURO DEL CRONISTA</strong> (completa la crónica con la cultura, su año, su periodo, su región y su reliquia) y de las <strong>RUEDAS DEL INTIHUATANA</strong> (alinea la cultura, su periodo, su año y su reliquia; las reliquias están en la hoja de Reliquias):</p>
      <table class="codex-mini-table">
        <thead><tr><th>Periodo</th><th>Glifo</th><th>Cultura</th><th>Nombre del periodo</th><th>Inicio aprox.</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p class="codex-p">Las culturas del <strong>mismo periodo</strong> vivieron en la misma época: una sala nunca te pedirá ordenarlas entre sí. Recuerda: un año <em>a.C.</em> más grande es <strong>más antiguo</strong>.</p>
    `;
}

/** Mapa de Regiones y Eras (salas de ANTORCHAS). */
export function regionsPageHtml(entities: readonly CodexEntity[] = CODEX_ENTITIES, custom = false): string {
  const cells = CODEX_CRITERIA.map((c) => {
    const list = entities.filter((e) => entityMatches(e, c) === true).map((e) => `<span style="white-space:nowrap">${glyph(e)} ${esc(e.shortName)}</span>`);
    return `<div class="codex-craft-cell"><span>${c.icon} <strong>${c.label}:</strong> ${list.join(', ') || '—'}</span></div>`;
  }).join('');
  return `
      <p class="codex-p">Hoja clave de las salas de <strong>ANTORCHAS</strong> (enciende solo las que cumplen la condición del pilar y valida en el cofre), del <strong>ALTAR DE SACRIFICIO</strong> (rompe con tu arma las que NO la cumplen) de las <strong>LÍNEAS DE NAZCA</strong> (pisa solo las baldosas que la cumplen), de los <strong>HACES DE LUZ</strong> (gira los espejos para que la luz cruce solo los prismas que la cumplen) y de las <strong>BALANZAS</strong> (lleva cada reliquia al altar de su región, zona o era${custom ? '' : '; Lima es del CENTRO'}):</p>
      <div class="codex-craft-grid">${cells}</div>
      <p class="codex-p">La <strong>Sierra</strong> son los Andes (valles altos); la <strong>Costa</strong>, el desierto junto al océano Pacífico.${custom ? ' Lo que no aparece en una lista no entra en esas salas.' : ' Tiahuanaco está en el <strong>Altiplano</strong> (ni costa ni sierra), y Caral, Chavín y Wari no entran en las salas de norte o sur.'}</p>
    `;
}

/** Reliquias y sus Culturas (salas de PEDESTALES). */
export function relicsPageHtml(entities: readonly CodexEntity[] = CODEX_ENTITIES): string {
  const cells = entities
    .filter((e) => e.relicName)
    .map((e) => `<div class="codex-craft-cell"><span>${glyph(e)} ${esc(e.shortName)} ➔ ${esc(e.relicIcon)} <strong>${esc(e.relicName)}</strong></span></div>`)
    .join('');
  return `
      <p class="codex-p">Hoja clave de las salas de <strong>PEDESTALES</strong>. Agarra cada reliquia con [E] y déjala sobre la base del glifo de su cultura. Algunas reliquias no tienen base en la sala: déjalas en el suelo.</p>
      <div class="codex-craft-grid">${cells}</div>
    `;
}
