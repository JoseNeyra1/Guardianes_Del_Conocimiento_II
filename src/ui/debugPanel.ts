import { DEBUG_MODE } from '../game/debugMode';
import { net } from '../game/netClient';

/**
 * Panel de administrador para pruebas (solo con `?debug=1`).
 * Interruptores: vida y maná infinitos. Acciones: matar enemigos, abrir puertas, siguiente piso.
 * Para agregar uno nuevo: un campo en `debugCheats` o una entrada en `DebugActions`.
 */
export const debugCheats = {
  infiniteHp: false,
  infiniteMana: false
};

export interface DebugActions {
  killAll: () => void;
  openDoors: () => void;
  /** v0.13.2: 1 de vida (para probar caer y revivir). */
  lowHp: (all: boolean) => void;
  nextFloor: () => void;
  /** v0.18.6: a una sala de combate sin limpiar. */
  combatRoom: () => void;
  /** v0.27.0: a la sala del jefe (cada clic, el jefe siguiente). */
  bossRoom: () => void;
  /** v0.20.0: todas las hojas del Códice (Tier III). */
  codexPages: () => void;
  /** v0.22.3: a una sala de acertijo (cada clic, el formato siguiente). */
  puzzleRoom: () => void;
}

type ToggleKey = keyof typeof debugCheats;

let mounted = false;

export function initDebugPanel(actions: DebugActions): void {
  if (!DEBUG_MODE || mounted || typeof document === 'undefined') return;
  mounted = true;

  const panel = document.createElement('div');
  panel.id = 'debug-panel';
  panel.style.cssText = [
    'position:fixed',
    // Arriba a la izquierda: arriba a la derecha está la etiqueta Invitado / alumno.
    'top:6px',
    'left:8px',
    'z-index:50',
    'display:flex',
    'flex-direction:column',
    'gap:4px',
    'padding:6px',
    'background:rgba(15,23,42,0.85)',
    'border:1px solid #f97316',
    'border-radius:6px',
    'font:12px monospace',
    'color:#fed7aa',
    'user-select:none'
  ].join(';');

  const title = document.createElement('div');
  title.textContent = '⚙ DEBUG ▾';
  title.style.cssText = 'font-weight:bold;text-align:center;cursor:pointer';
  panel.appendChild(title);

  const body = document.createElement('div');
  // Plegado al inicio para no tapar el minimapa; clic en "⚙ DEBUG" lo abre.
  body.style.cssText = 'display:none;flex-direction:column;gap:4px';
  panel.appendChild(body);
  title.addEventListener('click', () => {
    body.style.display = body.style.display === 'none' ? 'flex' : 'none';
  });

  const makeButton = (label: string, onClick: (btn: HTMLButtonElement) => void): HTMLButtonElement => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.style.cssText =
      'font:12px monospace;padding:3px 8px;cursor:pointer;border:1px solid #475569;border-radius:4px;background:#1e293b;color:#e2e8f0;text-align:left';
    // Sin foco: si no, ESPACIO (dash) volvería a pulsar el botón.
    btn.addEventListener('mousedown', (ev) => ev.preventDefault());
    btn.addEventListener('click', () => onClick(btn));
    body.appendChild(btn);
    return btn;
  };

  const makeToggle = (key: ToggleKey, label: string): void => {
    const paint = (btn: HTMLButtonElement) => {
      const on = debugCheats[key];
      btn.textContent = `${on ? '■' : '□'} ${label}`;
      btn.style.background = on ? '#166534' : '#1e293b';
    };
    const btn = makeButton(label, (b) => {
      debugCheats[key] = !debugCheats[key];
      paint(b);
    });
    paint(btn);
  };

  makeToggle('infiniteHp', 'Vida infinita');
  makeToggle('infiniteMana', 'Maná infinito');
  makeButton('☠ Matar enemigos', () => actions.killAll());
  makeButton('🚪 Abrir puertas', () => actions.openDoors());
  makeButton('⬇ Siguiente piso', () => actions.nextFloor());
  makeButton('⚔ Sala de combate', () => actions.combatRoom());
  makeButton('💀 Sala del jefe', () => actions.bossRoom());
  makeButton('🧩 Sala de acertijo', () => actions.puzzleRoom());
  makeButton('📜 Todas las hojas', () => actions.codexPages());
  makeButton('💔 1 de vida', () => actions.lowHp(false));
  makeButton('💔 Todos a 1', () => actions.lowHp(true));

  // v0.12.2: estado de la conexión con el servidor de partidas
  const netLine = document.createElement('div');
  netLine.style.cssText = 'padding:2px 4px;color:#cbd5e1';
  body.appendChild(netLine);
  const NET_LABEL = { connecting: '… conectando', online: '● en línea', offline: '○ sin conexión', outdated: '⚠ versión vieja' };
  net.onChange((s) => {
    const ms = s.rttMs === null ? '' : ` ${s.rttMs} ms`;
    const tick = s.serverTick === null ? '' : ` · tick ${s.serverTick}`;
    netLine.textContent = `Red: ${NET_LABEL[s.status]}${ms}${tick}`;
    netLine.title = [s.welcome ? `${s.welcome.kind} ${s.welcome.id}` : '', s.lastError ?? ''].filter(Boolean).join(' · ');
  });

  document.body.appendChild(panel);
}
