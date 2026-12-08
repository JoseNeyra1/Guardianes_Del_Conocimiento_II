/** Caballero: cifras y tipos que comparten el estado y las habilidades. */

export const EMBISTE_SPEED = 900;
export const SAW_OUT_SPEED = 700;
export const SAW_RETURN_SPEED = 820;
export const SAW_SPIN_RADIUS = 66;
export const SAW_TICK_MS = 250;
export const TAJO_SPEED = 760;
export const TAJO_STUN_MS = 650;
export const JUICIO_TICK_MS = 200;
export const JUICIO_PULL_SPEED = 240;

export interface SimWave {
  id: number;
  x: number;
  y: number;
  dirX: number;
  dirY: number;
  angle: number;
  scale: number;
  traveled: number;
  range: number;
  speed: number;
  damage: number;
  pierce: boolean;
  destroyBullets: boolean;
  stunMs: number;
  /** Ids de los enemigos ya golpeados. */
  hit: Set<number>;
  hitBoss: boolean;
  /** v0.10.0 (Tajo Tier III): golpes repetidos cada `tickMs` a lo que esté dentro de `radius`. */
  tickMs: number;
  tickDamage: number;
  tickTimer: number;
  /** Velocidad con la que arrastra a los enemigos que toca (0 = no arrastra). */
  push: number;
  radius: number;
}

export interface WaveOpts {
  damage: number;
  range: number;
  speed: number;
  pierce: boolean;
  destroyBullets: boolean;
  stunMs: number;
  scale?: number;
  tickMs?: number;
  tickDamage?: number;
  push?: number;
  radius?: number;
}

export interface SimSaw {
  x: number;
  y: number;
  state: 'OUT' | 'SPIN' | 'RETURN';
  dirX: number;
  dirY: number;
  traveled: number;
  range: number;
  spinMs: number;
  tickMs: number;
  damage: number;
  tier3: boolean;
}
