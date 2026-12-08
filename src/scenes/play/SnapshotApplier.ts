import { BTN, SIM_STEP_MS_CLIENT, emptyCommand, type FixedStepClock, type PlayerCommand, type SimEvent, type SimFrame, type SimMatch, type SimPlayer } from '../../sim';
import { net, type MatchMsg } from '../../game/netClient';
import { MAX_INPUT_COMMANDS, MSG, SIM_STEPS_PER_TICK } from '../../net/protocol';
import { applySnapshot, type MatchSnapshot } from '../../net/replica';
import { MovePredictor } from '../../net/prediction';
import { debugCheats } from '../../ui/debugPanel';
import type { InputController } from './InputController';

/**
 * v0.12.6: JUEGO POR EL SERVIDOR. La escena no simula: manda los comandos y dibuja las fotos (y
 * los eventos) del servidor sobre su copia de la partida.
 * v0.14.8: todo eso vive aquí (antes dentro de `PlayScene`): la cola de lo que llega, aplicar
 * cada foto y luego los eventos de su tick, el reloj de dibujo (un tick detrás del servidor), la
 * predicción del movimiento propio y el envío de los comandos.
 */

/** Pasos que el dibujo va detrás de la última foto: un tick del servidor (v0.15.0: 2 pasos; antes 3). */
const NET_RENDER_DELAY_STEPS = SIM_STEPS_PER_TICK;

/** Qué cambió con una foto, para que la escena dibuje lo que haga falta. */
export interface SnapshotArrival {
  first: boolean;
  floorChanged: boolean;
  roomChanged: boolean;
  dungeonChanged: boolean;
  runChanged: boolean;
  /** ¿Entre los eventos del tick viene la llegada a una sala o al campamento? */
  arrives: boolean;
}

/** Lo que el juego por red necesita de la escena. */
export interface SnapshotHost {
  match(): SimMatch;
  me(): SimPlayer;
  frame: SimFrame;
  clock: FixedStepClock;
  input: InputController;
  aim(): number;
  /** Una foto quedó aplicada (antes de sus eventos). */
  onSnapshot(a: SnapshotArrival): void;
  onEvent(ev: SimEvent): void;
  /** El servidor rechazó una acción de menú: la foto completa que sigue corrige la copia. */
  onActionRejected(): void;
  drawWorld(delta: number): void;
}

export class SnapshotApplier {
  private queue: MatchMsg[] = [];
  /** Eventos del tick cuya foto aún no llegó (se aplican después de la foto). */
  private events: SimEvent[] = [];
  /** Ya llegó la primera foto completa: antes no hay nada que dibujar. */
  synced = false;
  /**
   * Reloj de dibujo en pasos de la simulación: avanza parejo (60 por segundo, un poco más rápido
   * o más lento para ir un tick detrás del servidor) aunque las fotos lleguen a destiempo.
   */
  private showTick = 0;
  /** Paso desde el que se interpola (donde se dibujaba al llegar la foto) y el de la foto. */
  private fromTick = 0;
  private toTick = 0;
  private cheats = '';
  /** v0.12.8: el jugador local se mueve al instante (predicción) y se corrige con las fotos. */
  readonly predictor: MovePredictor;

  constructor(private readonly host: SnapshotHost) {
    this.predictor = new MovePredictor(host.me().id);
  }

  /** Empieza a escuchar las fotos y los eventos del servidor; devuelve cómo dejar de hacerlo. */
  listen(): () => void {
    return net.onMatch((m) => this.queue.push(m));
  }

  /** Aplica lo que llegó del servidor, en orden: cada foto y luego los eventos de su tick. */
  pump(): void {
    if (this.queue.length === 0) return;
    const queue = this.queue;
    this.queue = [];
    for (const m of queue) {
      if (m.t === MSG.events) this.events.push(...m.events);
      else if (m.t === MSG.snapshot) this.apply(m.s);
      else if (!m.ok) this.host.onActionRejected();
    }
  }

  private apply(s: MatchSnapshot): void {
    // Hasta la primera foto completa no hay copia que poner al día (llegó a mitad de partida)
    if (!this.synced && !s.full) {
      this.events = [];
      return;
    }
    const h = this.host;
    const match = h.match();
    const me = h.me();
    const first = !this.synced;
    this.synced = true;
    const res = applySnapshot(match, s, first ? 1 : h.frame.alpha);
    this.predictor.reconcile(match, me, s.acks[me.id] ?? 0, h.clock.alpha, first || res.roomChanged);
    match.world.events = [];
    if (first || res.roomChanged || s.ent.tick < this.showTick) this.showTick = s.ent.tick;
    this.fromTick = this.showTick;
    this.toTick = s.ent.tick;
    h.frame.alpha = this.alpha();
    const events = this.events;
    this.events = [];
    // Sin el evento de llegada (recargó la página, mira desde otra pestaña): la vista sale de la foto
    const arrives = events.some((ev) => ev.type === 'campEntered' || ev.type === 'roomEntered');
    h.onSnapshot({ first, floorChanged: res.floorChanged, roomChanged: res.roomChanged, dungeonChanged: res.dungeonChanged, runChanged: res.runChanged, arrives });
    for (const ev of events) h.onEvent(ev);
  }

  /** Cuánto se avanzó de la foto anterior a la actual según el reloj de dibujo. */
  private alpha(): number {
    const span = this.toTick - this.fromTick;
    return span > 0 ? Math.min(1, Math.max(0, (this.showTick - this.fromTick) / span)) : 1;
  }

  /** El reloj de dibujo va ~1 tick del servidor detrás de la última foto, a ritmo parejo. */
  advanceClock(delta: number): void {
    const steps = delta / SIM_STEP_MS_CLIENT;
    const behind = this.toTick - this.showTick;
    const rate = Math.min(1.6, Math.max(0.6, 1 + (behind - NET_RENDER_DELAY_STEPS) * 0.12));
    this.showTick = Math.min(this.toTick, this.showTick + steps * rate);
    this.host.frame.alpha = this.alpha();
  }

  /**
   * Un comando por paso de 60 Hz (el servidor da 2 por tick). v0.14.6: salen apenas se generan
   * (antes se juntaban de a 3: hasta 50 ms más de espera antes de que el servidor los viera).
   */
  sendCommands(cmd: PlayerCommand, steps: number): void {
    const out: PlayerCommand[] = [];
    const match = this.host.match();
    const me = this.host.me();
    for (let i = 0; i < steps; i++) {
      const c = this.host.input.stamp(cmd);
      out.push(c);
      this.predictor.push(match, me, c);
    }
    for (let i = 0; i < out.length; i += MAX_INPUT_COMMANDS) net.sendInput(out.slice(i, i + MAX_INPUT_COMMANDS));
  }

  /**
   * Con un menú abierto. Solo: comandos de pausa (el servidor no avanza la partida, como antes).
   * v0.13.1: en grupo la partida sigue: tu héroe se queda quieto y el resto se sigue dibujando.
   */
  idle(delta: number): void {
    const h = this.host;
    const steps = h.clock.advance(delta);
    h.input.dropCarry();
    const coop = h.match().players.length > 1;
    this.sendCommands({ ...emptyCommand(0), aim: h.aim(), held: coop ? 0 : BTN.pause }, steps);
    if (coop && this.synced) {
      this.advanceClock(delta);
      h.drawWorld(delta);
    }
  }

  /** Trucos del panel de depuración: si cambian, se mandan al servidor (si los permite). */
  syncCheats(): void {
    const key = `${debugCheats.infiniteHp}|${debugCheats.infiniteMana}`;
    if (key === this.cheats || !net.state.welcome?.debug) return;
    this.cheats = key;
    net.sendDebug({ op: 'cheats', infiniteHp: debugCheats.infiniteHp, infiniteMana: debugCheats.infiniteMana });
  }
}
