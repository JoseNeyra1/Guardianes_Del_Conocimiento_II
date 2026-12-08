import Phaser from 'phaser';
import { ROOM_CENTER_X, ROOM_CENTER_Y } from '../../game/roomGeometry';

/**
 * v0.14.8: CÁMARA Y EFECTOS DE PANTALLA (antes dentro de `PlayScene`): el halo de luz del
 * jugador, la viñeta de los bordes, las chispas, las sacudidas y seguir al jugador en las salas XL.
 */
export class CameraFx {
  private readonly light: Phaser.GameObjects.Image;
  private readonly sparkEmitter: Phaser.GameObjects.Particles.ParticleEmitter;

  constructor(private readonly scene: Phaser.Scene) {
    // Halo de luz cálida sutil alrededor del jugador
    this.light = scene.add
      .image(ROOM_CENTER_X, ROOM_CENTER_Y, 'light_glow_soft')
      .setTint(0xfde68a)
      .setAlpha(0.22)
      .setScale(1.35)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(8);
    // Viñeta atmosférica sobre los bordes de la mazmorra (v0.8.5: fija a la pantalla)
    scene.add.image(600, 380, 'room_vignette').setScale(2).setDepth(17).setAlpha(0.85).setScrollFactor(0);
    // v0.6.0 (optimización): un solo emisor reutilizable para todas las chispas
    this.sparkEmitter = scene.add
      .particles(0, 0, 'pixel_spark', {
        emitting: false,
        speed: { min: 70, max: 200 },
        lifespan: { min: 160, max: 260 },
        alpha: { start: 1, end: 0 },
        scale: [1, 2],
        maxParticles: 400
      })
      .setDepth(15);
  }

  /** v0.6.0: antes creaba una imagen + un tween por chispa; ahora reutiliza las partículas del emisor. */
  sparks(x: number, y: number, colorHex: number, count = 7): void {
    this.sparkEmitter.setParticleTint(colorHex);
    this.sparkEmitter.explode(count, x, y);
  }

  shake(ms: number, intensity: number): void {
    this.scene.cameras.main.shake(ms, intensity);
  }

  /** El halo sigue al jugador. */
  follow(x: number, y: number): void {
    this.light.setPosition(x, y);
  }

  /** v0.8.5: en las salas XL la cámara sigue al jugador (en las demás queda quieta). */
  followXl(target: Phaser.GameObjects.Sprite): void {
    const cam = this.scene.cameras.main;
    cam.startFollow(target, true, 0.15, 0.15);
    cam.centerOn(target.x, target.y);
  }
}
