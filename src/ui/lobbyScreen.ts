import { CLASS_BY_ID, CLASS_CATALOG, type ClassId } from '../data/classCatalog';
import { DEBUG_MODE } from '../game/debugMode';
import { net, type NetState } from '../game/netClient';
import { MAX_ROOM_PLAYERS, ROOM_CODE_LENGTH, type LobbyRoom } from '../net/lobby';
import { MSG } from '../net/protocol';
import { buildClassList } from './classSelect';
import { backToStart } from './loginScreen';
import type { NetPlay } from '../game/runContext';

/**
 * v0.12.3: PANTALLA DEL LOBBY (reemplaza a la de elegir personaje). Toda partida, también la de
 * un jugador, se arma en el servidor: crear partida (el servidor da un código corto) o unirse con
 * un código; elegir clase (una por sala), marcar "listo" y el anfitrión empieza. El servidor
 * elige la semilla. Resuelve con la clase y la semilla cuando la sala pasa a "jugando".
 *
 * v0.12.6: la run corre en el servidor; el navegador la dibuja.
 * v0.13.1: juegan todos, cada uno con su clase.
 */
export interface LobbyStart {
  classId: ClassId;
  seed: string;
  /** null: partida local sin servidor (solo en depuración). */
  net: NetPlay | null;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

function button(text: string, cls = 'gp-btn'): HTMLButtonElement {
  const b = el('button', cls, text) as HTMLButtonElement;
  b.type = 'button';
  return b;
}

const NET_TEXT: Record<NetState['status'], string> = {
  connecting: 'Conectando con el servidor…',
  online: '',
  offline: 'Sin conexión con el servidor. Reintentando…',
  outdated: 'Hay una versión nueva del juego: recarga la página.'
};

export function runLobby(): Promise<LobbyStart> {
  return new Promise((resolve) => {
    const overlay = el('div', 'login-overlay');
    const card = el('div', 'gp-card class-select lobby-card');
    overlay.appendChild(card);
    document.body.appendChild(overlay);

    let done = false;
    let unsubscribe = () => {};
    let lastKey = '';
    const finish = (start: LobbyStart) => {
      if (done) return;
      done = true;
      unsubscribe();
      overlay.remove();
      resolve(start);
    };

    /** v0.12.8: vio la sala antes de empezar (si no, la partida ya corría: recargó la página). */
    let sawLobby = false;
    /** Lo que escribió en el código no se pierde al redibujar. */
    let typedCode = '';

    const render = (s: Readonly<NetState>) => {
      const room = s.room;
      const myId = s.welcome?.id ?? '';
      if (room && room.state !== 'playing') sawLobby = true;
      if (room && room.state === 'playing' && room.seed) {
        const host = room.players.find((p) => p.id === room.hostId);
        const me = room.players.find((p) => p.id === myId);
        if (host?.classId && me?.classId) {
          // El mismo orden que el servidor: el anfitrión primero
          const heroes = [host, ...room.players.filter((p) => p !== host)]
            .filter((p) => p.classId)
            .map((p) => ({ id: p.id, classId: p.classId as ClassId, name: p.name }));
          return finish({ classId: me.classId, seed: room.seed, net: { playerId: myId, heroes, resumed: !sawLobby } });
        }
      }
      // Solo se redibuja si cambió algo visible (el ping cambia cada 2 s)
      const key = JSON.stringify([s.status, room, s.lobbyError, myId, s.lastError]);
      if (key === lastKey) return;
      lastKey = key;

      card.replaceChildren();
      card.appendChild(el('div', 'login-title', room ? `Partida ${room.code}` : 'Partida'));
      if (s.status !== 'online') {
        // v0.14.7: el servidor rechazó la conexión por estar lleno (el navegador reintenta solo)
        const full = s.status !== 'outdated' && s.lastError?.startsWith('FULL');
        card.appendChild(el('p', 'login-hint', full ? 'El servidor está lleno: hay muchos jugadores conectados. Reintentando en unos segundos…' : NET_TEXT[s.status]));
        // En depuración se puede jugar sin servidor (la partida corre en el navegador)
        if (DEBUG_MODE && s.status !== 'outdated') {
          const skip = button('⚙ Jugar sin servidor (debug)');
          skip.addEventListener('click', () => finish({ classId: CLASS_CATALOG[0].id, seed: 'ISAAC-0001', net: null }));
          card.appendChild(skip);
        }
        card.appendChild(backButton());
        return;
      }
      if (!room) renderNoRoom();
      else renderRoom(room, myId);
      if (s.lobbyError) card.appendChild(el('p', 'login-msg', s.lobbyError));
    };

    const renderNoRoom = () => {
      card.appendChild(el('p', 'gp-desc', 'Crea una partida y comparte su código, o únete a la de un compañero (hasta 4).'));
      const create = button('➕ Crear partida', 'gp-btn gp-btn-primary');
      create.addEventListener('click', () => net.request({ t: MSG.createRoom }));
      card.appendChild(create);

      const joinBox = el('form', 'login-guest');
      joinBox.appendChild(el('div', 'gp-section-title', '🔑 Unirse con código'));
      const label = el('label', 'login-field');
      label.appendChild(el('span', '', 'Código de la partida'));
      const input = el('input');
      input.maxLength = ROOM_CODE_LENGTH + 2;
      input.placeholder = 'ABC23';
      input.autocomplete = 'off';
      input.value = typedCode;
      input.style.textTransform = 'uppercase';
      input.style.letterSpacing = '4px';
      input.addEventListener('input', () => (typedCode = input.value));
      label.appendChild(input);
      joinBox.appendChild(label);
      const join = el('button', 'gp-btn', 'Unirse') as HTMLButtonElement;
      join.type = 'submit';
      joinBox.appendChild(join);
      joinBox.addEventListener('submit', (ev) => {
        ev.preventDefault();
        net.request({ t: MSG.joinRoom, code: input.value });
      });
      card.appendChild(joinBox);
      card.appendChild(backButton());
      create.focus();
    };

    /** v0.26.3: volver a la pantalla de entrada (alumno o invitado). */
    const backButton = () => {
      const back = button('← Volver al inicio', 'gp-btn lobby-back');
      back.addEventListener('click', () => void backToStart());
      return back;
    };

    const renderRoom = (room: LobbyRoom, myId: string) => {
      const isHost = room.hostId === myId;
      const me = room.players.find((p) => p.id === myId);

      const codeRow = el('div', 'lobby-code');
      codeRow.appendChild(el('span', 'lobby-code-text', room.code));
      const copy = button('Copiar', 'gp-btn gp-btn-small');
      copy.addEventListener('click', () => {
        void navigator.clipboard?.writeText(room.code).then(() => (copy.textContent = '¡Copiado!'));
      });
      codeRow.appendChild(copy);
      card.appendChild(codeRow);
      card.appendChild(el('p', 'login-hint', `Comparte el código con tus compañeros (${room.players.length}/${MAX_ROOM_PLAYERS}).`));

      // Jugadores
      const list = el('ul', 'lobby-players');
      for (const p of room.players) {
        const li = el('li', p.id === myId ? 'lobby-player lobby-me' : 'lobby-player');
        const cls = p.classId ? CLASS_BY_ID[p.classId] : null;
        li.appendChild(el('span', 'lobby-player-name', `${p.id === room.hostId ? '★ ' : ''}${p.name}${p.id === myId ? ' (tú)' : ''}`));
        li.appendChild(el('span', 'lobby-player-class', cls ? `${cls.icon} ${cls.name}` : 'sin clase'));
        const ready = p.id === room.hostId ? 'anfitrión' : p.ready ? '✔ listo' : '… esperando';
        li.appendChild(el('span', p.ready || p.id === room.hostId ? 'lobby-ready on' : 'lobby-ready', ready));
        list.appendChild(li);
      }
      card.appendChild(list);

      // Clase (una por sala)
      card.appendChild(el('div', 'gp-section-title', 'Tu guardián'));
      card.appendChild(
        buildClassList({
          picked: me?.classId ?? null,
          takenBy: (id) => room.players.find((p) => p.classId === id && p.id !== myId)?.name ?? null,
          locked: !!me?.ready && !isHost,
          onPick: (id) => net.request({ t: MSG.pickClass, classId: id })
        })
      );

      // Listo / Empezar / Salir
      const actions = el('div', 'lobby-actions');
      if (isHost) {
        const allSet = room.players.every((p) => p.classId && (p.ready || p.id === room.hostId));
        const start = button(room.players.length > 1 ? '▶ Empezar' : '▶ Empezar (solo)', 'gp-btn gp-btn-primary');
        start.disabled = !allSet;
        start.title = allSet ? '' : 'Todos deben elegir clase y estar listos.';
        start.addEventListener('click', () => net.request({ t: MSG.startMatch }));
        actions.appendChild(start);
      } else {
        const ready = button(me?.ready ? 'Ya no estoy listo' : '✔ Estoy listo', me?.ready ? 'gp-btn' : 'gp-btn gp-btn-primary');
        ready.disabled = !me?.classId;
        ready.addEventListener('click', () => net.request({ t: MSG.setReady, ready: !me?.ready }));
        actions.appendChild(ready);
      }
      const leave = button('Salir');
      leave.addEventListener('click', () => net.request({ t: MSG.leaveRoom }));
      actions.appendChild(leave);
      card.appendChild(actions);
    };

    unsubscribe = net.onChange(render);
  });
}
