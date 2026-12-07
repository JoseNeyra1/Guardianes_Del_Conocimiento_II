import { DEBUG_MODE } from '../game/debugMode';
import { net, type NetState } from '../game/netClient';

/**
 * v0.12.8: INDICADOR DE RED bajo la insignia del jugador: el ping con el servidor (verde, ámbar
 * o rojo) y, en depuración, la carga: cuánto tarda el tick de su partida y el de todas.
 */
const OK_MS = 80;
const SLOW_MS = 160;

export function installNetBadge(): void {
  const badge = document.createElement('div');
  badge.className = 'net-badge';
  badge.hidden = true;
  document.body.appendChild(badge);
  let last = '';
  net.onChange((s: Readonly<NetState>) => {
    const text = badgeText(s);
    if (text === last) return;
    last = text;
    badge.hidden = text === '';
    badge.textContent = text;
    const rtt = s.rttMs ?? 0;
    badge.dataset.level = s.status !== 'online' ? 'off' : rtt <= OK_MS ? 'ok' : rtt <= SLOW_MS ? 'slow' : 'bad';
  });
}

function badgeText(s: Readonly<NetState>): string {
  if (s.status === 'offline' || s.status === 'connecting') return s.welcome ? '📶 Reconectando…' : '';
  if (s.status !== 'online' || s.rttMs === null) return '';
  let text = `📶 ${s.rttMs} ms`;
  if (DEBUG_MODE && s.serverTickMs !== null) {
    text += ` · servidor ${s.serverTickMs.toFixed(2)} ms/tick`;
    if (s.matchTickMs !== null) text += ` (tu partida ${s.matchTickMs.toFixed(2)})`;
  }
  return text;
}
