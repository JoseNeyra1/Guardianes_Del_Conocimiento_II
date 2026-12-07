import type Phaser from 'phaser';
import type { RomanSlot } from '../../data/codexData';
import type { ActiveBossMinigame, BossMinigameKind, BossState } from '../../rules/bossRules';

export interface MinigameOrbVisual {
  slot: RomanSlot | 'RUPTURE';
  sprite: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
}

/**
 * v0.8.10: lo que BossSystem le presta a un minijuego (su API pública para ellos).
 * Los minijuegos no se importan entre sí ni los usa nadie más que BossSystem.
 */
export interface MinigameHost {
  readonly scene: Phaser.Scene;
  readonly state: BossState;
  readonly bossSprite: Phaser.Physics.Arcade.Sprite;
  /** Capa de dibujo de la arena (se limpia y redibuja cada frame en los minijuegos que la usan). */
  readonly arenaGfx: Phaser.GameObjects.Graphics | null;
  /** Orbe golpeable con la espada (BossSystem resuelve el golpe según su `slot`). */
  addOrb(orb: MinigameOrbVisual): void;
  addZoneLabel(label: Phaser.GameObjects.Text): void;
  clearVisuals(): void;
  /** Vuelve a construir los objetos del minijuego (al pasar de paso). */
  rebuild(): void;
  fireBullet(x: number, y: number, angleRad: number, speed: number): void;
  spawnImpactMarks(px: number, py: number, count: number, delayMs?: number): void;
  /** Avanza el giro de las ráfagas en espiral y devuelve el nuevo ángulo. */
  advanceSpiral(stepRad: number): number;
}

/** Datos del frame (un solo objeto reutilizado: no se reserva memoria por frame). */
export interface MinigameFrame {
  deltaMs: number;
  playerX: number;
  playerY: number;
  onDamagePlayer: (amount: number) => void;
  onToast: (msg: string) => void;
}

export interface BossMinigameDef<S extends ActiveBossMinigame = ActiveBossMinigame> {
  /** Minijuego del jefe final: lo mueve FinalBossArena y el jefe lleva el anillo verde. */
  final: boolean;
  /** Crea los objetos del paso actual (orbes, etiquetas de zona…). */
  build?(mg: S, host: MinigameHost): void;
  /** Lógica de cada frame mientras el jefe está escudado (no se usa en los finales). */
  update?(mg: S, host: MinigameHost, f: MinigameFrame): void;
  /** "Bajo fuego" mientras se resuelve. Devuelve los ms hasta la siguiente presión. */
  pressure?(mg: S, host: MinigameHost, playerX: number, playerY: number): number;
}

export type BossMinigameRegistry = {
  [K in BossMinigameKind]: BossMinigameDef<Extract<ActiveBossMinigame, { kind: K }>>;
};
