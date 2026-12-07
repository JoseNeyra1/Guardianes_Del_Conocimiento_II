import Phaser from 'phaser';
import type { DungeonRoom } from '../rules/dungeonGenerator';
import { ROOM_CENTER_X, ROOM_CENTER_Y } from './roomGeometry';
import { sfx } from './soundFx';

/**
 * SALA DE PREGUNTAS (v0.5.0): el Pilar de la Crónica arriba y el cofre en la tarima.
 * Las preguntas se responden en un panel DOM (quizPanel); aquí solo se dibuja la sala
 * y se decide qué hace la tecla E según la posición del jugador.
 */

const PILLAR_X = ROOM_CENTER_X;
const PILLAR_Y = ROOM_CENTER_Y - 112;

export type QuizInteraction = 'PILLAR' | 'CHEST' | null;

export class QuizRoomSystem {
  private scene: Phaser.Scene;
  private objects: Phaser.GameObjects.GameObject[] = [];
  private chestSprite: Phaser.GameObjects.Image | null = null;
  private chestLabel: Phaser.GameObjects.Text | null = null;
  private chestGlow: Phaser.GameObjects.Image | null = null;
  private pillarLabel: Phaser.GameObjects.Text | null = null;

  /** v0.11.2: el pilar frena al jugador en la simulación (la escena lo registra). */
  public blockPlayer: (obj: Phaser.GameObjects.GameObject) => void = () => {};

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  clear(): void {
    for (const obj of this.objects) obj.destroy();
    this.objects = [];
    this.chestSprite = null;
    this.chestLabel = null;
    this.chestGlow = null;
    this.pillarLabel = null;
  }

  build(room: DungeonRoom, player: Phaser.Physics.Arcade.Sprite): void {
    this.clear();
    if (!room.quiz) return;

    const glow = this.scene.add
      .image(PILLAR_X, PILLAR_Y, 'light_glow_soft')
      .setTint(0xf59e0b)
      .setAlpha(0.3)
      .setScale(1.2)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(3);
    const pillar = this.scene.physics.add.staticSprite(PILLAR_X, PILLAR_Y, 'puzzle_problem_pillar').setDepth(6);
    const body = pillar.body as Phaser.Physics.Arcade.StaticBody;
    body.setSize(38, 26);
    body.setOffset(9, 36);
    this.blockPlayer(pillar);
    this.pillarLabel = this.scene.add
      .text(PILLAR_X, PILLAR_Y - 38, '', {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '11.5px',
        fontStyle: 'bold',
        align: 'center',
        color: '#fef08a',
        backgroundColor: '#110c15ee',
        padding: { x: 7, y: 3 }
      })
      .setOrigin(0.5)
      .setDepth(9);

    const rug = this.scene.add.image(ROOM_CENTER_X, ROOM_CENTER_Y + 14, 'rug_ceremonial').setDepth(1);
    const dais = this.scene.add.image(ROOM_CENTER_X, ROOM_CENTER_Y + 14, 'dais_stone').setDepth(2);
    this.chestGlow = this.scene.add
      .image(ROOM_CENTER_X, ROOM_CENTER_Y + 8, 'light_glow_soft')
      .setScale(1.45)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(3);
    this.chestSprite = this.scene.add.image(ROOM_CENTER_X, ROOM_CENTER_Y + 6, 'chest_locked').setDepth(6);
    this.chestLabel = this.scene.add
      .text(ROOM_CENTER_X, ROOM_CENTER_Y + 46, '', {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '11.5px',
        fontStyle: 'bold',
        backgroundColor: '#0f172acc',
        padding: { x: 6, y: 2 }
      })
      .setOrigin(0.5)
      .setDepth(7);

    this.objects.push(
      glow,
      pillar,
      this.pillarLabel,
      rug,
      dais,
      this.chestGlow,
      this.chestSprite,
      this.chestLabel
    );
    this.refresh(room);
  }

  refresh(room: DungeonRoom): void {
    const quiz = room.quiz;
    if (!quiz || !this.chestSprite || !this.chestLabel || !this.chestGlow || !this.pillarLabel) return;
    const total = quiz.questions?.length ?? 3;
    this.pillarLabel.setText(
      quiz.solved
        ? `📜 Crónica respondida (${total - quiz.mistakes}/${total})`
        : quiz.index > 0
          ? `📜 Continuar preguntas ${quiz.index}/${total} [E]`
          : '📜 Pilar de la Crónica — Responder [E]'
    );
    this.chestSprite.setTexture(room.chestOpened ? 'chest_open' : quiz.solved ? 'chest_unlocked' : 'chest_locked');
    this.chestGlow.setTint(quiz.solved ? 0xfacc15 : 0x38bdf8).setAlpha(quiz.solved ? 0.42 : 0.22);
    const tier = quiz.chestTier === 'EPICO' ? 'ÉPICO' : quiz.chestTier === 'RARO' ? 'RARO' : 'COMÚN';
    this.chestLabel
      .setText(
        room.chestOpened
          ? 'Cofre abierto'
          : quiz.solved
            ? `🔓 Cofre ${tier} — Abrir [E]`
            : '🔒 Responde las preguntas del Pilar'
      )
      .setColor(quiz.solved ? '#fde047' : '#cbd5e1');
  }

  /** Qué abre la tecla E desde esta posición. */
  interactionAt(room: DungeonRoom, x: number, y: number): QuizInteraction {
    const quiz = room.quiz;
    if (!quiz) return null;
    if (!quiz.solved && Phaser.Math.Distance.Between(x, y, PILLAR_X, PILLAR_Y + 12) < 80) return 'PILLAR';
    if (quiz.solved && !room.chestOpened && Phaser.Math.Distance.Between(x, y, ROOM_CENTER_X, ROOM_CENTER_Y + 10) < 86) {
      return 'CHEST';
    }
    return null;
  }

  openChest(room: DungeonRoom): void {
    room.chestOpened = true;
    sfx.puzzleSolved();
    this.refresh(room);
  }
}
