import { CLASS_BY_ID, type ClassId } from '../data/classCatalog';

/**
 * v0.13.1: PANEL DEL GRUPO bajo el ping: cada compañero con su clase, su nombre y su vida.
 * Solo aparece en cooperativo (con compañeros).
 */
export interface PartyMember {
  name: string;
  classId: ClassId;
  hp: number;
  maxHp: number;
  /** Se cortó su conexión (su héroe se queda quieto). */
  away?: boolean;
  /** v0.13.2: cayó (revive al pasar el grupo a otra sala). */
  downed?: boolean;
}

let panel: HTMLDivElement | null = null;
let lastKey = '';

export function renderPartyPanel(members: readonly PartyMember[]): void {
  const key = JSON.stringify(members);
  if (key === lastKey) return;
  lastKey = key;
  if (members.length === 0) {
    panel?.remove();
    panel = null;
    return;
  }
  if (!panel) {
    panel = document.createElement('div');
    panel.className = 'party-panel';
    document.body.appendChild(panel);
  }
  panel.replaceChildren(
    ...members.map((m) => {
      const row = document.createElement('div');
      row.className = m.downed || m.away ? 'party-member party-downed' : 'party-member';
      const ratio = Math.max(0, Math.min(1, m.hp / Math.max(1, m.maxHp)));
      const name = document.createElement('span');
      name.className = 'party-name';
      name.textContent = `${CLASS_BY_ID[m.classId].icon} ${m.name}`;
      const bar = document.createElement('span');
      bar.className = 'party-bar';
      const fill = document.createElement('span');
      fill.className = 'party-fill';
      fill.style.width = `${Math.round(ratio * 100)}%`;
      fill.dataset.level = ratio > 0.5 ? 'ok' : ratio > 0.25 ? 'mid' : 'low';
      bar.appendChild(fill);
      const hp = document.createElement('span');
      hp.className = 'party-hp';
      hp.textContent = m.downed ? '💀 caído' : m.away ? '📡 fuera' : `${Math.ceil(m.hp)}/${m.maxHp}`;
      row.append(name, bar, hp);
      return row;
    })
  );
}
