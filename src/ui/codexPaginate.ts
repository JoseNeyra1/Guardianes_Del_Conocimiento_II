/**
 * v0.26.4: reparte una hoja del Códice en varias páginas del libro cuando no cabe en una.
 *
 * Se mide de verdad: el HTML se va poniendo en una caja invisible del mismo tamaño que la página y,
 * cuando se pasa, lo que sobra pasa a la página siguiente. Las tablas se parten por filas (la fila de
 * encabezado se repite) y las listas por elementos; un título nunca queda solo al pie de una página.
 * Las páginas que siguen empiezan con «↪ Continúa: <título>».
 */

/** Lo que nunca se parte: si no cabe, pasa entero a la página siguiente. */
const ATOMIC = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'IMG', 'TR', 'LI', 'BUTTON', 'svg']);
/** Lo que no debe quedar solo al pie de una página (va con lo que sigue). */
const isHeading = (n: Node) =>
  n instanceof HTMLElement && (/^H[1-4]$/.test(n.tagName) || n.classList.contains('codex-section-subtitle'));

const cache = new Map<string, string[]>();
const MAX_CACHE = 300;

export interface PageBox {
  width: number;
  height: number;
  /** Donde va la caja de medida (dentro de una página del libro, para que tome sus estilos). */
  host: HTMLElement;
}

/** Hay imágenes que el navegador todavía no midió: la medida no vale y hay que repetirla al cargar. */
let pendingImages: HTMLImageElement[] = [];
export function takePendingImages(): HTMLImageElement[] {
  const list = pendingImages;
  pendingImages = [];
  return list;
}

export function paginateHtml(html: string, box: PageBox | null): string[] {
  if (!box || box.width < 50 || box.height < 80) return [html];
  const key = `${box.width}x${box.height}|${html}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const measure = document.createElement('div');
  measure.className = 'codex-page-inner';
  measure.style.cssText = `position:absolute;left:0;top:0;visibility:hidden;pointer-events:none;overflow:hidden;width:${box.width}px;height:${box.height}px;flex:none;box-sizing:border-box`;
  box.host.appendChild(measure);
  try {
    const src = document.createElement('div');
    src.innerHTML = html;
    const waiting = [...src.querySelectorAll('img')].filter((img) => !img.complete || img.naturalHeight === 0);
    if (waiting.length) {
      // Sin la altura de las imágenes la medida sale corta: se muestra entera y se vuelve a medir al cargar
      pendingImages.push(...waiting);
      return [html];
    }
    const title = src.querySelector('.codex-entry-title')?.textContent?.replace(/\s*NUEVA\s*$/, '').trim() ?? '';
    const sheets = splitIntoSheets(src, measure, title);
    if (cache.size >= MAX_CACHE) cache.clear();
    cache.set(key, sheets);
    return sheets;
  } finally {
    measure.remove();
  }
}

function splitIntoSheets(src: HTMLElement, box: HTMLElement, title: string): string[] {
  const sheets: string[] = [];
  const fits = () => box.scrollHeight <= box.clientHeight + 1;
  let used = false; // hay algo propio en la página (además del «continúa»)
  const startSheet = () => {
    box.replaceChildren();
    used = false;
    if (sheets.length > 0 && title) {
      const cont = document.createElement('div');
      cont.className = 'codex-cont';
      cont.textContent = `↪ Continúa: ${title}`;
      box.appendChild(cont);
    }
  };
  const flush = (queue: Node[]) => {
    // Un título al pie pasa a la página siguiente con lo que encabeza
    while (box.lastChild && isHeading(box.lastChild) && box.childNodes.length > 1) queue.unshift(box.removeChild(box.lastChild));
    sheets.push(box.innerHTML);
    startSheet();
  };

  const queue: Node[] = [...src.childNodes].filter((n) => !(n.nodeType === Node.TEXT_NODE && !n.textContent?.trim()));
  startSheet();
  let guard = 0;
  while (queue.length && guard++ < 5000) {
    const node = queue.shift()!;
    box.appendChild(node);
    if (fits()) {
      used = true;
      continue;
    }
    box.removeChild(node);
    const split = node instanceof HTMLElement && !ATOMIC.has(node.tagName) ? splitElement(node, box, fits) : null;
    if (split) {
      used = true;
      if (!split.rest) continue; // cupo entero en partes
      // La parte que cabe ya quedó en la página; el resto sigue en la próxima
      queue.unshift(split.rest);
      flush(queue);
      continue;
    }
    if (used) {
      queue.unshift(node);
      flush(queue);
      continue;
    }
    // Ni sola en una página vacía cabe (y no se puede partir): va entera y la página se desplaza
    box.appendChild(node);
    used = true;
  }
  if (used || sheets.length === 0) sheets.push(box.innerHTML);
  return sheets;
}

/**
 * Pone en la página la parte de `el` que cabe y devuelve el resto (una copia con lo que falta; null si
 * cupo todo), o null si no cabe ni su primer elemento (entonces `el` queda intacto).
 */
type Split = { rest: HTMLElement | null } | null;

function splitElement(el: HTMLElement, box: HTMLElement, fits: () => boolean): Split {
  if (el.tagName === 'TABLE') return splitTable(el as HTMLTableElement, box, fits);
  const children = [...el.childNodes].filter((n) => !(n.nodeType === Node.TEXT_NODE && !n.textContent?.trim()));
  if (children.length < 2 || children.some((n) => n.nodeType === Node.TEXT_NODE)) return null;
  const firstNext = children[0].nextSibling;
  const head = el.cloneNode(false) as HTMLElement;
  box.appendChild(head);
  let i = 0;
  for (; i < children.length; i++) {
    head.appendChild(children[i]);
    if (!fits()) {
      head.removeChild(children[i]);
      break;
    }
  }
  if (i >= children.length) return { rest: null };
  if (i === 0) {
    box.removeChild(head);
    el.insertBefore(children[0], firstNext); // el primero vuelve a su lugar: `el` queda intacto
    return null;
  }
  const rest = el.cloneNode(false) as HTMLElement;
  for (const c of children.slice(i)) rest.appendChild(c);
  return { rest };
}

function splitTable(table: HTMLTableElement, box: HTMLElement, fits: () => boolean): Split {
  const rows = [...table.rows];
  const thead = table.tHead;
  // Encabezado: el <thead>, o la primera fila si es toda de <th>
  const headerRow = !thead && rows[0] && [...rows[0].cells].every((c) => c.tagName === 'TH') ? rows[0] : null;
  const body = rows.filter((r) => r !== headerRow && r.parentElement !== thead);
  if (body.length < 2) return null;
  const shell = () => {
    const t = table.cloneNode(false) as HTMLTableElement;
    if (thead) t.appendChild(thead.cloneNode(true));
    const tb = document.createElement('tbody');
    if (headerRow) tb.appendChild(headerRow.cloneNode(true));
    t.appendChild(tb);
    return { t, tb };
  };
  const firstParent = body[0].parentNode;
  const firstNext = body[0].nextSibling;
  const head = shell();
  box.appendChild(head.t);
  let i = 0;
  for (; i < body.length; i++) {
    head.tb.appendChild(body[i]);
    if (!fits()) {
      head.tb.removeChild(body[i]);
      break;
    }
  }
  if (i >= body.length) return { rest: null };
  if (i === 0) {
    box.removeChild(head.t);
    firstParent?.insertBefore(body[0], firstNext);
    return null;
  }
  const rest = shell();
  for (const r of body.slice(i)) rest.tb.appendChild(r);
  return { rest: rest.t };
}
