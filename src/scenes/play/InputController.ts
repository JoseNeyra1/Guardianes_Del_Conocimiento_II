import Phaser from 'phaser';
import { BTN, SKILL_BUTTONS, type PlayerCommand } from '../../sim';
import { isCodexOpen, isPuzzleNoteModalOpen } from '../../ui/codexModal';
import { isGeneratorModalOpen } from '../../ui/generatorModal';
import { isGamePanelOpen } from '../../ui/gamePanel';

/**
 * v0.14.8: TECLADO Y MOUSE → COMANDOS (antes dentro de `PlayScene`). Cada cuadro arma un
 * comando con lo apretado; los botones apretados que aún no consumió ningún paso de la partida
 * se guardan (`carry`) y van en el primer comando que salga (`stamp`).
 */

const KEY_NAMES = ['W', 'A', 'S', 'D', 'SPACE', 'SHIFT', 'E', 'J', 'T', 'N', 'M', 'V', 'Q', 'R', 'F', 'X', 'I', 'ONE', 'TWO', 'F7', 'F8'] as const;
export type KeyName = (typeof KEY_NAMES)[number];

/** ¿Hay una ventana abierta encima del juego? (Códice, generador, nota del acertijo, panel) */
export function isAnyModalOpen(): boolean {
  return isCodexOpen() || isGeneratorModalOpen() || isPuzzleNoteModalOpen() || isGamePanelOpen();
}

export class InputController {
  readonly keys: Record<KeyName, Phaser.Input.Keyboard.Key>;
  private readonly cursors: Phaser.Types.Input.Keyboard.CursorKeys;
  /** Número del último comando (uno por paso de la partida). */
  private seq = 0;
  /** Botones apretados y soltados con el mouse entre cuadros. */
  private pendingPressed = 0;
  private pendingReleased = 0;
  /** v0.12.5: botones que aún no consumió ningún paso (un cuadro puede no dar pasos). */
  private carryPressed = 0;
  private carryReleased = 0;

  /** `blocked`: si el clic no cuenta (ventana abierta, mapa grande). */
  constructor(
    private readonly scene: Phaser.Scene,
    blocked: () => boolean
  ) {
    const kb = scene.input.keyboard!;
    this.cursors = kb.createCursorKeys();
    this.keys = Object.fromEntries(KEY_NAMES.map((k) => [k, kb.addKey(Phaser.Input.Keyboard.KeyCodes[k])])) as Record<KeyName, Phaser.Input.Keyboard.Key>;

    // Clic derecho = acción secundaria de la clase (escudo, qorilazo): sin menú contextual
    scene.input.mouse?.disableContextMenu();
    scene.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (blocked()) return;
      // v0.11.2: el clic entra al próximo comando
      if (pointer.rightButtonDown()) {
        this.pendingPressed |= BTN.secondary;
        return;
      }
      if (pointer.leftButtonDown()) this.pendingPressed |= BTN.attack;
    });
    scene.input.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (!pointer.rightButtonDown()) this.pendingReleased |= BTN.secondary;
    });
  }

  /** ¿La tecla se acaba de apretar? (consume el flanco) */
  justDown(key: KeyName): boolean {
    return Phaser.Input.Keyboard.JustDown(this.keys[key]);
  }

  /**
   * Cursor en coordenadas del mundo. v0.8.5: se recalcula con la cámara, porque en las salas XL
   * la cámara se mueve aunque el mouse esté quieto.
   */
  pointerWorld(): { x: number; y: number } | null {
    const ptr = this.scene.input.activePointer;
    if (!ptr || (ptr.x === 0 && ptr.y === 0)) return null;
    const w = ptr.positionToCamera(this.scene.cameras.main) as Phaser.Math.Vector2;
    return { x: w.x, y: w.y };
  }

  /** Ángulo de puntería desde (x, y) hacia el cursor (sin cursor: `fallback`). */
  aimFrom(x: number, y: number, fallback: number): number {
    const w = this.pointerWorld();
    return w ? Phaser.Math.Angle.Between(x, y, w.x, w.y) : fallback;
  }

  /** v0.18.5: distancia de (x, y) al cursor (sin cursor: undefined). */
  aimDistFrom(x: number, y: number): number | undefined {
    const w = this.pointerWorld();
    return w ? Math.round(Math.hypot(w.x - x, w.y - y)) : undefined;
  }

  /** Teclado y mouse → el comando de este cuadro (v0.11.2). Su número lo pone `stamp`; sus botones se guardan con `carry`. */
  build(aim: number, aimDist?: number): PlayerCommand {
    const k = this.keys;
    const jd = Phaser.Input.Keyboard.JustDown;
    let pressed = this.pendingPressed;
    let released = this.pendingReleased;
    let held = 0;
    this.pendingPressed = 0;
    this.pendingReleased = 0;
    // Se miran las dos teclas del dash para consumir ambos flancos
    const dashSpace = jd(k.SPACE);
    const dashShift = jd(k.SHIFT);
    if (dashSpace || dashShift) pressed |= BTN.dash;
    if (jd(k.J)) pressed |= BTN.attack;
    if (jd(k.E)) pressed |= BTN.interact;
    if (jd(k.ONE)) pressed |= BTN.potion;
    if (jd(k.TWO)) pressed |= BTN.bomb;
    [k.Q, k.R, k.F, k.X].forEach((key, i) => {
      const btn = SKILL_BUTTONS[i];
      if (jd(key)) pressed |= btn;
      if (Phaser.Input.Keyboard.JustUp(key)) released |= btn;
      if (key.isDown) held |= btn;
    });
    if (this.scene.input.activePointer.rightButtonDown()) held |= BTN.secondary;
    const c = this.cursors;
    const moveX = (k.D.isDown || c.right.isDown ? 1 : 0) - (k.A.isDown || c.left.isDown ? 1 : 0);
    const moveY = (k.S.isDown || c.down.isDown ? 1 : 0) - (k.W.isDown || c.up.isDown ? 1 : 0);
    const cmd: PlayerCommand = { seq: this.seq, moveX, moveY, aim, held, pressed, released };
    if (aimDist !== undefined) cmd.aimDist = aimDist;
    return cmd;
  }

  /** Guarda los botones del comando del cuadro hasta que un paso los consuma. */
  carry(cmd: PlayerCommand): void {
    this.carryPressed |= cmd.pressed;
    this.carryReleased |= cmd.released;
  }

  /** El comando de UN paso: número nuevo y los botones guardados (que así se consumen). */
  stamp(cmd: PlayerCommand): PlayerCommand {
    const c: PlayerCommand = { ...cmd, seq: ++this.seq, pressed: this.carryPressed, released: this.carryReleased };
    this.carryPressed = 0;
    this.carryReleased = 0;
    return c;
  }

  /** Olvida los botones guardados (con un menú abierto no cuentan). */
  dropCarry(): void {
    this.carryPressed = 0;
    this.carryReleased = 0;
  }

  /** Consume pulsaciones acumuladas mientras había un modal abierto (evita reabrirlo al cerrarlo). */
  drain(): void {
    for (const k of Object.values(this.keys)) Phaser.Input.Keyboard.JustDown(k);
    this.pendingPressed = 0;
    this.pendingReleased = 0;
  }
}
