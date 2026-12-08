/**
 * v0.11.2: COMANDOS DE ENTRADA. Es lo único que el jugador le da a la simulación: el germen del
 * protocolo de la 0.12 (el cliente enviará estos comandos al servidor, numerados con `seq`).
 * El teclado y el mouse se traducen a un comando por cuadro en el cliente.
 */

/** Botones como bits (caben en un número: barato de enviar por la red). */
export const BTN = {
  attack: 1 << 0,
  dash: 1 << 1,
  interact: 1 << 2,
  secondary: 1 << 3,
  skill1: 1 << 4,
  skill2: 1 << 5,
  skill3: 1 << 6,
  skill4: 1 << 7,
  potion: 1 << 8,
  bomb: 1 << 9,
  /**
   * v0.12.6: hay un menú abierto (tienda, inventario, Códice, mapa…): el servidor no avanza la
   * partida, como cuando corría en el navegador. Se manda mantenido (`held`).
   */
  pause: 1 << 10
} as const;

/** Botones de habilidad en el orden de las ranuras Q R F X. */
export const SKILL_BUTTONS = [BTN.skill1, BTN.skill2, BTN.skill3, BTN.skill4] as const;

export interface PlayerCommand {
  /** Número del comando (crece de a uno). La simulación aplica los `pressed` una sola vez por seq. */
  seq: number;
  /** Dirección de movimiento: -1, 0 o 1 en cada eje. */
  moveX: number;
  moveY: number;
  /** Ángulo de apuntado (radianes). */
  aim: number;
  /** v0.18.5: distancia al cursor (px); sin ella, las habilidades usan su alcance máximo. */
  aimDist?: number;
  /** Botones mantenidos. */
  held: number;
  /** Botones que se apretaron en este comando (flanco de bajada). */
  pressed: number;
  /** Botones que se soltaron en este comando. */
  released: number;
}

export function emptyCommand(seq = 0): PlayerCommand {
  return { seq, moveX: 0, moveY: 0, aim: 0, held: 0, pressed: 0, released: 0 };
}

export const isHeld = (cmd: PlayerCommand, btn: number): boolean => (cmd.held & btn) !== 0;
export const wasPressed = (cmd: PlayerCommand, btn: number): boolean => (cmd.pressed & btn) !== 0;
export const wasReleased = (cmd: PlayerCommand, btn: number): boolean => (cmd.released & btn) !== 0;
