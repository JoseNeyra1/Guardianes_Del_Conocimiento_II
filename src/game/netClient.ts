import { MSG, PROTOCOL_VERSION, WS_PATH, decodeServer, encode, type ClientMsg, type LobbyRoomView, type ServerMsg, type WelcomeMsg } from '../net/protocol';

/**
 * v0.12.2: CLIENTE DE RED del navegador. Abre el WebSocket con el servidor de partidas (mismo
 * origen: las cookies de sesión del alumno o del invitado viajan solas), se presenta con la
 * versión del protocolo y mide la latencia con pings. Reconecta solo, con espera creciente.
 * Todavía no manda comandos: la partida sigue en el navegador hasta la 0.12.5.
 * v0.12.3: también lleva la sala del lobby (`room`) y manda las órdenes del lobby.
 */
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
}

const PING_EVERY_MS = 2000;
const RETRY_MIN_MS = 1000;
const RETRY_MAX_MS = 15_000;

type Listener = (state: Readonly<NetState>) => void;

export class NetClient {
  readonly state: NetState = { status: 'offline', welcome: null, rttMs: null, lastError: null, room: null, lobbyError: null, serverTick: null };
  private ws: WebSocket | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retryMs = RETRY_MIN_MS;
  private stopped = true;
  private readonly listeners = new Set<Listener>();

  constructor(private readonly url?: string) {}

  onChange(fn: Listener): () => void {
    this.listeners.add(fn);
    fn(this.state);
    return () => this.listeners.delete(fn);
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
    ws.addEventListener('open', () => this.send({ t: MSG.hello, v: PROTOCOL_VERSION }));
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
        this.retryMs = RETRY_MIN_MS;
        this.set({ status: 'online', welcome: msg, lastError: null });
        this.ping();
        this.pingTimer = setInterval(() => this.ping(), PING_EVERY_MS);
        break;
      case MSG.pong:
        this.set({ rttMs: Math.max(0, Math.round(performance.now() - msg.at)) });
        break;
      case MSG.snapshot:
        // Hasta la 0.12.5 el navegador no dibuja la partida del servidor: solo se muestra que corre
        this.set({ serverTick: msg.s.tick });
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

  /** Manda una orden del lobby (si no hay conexión se pierde: el lobby lo indica). */
  request(msg: ClientMsg): boolean {
    if (this.state.status !== 'online') return false;
    this.send(msg);
    return true;
  }

  private ping(): void {
    this.send({ t: MSG.ping, at: performance.now() });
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
