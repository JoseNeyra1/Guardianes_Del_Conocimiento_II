import { DATA_HASH, MSG, PROTOCOL_VERSION, WS_PATH, decodeServer, encode, type ClientMsg, type LobbyRoomView, type ServerMsg, type WelcomeMsg } from '../net/protocol';
import type { PlayerCommand } from '../sim/commands';
import type { DebugOp } from '../sim/run/debug';
import type { RunAction } from '../sim/run/actions';

/**
 * v0.12.2: CLIENTE DE RED del navegador. Abre el WebSocket con el servidor de partidas (mismo
 * origen: las cookies de sesión del alumno o del invitado viajan solas), se presenta con la
 * versión del protocolo y mide la latencia con pings. Reconecta solo, con espera creciente.
 * Todavía no manda comandos: la partida sigue en el navegador hasta la 0.12.5.
 * v0.12.3: también lleva la sala del lobby (`room`) y manda las órdenes del lobby.
 * v0.12.6: lleva la partida: manda los comandos, acciones de menú y órdenes de depuración, y
 * pasa a la escena de juego las fotos y los eventos del servidor (`onMatch`).
 */

/** Lo de la partida que llega del servidor. */
export type MatchMsg = Extract<ServerMsg, { t: typeof MSG.snapshot | typeof MSG.events | typeof MSG.actionResult }>;
export type NetStatus = 'connecting' | 'online' | 'offline' | 'outdated';

export interface NetState {
  status: NetStatus;
  /** Quién es el jugador para el servidor (tras el `welcome`). */
  welcome: WelcomeMsg | null;
  /** Ida y vuelta del último ping (ms). */
  rttMs: number | null;
  /** Último error que mandó el servidor. */
  lastError: string | null;
  /** v0.12.3: la sala del lobby en la que está (null: ninguna). */
  room: LobbyRoomView | null;
  /** v0.12.3: último aviso del lobby (código equivocado, clase ocupada…). */
  lobbyError: string | null;
  /** v0.12.4: tick de la última foto de la partida en el servidor (null: sin partida). */
  serverTick: number | null;
  /** v0.12.8: carga del servidor: ms del último tick de todas las partidas y de la suya. */
  serverTickMs: number | null;
  matchTickMs: number | null;
}

const PING_EVERY_MS = 2000;
const RETRY_MIN_MS = 1000;
const RETRY_MAX_MS = 15_000;

type Listener = (state: Readonly<NetState>) => void;
type MatchListener = (msg: MatchMsg) => void;

export class NetClient {
  readonly state: NetState = { status: 'offline', welcome: null, rttMs: null, lastError: null, room: null, lobbyError: null, serverTick: null, serverTickMs: null, matchTickMs: null };
  private ws: WebSocket | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retryMs = RETRY_MIN_MS;
  private stopped = true;
  private readonly listeners = new Set<Listener>();
  private readonly matchListeners = new Set<MatchListener>();
  private actionSeq = 0;
  /** Lo de la partida que llegó antes de que la escena escuche (mientras carga el juego). */
  private backlog: MatchMsg[] = [];
  /**
   * v0.26.3: hasta la primera bienvenida de esta carga de la página, el `hello` va con `fresh`: así el
   * servidor sabe que el invitado recargó o volvió a entrar (empieza de cero) y no que se le cortó la red.
   */
  private freshPending = true;

  constructor(private readonly url?: string) {}

  onChange(fn: Listener): () => void {
    this.listeners.add(fn);
    fn(this.state);
    return () => this.listeners.delete(fn);
  }

  /** v0.12.6: fotos, eventos y respuestas de la partida (la escena de juego). */
  onMatch(fn: MatchListener): () => void {
    this.matchListeners.add(fn);
    const pending = this.backlog;
    this.backlog = [];
    for (const m of pending) fn(m);
    return () => this.matchListeners.delete(fn);
  }

  /** Comandos de entrada (como mucho `MAX_INPUT_COMMANDS` por mensaje). */
  sendInput(cmds: PlayerCommand[]): void {
    if (cmds.length > 0) this.send({ t: MSG.input, cmds });
  }

  /** Acción de menú o consumible; devuelve su id (llega en `actionResult`). */
  sendAction(action: RunAction): number {
    const id = ++this.actionSeq;
    this.send({ t: MSG.action, id, action });
    return id;
  }

  /** Orden del panel de depuración (el servidor la ignora si no las permite). */
  sendDebug(op: DebugOp): void {
    this.send({ t: MSG.debug, op });
  }

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.open();
  }

  stop(): void {
    this.stopped = true;
    this.clearTimers();
    this.ws?.close(1000);
    this.ws = null;
    this.set({ status: 'offline' });
  }

  private open(): void {
    this.clearTimers();
    this.set({ status: 'connecting' });
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url ?? defaultUrl());
    } catch {
      this.scheduleRetry();
      return;
    }
    this.ws = ws;
    ws.addEventListener('open', () => this.send({ t: MSG.hello, v: PROTOCOL_VERSION, h: DATA_HASH, ...(this.freshPending ? { fresh: true } : {}) }));
    ws.addEventListener('message', (ev) => {
      if (typeof ev.data !== 'string') return;
      const msg = decodeServer(ev.data);
      if (msg) this.handle(msg);
    });
    ws.addEventListener('close', () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.clearTimers();
      if (this.state.status === 'outdated') return; // recargar la página, no reintentar
      this.set({ status: 'offline', rttMs: null, room: null });
      if (!this.stopped) this.scheduleRetry();
    });
  }

  private handle(msg: ServerMsg): void {
    switch (msg.t) {
      case MSG.welcome:
        this.freshPending = false;
        this.retryMs = RETRY_MIN_MS;
        this.set({ status: 'online', welcome: msg, lastError: null });
        this.ping();
        this.pingTimer = setInterval(() => this.ping(), PING_EVERY_MS);
        break;
      case MSG.pong:
        this.set({ rttMs: Math.max(0, Math.round(performance.now() - msg.at)), serverTickMs: msg.tickMs, matchTickMs: msg.matchTickMs });
        break;
      case MSG.snapshot:
        if (this.state.serverTick === null) this.set({ serverTick: msg.s.ent.tick });
        else this.state.serverTick = msg.s.ent.tick; // 30 por segundo: sin avisar a los oyentes
        this.toMatch(msg);
        break;
      case MSG.events:
      case MSG.actionResult:
        this.toMatch(msg);
        break;
      case MSG.room:
        this.set({ room: msg.room, lobbyError: null, ...(msg.room?.state === 'playing' ? {} : { serverTick: null }) });
        break;
      case MSG.lobbyError:
        this.set({ lobbyError: msg.msg });
        break;
      case MSG.error:
        this.set({ lastError: `${msg.code}: ${msg.msg}`, ...(msg.code === 'VERSION' ? { status: 'outdated' as const } : {}) });
        break;
    }
  }

  private toMatch(msg: MatchMsg): void {
    if (this.matchListeners.size > 0) {
      for (const fn of this.matchListeners) fn(msg);
      return;
    }
    // Sin escena todavía: se guarda (con tope; la escena espera una foto completa igual)
    this.backlog.push(msg);
    if (this.backlog.length > 400) this.backlog.splice(0, 100);
  }

  /** Manda una orden del lobby (si no hay conexión se pierde: el lobby lo indica). */
  request(msg: ClientMsg): boolean {
    if (this.state.status !== 'online') return false;
    this.send(msg);
    return true;
  }

  private ping(): void {
    // v0.14.6: con el último ida y vuelta medido, para que el servidor sepa el ping de cada jugador
    const rtt = this.state.rttMs;
    this.send(rtt === null ? { t: MSG.ping, at: performance.now() } : { t: MSG.ping, at: performance.now(), rtt });
  }

  private send(msg: ClientMsg): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(encode(msg));
  }

  private scheduleRetry(): void {
    const wait = this.retryMs;
    this.retryMs = Math.min(RETRY_MAX_MS, this.retryMs * 2);
    this.retryTimer = setTimeout(() => this.open(), wait);
  }

  private clearTimers(): void {
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.pingTimer = null;
    this.retryTimer = null;
  }

  private set(patch: Partial<NetState>): void {
    Object.assign(this.state, patch);
    for (const fn of this.listeners) fn(this.state);
  }
}

function defaultUrl(): string {
  const { protocol, host } = window.location;
  return `${protocol === 'https:' ? 'wss:' : 'ws:'}//${host}${WS_PATH}`;
}

/** La conexión del juego (una por pestaña). */
export const net = new NetClient();
