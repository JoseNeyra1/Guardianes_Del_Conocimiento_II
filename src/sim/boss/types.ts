import type { RomanSlot } from '../../data/codexData';
import type { ActiveBossMinigame, BossState } from '../../rules/bossRules';
import type { FloorBossProfile } from '../../rules/dungeonGenerator';
import type { StatusSet } from '../../rules/status';
import type { SimBody } from '../physics';
import type { SimWorld } from '../world';

/**
 * v0.11.5: tipos del JEFE en la simulación. Antes todo esto vivía en `game/BossSystem.ts`,
 * `game/FinalBossArena.ts` y `game/bossMinigames/`, mezclado con los sprites de Phaser.
 */

export type BossAttackPattern =
  | 'IDLE'
  | 'DASH'
  // v0.27.4: Amaru de Piedra (jefe final, Forma 1)
  | 'SLITHER'
  | 'TAIL_SLAM'
  | 'BURROW'
  | 'GEYSERS'
  // v0.27.5: Kuntur Solar (jefe final, Forma 2)
  | 'GUST'
  | 'SWOOP'
  | 'TORNADO'
  | 'FEATHERS'
  | 'COOLDOWN'
  // v0.27.0: Degollador de Chavín
  | 'BONE_FAN'
  | 'AMBUSH_JUMP'
  // v0.27.1: Tejedora de Paracas
  | 'NEEDLES'
  | 'THREAD'
  | 'WEB'
  | 'LOOM'
  | 'NEEDLE_SPIRAL'
  // v0.27.2: Ai Apaec
  | 'TIDE'
  | 'CLAWS'
  | 'TUMI'
  | 'RING'
  // v0.27.3: Inca de Obsidiana
  | 'HEAVY_FAN'
  | 'STONE_WALLS'
  | 'ROCKFALL'
  | 'FIRE_COLUMN'
  | 'SOLAR_BEAM';

/** Zona de peligro telegrafiada (marcas de impacto, barridos, estelas). */
export interface HazardZone {
  shape: 'circle' | 'rect';
  x: number;
  y: number;
  r: number;
  w: number;
  h: number;
  /** ms hasta que detona (telegrafía). */
  delayMs: number;
  /** ms que permanece activa tras detonar (estelas). 0 = instantánea. */
  lingerMs: number;
  damage: number;
  detonated: boolean;
  color: number;
}

/** Orbe golpeable de un minijuego (de los viejos; v0.27.4 ya no se usa). */
export interface MinigameOrb {
  slot: RomanSlot | 'RUPTURE';
  x: number;
  y: number;
}

/** v0.27.1: hilo de la Tejedora tendido en el suelo. Frena al pisarlo; los de la red además cortan. */
export interface BossThread {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Aviso antes de tenderse. */
  warnMs: number;
  lifeMs: number;
  hurts: boolean;
}

/** v0.27.2: ola de marea de Ai Apaec: un frente que avanza en línea recta, golpea una vez y empuja. */
export interface BossTide {
  x: number;
  y: number;
  /** Dirección (unitaria). */
  dx: number;
  dy: number;
  /** Jugadores a los que ya golpeó. */
  hit: string[];
}

/** v0.27.3: muro de piedra inca: choca con el jugador, para las balas del jefe y se rompe a golpes. */
export interface BossWall {
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  /** Aviso antes de levantarse (todavía no choca). */
  warnMs: number;
  lifeMs: number;
}

export interface SimBoss {
  profile: FloorBossProfile;
  state: BossState;
  body: SimBody;
  prevX: number;
  prevY: number;
  pattern: BossAttackPattern;
  patternTimerMs: number;
  subStep: number;
  dashDirX: number;
  dashDirY: number;
  dashActive: boolean;
  dashChainRemaining: number;
  spiralOffsetRad: number;
  patternCycleIdx: number;
  /** Ángulo hacia el jugador en el último paso (la vista dibuja el tajo telegrafiado). */
  aimAngle: number;
  /** Ya golpeó en este tajo del jugador (un golpe por tajo). */
  swingHit: boolean;
  orbSwingGuard: boolean;
  hazards: HazardZone[];
  pressureMs: number;
  /** Deslizamiento al centro al empezar un minijuego (antes un tween de Phaser). */
  glide: { fromX: number; fromY: number; toX: number; toY: number; elapsedMs: number; durMs: number } | null;
  orbs: MinigameOrb[];
  /** Sube cuando cambian los objetos del minijuego (la vista los vuelve a crear). */
  mgVersion: number;
  defeated: boolean;
  /** v0.25.0: minijuego del sello en curso en el último paso (al terminar sale `bossSeal`). Solo del servidor. */
  sealSeen: string | null;
  /**
   * v0.18.1: estados del jefe (aturdido y vulnerable, del mazazo en línea del guerrero). Aturdido
   * solo frena sus ataques en combate; el jefe final (Amaru) no se aturde.
   */
  status: StatusSet;
  /** v0.18.2: jugador que lo provocó (vale mientras tenga el estado provocado; '' = nadie). */
  tauntedBy: string;
  /** v0.27.0: dónde va a caer el salto de emboscada (mientras está oculto), o null. */
  mark: { x: number; y: number } | null;
  /** v0.27.0: hasta el próximo chorro de las Cabezas Clavas (fase 3 y 4 del Degollador). */
  jetMs: number;
  /** v0.27.0: cabeza de cada pared (0..2) que va a disparar el próximo chorro: [izquierda, derecha]. */
  jetLanes: number[];
  /** v0.27.1: hilos de la Tejedora. */
  webs: BossThread[];
  /** v0.27.1: aviso del borde de hilos (fase 4 de la Tejedora); 0 = activo. */
  borderMs: number;
  /** v0.27.1: reloj de su vaivén al flotar. */
  hoverMs: number;
  /** v0.27.2: postura de Ai Apaec, y lo que falta para cambiarla. */
  stance: 'cangrejo' | 'guerrero';
  stanceMs: number;
  /** v0.27.2: hacia dónde mira (el cangrejo gira despacio y solo se cubre de frente). */
  facing: number;
  /** v0.27.2: olas de marea en la arena. */
  tides: BossTide[];
  /** v0.27.2: espera para repetir el aviso de las tenazas. */
  guardToastMs: number;
  /** v0.27.3: muros del Inca. */
  walls: BossWall[];
  /** v0.27.3: ángulos de los haces de luz del Inca (vacío: ninguno). */
  beams: number[];
  /** v0.27.3: aviso del haz antes de quemar. */
  beamWarnMs: number;
  /** v0.27.4: el cuerpo del Amaru: cabeza, 3 segmentos y cola (vacío en los demás jefes). */
  snake: { x: number; y: number }[];
  /** v0.27.4: bajo tierra (en una Paqarina): no se le puede pegar ni se ve. */
  hidden: boolean;
  /** v0.27.4: charcos de barro del Amaru (frenan). */
  mud: { x: number; y: number; r: number; ms: number }[];
  /** v0.27.4: Paqarina por la que entra o sale. */
  holeIdx: number;
  /** v0.27.5: forma del jefe final (1: Amaru de Piedra; 2: Kuntur Solar). Los demás jefes, 1. */
  form: 1 | 2;
  /** v0.27.5: charcos de magma de la caldera (queman). */
  magma: { x: number; y: number; r: number }[];
  /** v0.27.5: Nodos Térmicos (puntos seguros; el dash salta entre ellos) y su enfriamiento. */
  nodes: { x: number; y: number; cdMs: number }[];
  /** v0.27.5: Vientos Ígneos: hacia dónde empujan, aviso y lo que les queda. */
  gust: { dx: number; dy: number; warnMs: number; ms: number } | null;
  /** v0.27.5: tornados de fuego que cruzan la sala. */
  tornados: { x: number; y: number; vx: number; vy: number }[];
  /** v0.27.5: quemaduras de los jugadores (solo en el servidor). */
  burns: { id: string; ms: number; tickMs: number }[];
  /** v0.27.5: contadores del Kuntur (ráfagas y bolas de fuego). */
  kMs: number;
  kIdx: number;
}

export type BossSfx =
  | 'bossVulnerable'
  | 'bossShieldLock'
  | 'bossShot'
  | 'puzzleFail'
  | 'puzzleStepOk'
  | 'puzzleSolved'
  | 'enemyHit'
  | 'dash'
  | 'swordSlash'
  | 'pickup'
  | 'playerHurt';

/** Efectos cosméticos del jefe (sonido, aviso, sacudida, número de daño, tajo, explosión). */
export type BossFx =
  | { k: 'sfx'; name: BossSfx }
  | { k: 'toast'; msg: string }
  | { k: 'shake'; ms: number; intensity: number }
  | { k: 'hit'; amount: number; vulnerable: boolean }
  | { k: 'slash'; x: number; y: number; r: number; angle: number }
  | { k: 'boom'; x: number; y: number; color: number };

/** Lo que un minijuego puede usar del jefe. */
export interface MinigameHost {
  readonly world: SimWorld;
  readonly boss: SimBoss;
  readonly state: BossState;
  /** Posición del jefe. */
  readonly bossBody: { x: number; y: number };
  addOrb(slot: MinigameOrb['slot'], x: number, y: number): void;
  clearOrbs(): void;
  /** Vuelve a armar los objetos del minijuego (al pasar de paso). */
  rebuild(): void;
  fireBullet(x: number, y: number, angleRad: number, speed: number): void;
  spawnImpactMarks(px: number, py: number, count: number, delayMs?: number): void;
  /** v0.27.3: zona rectangular que estalla tras `delayMs`. */
  hazardRect(x: number, y: number, w: number, h: number, delayMs: number, damage: number, color?: number): void;
  /** v0.27.4: zona circular que estalla tras `delayMs`. */
  hazardCircle(x: number, y: number, r: number, delayMs: number, damage: number, color?: number): void;
  /** Avanza el giro de las ráfagas en espiral y devuelve el nuevo ángulo. */
  advanceSpiral(stepRad: number): number;
  /** Número al azar del flujo de combate, en [0, 1). */
  random(): number;
  fx(fx: BossFx): void;
  /** Daño del jefe al jugador. */
  strike(amount: number): void;
  /** v0.27.0: daño a cada jugador que cumpla `hits` (embestidas, ondas). */
  strikeWithin(amount: number, hits: (x: number, y: number) => boolean): void;
  /** v0.27.0: minijuego superado: estalla el escudo, se limpian las balas y el jefe queda vulnerable. */
  succeed(msg: string): void;
  /** v0.27.0: minijuego fallado: castigo en área y el jefe se cura. */
  fail(msg: string): void;
}

/** Datos del paso (un solo objeto reutilizado). */
export interface MinigameFrame {
  dtMs: number;
  playerX: number;
  playerY: number;
}

export interface BossMinigameDef<S extends ActiveBossMinigame = ActiveBossMinigame> {
  /** (Antes: minijuego de la arena del Amaru viejo; v0.27.4 ya no queda ninguno.) */
  final: boolean;
  /** Crea los objetos del paso actual (orbes). */
  build?(mg: S, host: MinigameHost): void;
  /** Lógica de cada paso mientras el jefe está escudado (no se usa en los finales). */
  update?(mg: S, host: MinigameHost, f: MinigameFrame): void;
  /** v0.27.0: el jefe no se va al centro de arriba: sigue donde está. */
  inPlace?: boolean;
  /** v0.27.0: el jefe sigue con sus ataques de combate mientras se resuelve. */
  keepsAttacking?: boolean;
  /** v0.27.0: golpe del jugador (tajo o bala) en (x, y) con radio r. Devuelve true si lo usó. */
  hit?(mg: S, host: MinigameHost, x: number, y: number, r: number, from: { x: number; y: number }): boolean;
}

export type BossMinigameRegistry = {
  [K in ActiveBossMinigame['kind']]: BossMinigameDef<Extract<ActiveBossMinigame, { kind: K }>>;
};
