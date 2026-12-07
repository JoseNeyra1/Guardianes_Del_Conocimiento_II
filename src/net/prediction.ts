import { BTN, type PlayerCommand } from '../sim/commands';
import { kitOf, statsOf, type SimMatch } from '../sim/match';
import { createPlayerState } from '../sim/player/state';
import { stepPlayer, type SimPlayer } from '../sim/player/playerSim';

/**
 * v0.12.8: PREDICCIÓN del movimiento del jugador local. El servidor manda, pero sus fotos llegan
 * con el retraso de la red: si el jugador esperara la foto para moverse, cada tecla tardaría un
 * ida y vuelta. El navegador mueve a SU jugador al instante con el mismo paso que el servidor
 * (`stepPlayer`: caminar, dash, muros) y, cuando llega una foto, RECONCILIA: parte de la posición
 * del servidor y repite los comandos que el servidor aún no aplicó (los posteriores al `ack`).
 * Si la predicción se equivocó (un empujón, una habilidad), la diferencia se corrige de a poco.
 *
 * Solo se predice el movimiento; golpes, daño, enemigos y salas siguen llegando del servidor.
 */

/** Más que esto de diferencia es un salto (puerta, renacer): se corrige de golpe. */
const SNAP_ERROR = 120;
/** En cuánto tiempo se corrige la mitad de un error de predicción (ms). */
const ERROR_HALF_LIFE_MS = 45;
/** Comandos sin confirmar como máximo (sin respuesta del servidor no se predice más allá). */
const MAX_PENDING = 90;

export class MovePredictor {
  /** El jugador local como lo ve el navegador (posición predicha). */
  readonly player: SimPlayer;
  private pending: PlayerCommand[] = [];
  /** Lo que falta corregir del último error de predicción (px): se suma al dibujo y se apaga. */
  private errX = 0;
  private errY = 0;
  private synced = false;

  constructor(id: string) {
    this.player = { id, body: { x: 0, y: 0, r: 0, vx: 0, vy: 0 }, prevX: 0, prevY: 0, state: createPlayerState(id), moving: false, lastSeq: -1, downed: false, away: false };
  }

  get pendingCount(): number {
    return this.pending.length;
  }

  /** Un comando que se acaba de mandar al servidor: el jugador local lo hace ya. */
  push(match: SimMatch, server: SimPlayer, cmd: PlayerCommand): void {
    // Antes de la primera foto solo se guarda: se repite al reconciliar
    this.pending.push(cmd);
    if (this.pending.length > MAX_PENDING) this.pending.shift();
    if (this.synced) this.step(match, server, cmd);
  }

  /**
   * Llegó una foto: el jugador vuelve a la posición del servidor (con `ack` aplicado) y se
   * repiten los comandos posteriores. `alpha`: cuánto se avanzó en el paso que se dibuja.
   * `reset`: cambio de sala o de piso, o la primera foto (sin corregir de a poco).
   */
  reconcile(match: SimMatch, server: SimPlayer, ack: number, alpha: number, reset: boolean): void {
    // Donde se veía (predicción + error que faltaba corregir)
    const before = this.synced && !reset ? this.render(alpha, 0) : null;
    while (this.pending.length > 0 && this.pending[0].seq <= ack) this.pending.shift();
    this.copyFrom(server);
    for (const cmd of this.pending) this.step(match, server, cmd);
    if (this.pending.length === 0) {
      this.player.prevX = this.player.body.x;
      this.player.prevY = this.player.body.y;
    }
    this.synced = true;
    if (!before) {
      this.errX = 0;
      this.errY = 0;
      return;
    }
    const now = this.at(alpha);
    this.errX = before.x - now.x;
    this.errY = before.y - now.y;
    if (Math.hypot(this.errX, this.errY) > SNAP_ERROR) {
      this.errX = 0;
      this.errY = 0;
    }
  }

  /** Dónde se dibuja el jugador local (`alpha`: avance dentro del paso, `dtMs`: tiempo del cuadro). */
  render(alpha: number, dtMs: number): { x: number; y: number } {
    const k = Math.pow(0.5, dtMs / ERROR_HALF_LIFE_MS);
    this.errX *= k;
    this.errY *= k;
    if (Math.abs(this.errX) < 0.05) this.errX = 0;
    if (Math.abs(this.errY) < 0.05) this.errY = 0;
    const p = this.at(alpha);
    return { x: p.x + this.errX, y: p.y + this.errY };
  }

  /** Posición predicha dentro del paso (sin el error por corregir). */
  private at(alpha: number): { x: number; y: number } {
    const p = this.player;
    return { x: p.prevX + (p.body.x - p.prevX) * alpha, y: p.prevY + (p.body.y - p.prevY) * alpha };
  }

  private copyFrom(server: SimPlayer): void {
    const p = this.player;
    Object.assign(p.body, server.body);
    p.prevX = server.body.x;
    p.prevY = server.body.y;
    p.moving = server.moving;
    p.lastSeq = server.lastSeq;
    const { status: _status, ...timers } = server.state;
    Object.assign(p.state, timers);
  }

  /** Un paso de movimiento (los menús abiertos pausan la partida: no hay paso). */
  private step(match: SimMatch, server: SimPlayer, cmd: PlayerCommand): void {
    // v0.13.2: caído no se mueve (mira hasta revivir en la sala siguiente)
    if (cmd.held & BTN.pause || server.downed) return;
    const world = match.world;
    const events = world.events.length;
    const movement = kitOf(match, server).movement();
    stepPlayer(world, this.player, cmd, world.stepMs, { moveSpeed: statsOf(match, server).moveSpeed, movement });
    // El dash y sus efectos los avisa el servidor: aquí no se emite nada
    world.events.length = events;
  }
}
