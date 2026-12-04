/**
 * Panel DOM genérico (v0.6) para pantallas que pausan el juego:
 * elección de habilidad, inventario, tienda, forja y fin de run.
 * Un solo contenedor en index.html; cada pantalla aporta su `render(body)`.
 */

export interface GamePanelOptions {
  title: string;
  /** false = no se puede cerrar con ESC ni con el botón (p. ej. elegir habilidad). */
  closable: boolean;
  render: (body: HTMLElement) => void;
  onClose?: () => void;
  /** Clase extra para el ancho de la tarjeta. */
  wide?: boolean;
}

let current: GamePanelOptions | null = null;

function el<T extends HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

export function isGamePanelOpen(): boolean {
  return current !== null;
}

export function currentGamePanelTitle(): string | null {
  return current?.title ?? null;
}

export function openGamePanel(opts: GamePanelOptions): void {
  current = opts;
  const modal = el('game-panel-modal');
  if (!modal) return;
  el('gp-title')!.textContent = opts.title;
  el('gp-close-btn')!.classList.toggle('hidden', !opts.closable);
  modal.querySelector('.gp-card')?.classList.toggle('gp-wide', Boolean(opts.wide));
  modal.classList.remove('hidden');
  refreshGamePanel();
}

/** Vuelve a dibujar el panel abierto (tras comprar, equipar, etc.). */
export function refreshGamePanel(): void {
  if (!current) return;
  const body = el('gp-body');
  if (!body) return;
  body.innerHTML = '';
  current.render(body);
}

export function closeGamePanel(force = false): void {
  if (!current) return;
  if (!current.closable && !force) return;
  const cb = current.onClose;
  current = null;
  el('game-panel-modal')?.classList.add('hidden');
  cb?.();
}

export function initGamePanel(): void {
  el('gp-close-btn')?.addEventListener('click', () => closeGamePanel());
  window.addEventListener('keydown', (ev) => {
    if (!current) return;
    if (ev.key === 'Escape') {
      ev.preventDefault();
      closeGamePanel();
    }
  });
}

/** Utilidad para crear nodos con clase y texto de forma segura (sin innerHTML con datos). */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text = ''
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

export function button(label: string, onClick: () => void, className = 'gp-btn', disabled = false): HTMLButtonElement {
  const b = h('button', className, label);
  b.type = 'button';
  b.disabled = disabled;
  b.addEventListener('click', (ev) => {
    ev.stopPropagation();
    if (!b.disabled) onClick();
  });
  return b;
}
