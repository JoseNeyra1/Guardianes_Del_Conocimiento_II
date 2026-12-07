import type Phaser from 'phaser';
import type { DungeonRoom } from '../../rules/dungeonGenerator';
import type { RunState } from '../../rules/runState';
import type { PlayerStats } from '../../rules/stats';
import type { BossSystem } from '../BossSystem';
import type { EnemySystem } from '../EnemySystem';
import type { PuzzleRoomSystem } from '../PuzzleRoomSystem';
import type { SkillSystem } from '../SkillSystem';
import type { PlayerId } from '../../scenes/rooms/types';
import type { SimPlayer, SimWorld } from '../../sim';

/**
 * v0.8.6: lo que PlayScene le presta a los módulos de `game/player/`. Las funciones se leen
 * en cada uso (sala actual, stats, etc. cambian durante la partida).
 */
export interface PlayerHost {
  /** Id del jugador dueño de estos módulos (va en los eventos). */
  playerId: PlayerId;
  scene: Phaser.Scene;
  sprite: Phaser.Physics.Arcade.Sprite;
  /** v0.11.2: el cuerpo del jugador vive en la simulación: su velocidad se fija aquí. */
  setPlayerVelocity(vx: number, vy: number): void;
  /** v0.11.6: el mundo del piso y el jugador en la simulación (para las reglas compartidas). */
  simWorld(): SimWorld;
  simPlayer(): SimPlayer;
  run(): RunState;
  stats(): PlayerStats;
  enemies(): EnemySystem;
  boss(): BossSystem;
  puzzles(): PuzzleRoomSystem;
  skills(): SkillSystem;
  inHub(): boolean;
  /** Piso actual (1–4). */
  floor(): number;
  currentRoom(): DungeonRoom;
  aimAngle(): number;
  toast(msg: string): void;
  sparks(x: number, y: number, color: number, count?: number): void;
  onBossDefeated(): void;
  syncHud(): void;
  /** Bomba: derriba los muros agrietados que alcance (si las puertas están abiertas). */
  blastSecretWalls(x: number, y: number, radius: number): void;
  /** El jugador cayó: renace en la sala de inicio. */
  onDowned(): void;
}
