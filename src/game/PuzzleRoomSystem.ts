import Phaser from 'phaser';
import { ROMAN_SLOTS, type RomanSlot } from '../data/codexData';
import type { DungeonRoom } from '../rules/dungeonGenerator';
import {
  placePedestalOnBase,
  pressSequentialButton,
  toggleBooleanTorch,
  validateBooleanTorches,
  validatePairsPedestals,
  type MovablePedestalState,
  type PuzzleRoomState
} from '../rules/puzzleRules';
import {
  ROOM_CENTER_X,
  ROOM_CENTER_Y,
  ROOM_INNER_H,
  ROOM_INNER_W,
  ROOM_INNER_X,
  ROOM_INNER_Y,
  getRomanSlotWorldPos,
  tileToWorld
} from './roomGeometry';
import { sfx } from './soundFx';
import { hideNoteBanner, openPuzzleNoteModal } from '../ui/codexModal';

const PROBLEM_PILLAR_X = ROOM_CENTER_X;
const PROBLEM_PILLAR_Y = ROOM_CENTER_Y - 112;

const PEDESTAL_WALL_PAD = 32;
const PEDESTAL_MIN_X = ROOM_INNER_X + PEDESTAL_WALL_PAD;
const PEDESTAL_MAX_X = ROOM_INNER_X + ROOM_INNER_W - PEDESTAL_WALL_PAD;
const PEDESTAL_MIN_Y = ROOM_INNER_Y + PEDESTAL_WALL_PAD;
const PEDESTAL_MAX_Y = ROOM_INNER_Y + ROOM_INNER_H - PEDESTAL_WALL_PAD;

interface PedestalVisual {
  id: string;
  state: MovablePedestalState;
  sprite: Phaser.Physics.Arcade.Sprite;
  label: Phaser.GameObjects.Text;
}

export class PuzzleRoomSystem {
  private scene: Phaser.Scene;
  /** v0.6: aviso extra del Pilar (p. ej. "Te falta la hoja X"). Lo asigna PlayScene. */
  public pillarExtraHint: ((room: DungeonRoom) => string | null) | null = null;
  private playerRef: Phaser.Physics.Arcade.Sprite | null = null;
  private objects: Phaser.GameObjects.GameObject[] = [];
  private slotGraphics: Partial<Record<RomanSlot, Phaser.GameObjects.Graphics>> = {};
  private slotStatusTexts: Partial<Record<RomanSlot, Phaser.GameObjects.Text>> = {};
  private problemPillarLabel: Phaser.GameObjects.Text | null = null;
  private chestSprite: Phaser.GameObjects.Image | null = null;
  private chestLabel: Phaser.GameObjects.Text | null = null;
  private pedestals: PedestalVisual[] = [];
  private carriedPedestalId: string | null = null;
  private stepCooldownMs = 0;

  /**
   * v0.11.2: los pilares y pedestales frenan al jugador en la simulación. La escena asigna
   * estos dos (registrar un bloqueo y mover al jugador).
   */
  public blockPlayer: (obj: Phaser.GameObjects.GameObject) => void = () => {};
  public movePlayer: (x: number, y: number) => void = (x, y) => this.playerRef?.setPosition(x, y);

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  clear(): void {
    for (const obj of this.objects) {
      obj.destroy();
    }
    this.objects = [];
    this.playerRef = null;
    this.slotGraphics = {};
    this.slotStatusTexts = {};
    this.problemPillarLabel = null;
    this.chestSprite = null;
    this.chestLabel = null;
    this.pedestals = [];
    this.carriedPedestalId = null;
    hideNoteBanner();
  }

  buildPuzzleRoom(
    room: DungeonRoom,
    player: Phaser.Physics.Arcade.Sprite,
    onToast: (msg: string) => void
  ): void {
    this.clear();
    this.playerRef = player;
    const puzzle = room.puzzle;
    if (!puzzle) return;

    // 1. PILAR INTERACTIVO DEL PROBLEMA arriba del cofre (dejando despejada la puerta norte)
    const pillarGlow = this.scene.add
      .image(PROBLEM_PILLAR_X, PROBLEM_PILLAR_Y, 'light_glow_soft')
      .setTint(0xfbbf24)
      .setAlpha(0.28)
      .setScale(1.15)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(3);

    const pillarSprite = this.scene.physics.add
      .staticSprite(PROBLEM_PILLAR_X, PROBLEM_PILLAR_Y, 'puzzle_problem_pillar')
      .setDepth(6);
    const pillarBody = pillarSprite.body as Phaser.Physics.Arcade.StaticBody;
    pillarBody.setSize(38, 26);
    pillarBody.setOffset(9, 36);

    this.blockPlayer(pillarSprite);

    this.problemPillarLabel = this.scene.add
      .text(PROBLEM_PILLAR_X, PROBLEM_PILLAR_Y - 38, '🗿 Leer Problema [E]', {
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

    this.objects.push(
      pillarGlow,
      pillarSprite,
      this.problemPillarLabel
    );

    // 2. Alfombra ceremonial Pixel Art + Tarima de piedra 3/4 + Cofre en medio
    const rug = this.scene.add.image(ROOM_CENTER_X, ROOM_CENTER_Y + 14, 'rug_ceremonial').setDepth(1);
    const dais = this.scene.add.image(ROOM_CENTER_X, ROOM_CENTER_Y + 14, 'dais_stone').setDepth(2);
    const chestGlow = this.scene.add
      .image(ROOM_CENTER_X, ROOM_CENTER_Y + 8, 'light_glow_soft')
      .setTint(puzzle.solved ? 0xfacc15 : 0x38bdf8)
      .setAlpha(puzzle.solved ? 0.42 : 0.22)
      .setScale(1.45)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(3);
    this.objects.push(rug, dais, chestGlow);

    const chestTex = room.chestOpened
      ? 'chest_open'
      : puzzle.solved
        ? 'chest_unlocked'
        : 'chest_locked';
    this.chestSprite = this.scene.add
      .image(ROOM_CENTER_X, ROOM_CENTER_Y + 6, chestTex)
      .setDepth(6);
    this.chestLabel = this.scene.add
      .text(ROOM_CENTER_X, ROOM_CENTER_Y + 46, this.getChestCaption(room, puzzle), {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '11.5px',
        fontStyle: 'bold',
        color: puzzle.solved ? '#fde047' : '#cbd5e1',
        backgroundColor: '#0f172acc',
        padding: { x: 6, y: 2 }
      })
      .setOrigin(0.5)
      .setDepth(7);
    this.objects.push(this.chestSprite, this.chestLabel);

    // Altar/Palanca de validación junto al cofre para Booleano y Pares
    if (puzzle.kind === 'BOOLEANO' || puzzle.kind === 'PARES') {
      const altarX = ROOM_CENTER_X;
      const altarY = ROOM_CENTER_Y + 86;
      const altar = this.scene.add
        .rectangle(altarX, altarY, 134, 26, 0x3b283d, 0.95)
        .setStrokeStyle(2, 0xf59e0b)
        .setDepth(4);
      const altarTxt = this.scene.add
        .text(altarX, altarY, '⚙️ Validar [E]', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '11.5px',
          fontStyle: 'bold',
          color: '#fef08a'
        })
        .setOrigin(0.5)
        .setDepth(5);
      this.objects.push(altar, altarTxt);
    }

    // 3. Los 4 espacios en las esquinas: I, II, III y IV
    for (const slot of ROMAN_SLOTS) {
      const pos = getRomanSlotWorldPos(slot);
      const concept = puzzle.slots[slot];

      const sg = this.scene.add.graphics().setDepth(3);
      this.slotGraphics[slot] = sg;
      this.objects.push(sg);

      const romanTxt = this.scene.add
        .text(pos.x - 30, pos.y - 34, slot, {
          fontFamily: 'Georgia, serif',
          fontSize: '17px',
          fontStyle: 'bold',
          color: '#f8fafc',
          backgroundColor: '#0f172acc',
          padding: { x: 5, y: 1 }
        })
        .setOrigin(0.5)
        .setDepth(5);

      const glyphTxt = this.scene.add
        .text(pos.x, pos.y - 2, concept.symbol, {
          fontFamily: 'Segoe UI Symbol, sans-serif',
          fontSize: '30px',
          fontStyle: 'bold',
          color: concept.color
        })
        .setOrigin(0.5)
        .setDepth(5);

      const statusTxt = this.scene.add
        .text(pos.x, pos.y + 36, '', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '11.5px',
          fontStyle: 'bold',
          color: '#e2e8f0',
          backgroundColor: '#0f172acc',
          padding: { x: 5, y: 1 }
        })
        .setOrigin(0.5)
        .setDepth(5);

      this.slotStatusTexts[slot] = statusTxt;
      this.objects.push(romanTxt, glyphTxt, statusTxt);
    }

    // 4. Si es PARES, crear los 4 pilares de reliquia sólidos (solo movibles por agarre [E], sin empuje)
    if (puzzle.kind === 'PARES') {
      const startOffsets = [
        { x: ROOM_CENTER_X - 145, y: ROOM_CENTER_Y - 35 },
        { x: ROOM_CENTER_X + 145, y: ROOM_CENTER_Y - 35 },
        { x: ROOM_CENTER_X - 145, y: ROOM_CENTER_Y + 55 },
        { x: ROOM_CENTER_X + 145, y: ROOM_CENTER_Y + 55 }
      ];

      puzzle.pedestals.forEach((pState, idx) => {
        const rawPos = pState.placedOnSlot
          ? getRomanSlotWorldPos(pState.placedOnSlot)
          : pState.floorX !== undefined && pState.floorY !== undefined
            ? { x: pState.floorX, y: pState.floorY }
            : startOffsets[idx];

        const spawnX = Phaser.Math.Clamp(rawPos.x, PEDESTAL_MIN_X, PEDESTAL_MAX_X);
        const spawnY = Phaser.Math.Clamp(rawPos.y, PEDESTAL_MIN_Y, PEDESTAL_MAX_Y);

        const pedSprite = this.scene.physics.add.sprite(spawnX, spawnY, 'pedestal_movable');
        pedSprite.setDepth(8);
        pedSprite.setImmovable(true);
        pedSprite.setPushable(false);
        const body = pedSprite.body as Phaser.Physics.Arcade.Body;
        body.setSize(34, 34, true);
        body.pushable = false;
        body.moves = false;

        // Colisión sólida e inamovible: jamás se empuja al caminar contra él
        this.blockPlayer(pedSprite);

        const pedLabel = this.scene.add
          .text(spawnX, spawnY - 36, `${pState.relicIcon}\n${pState.relicName}`, {
            fontFamily: 'Segoe UI, sans-serif',
            fontSize: '10.5px',
            fontStyle: 'bold',
            align: 'center',
            color: '#fef9c3',
            backgroundColor: '#1e293bdd',
            padding: { x: 4, y: 2 }
          })
          .setOrigin(0.5)
          .setDepth(9);

        this.pedestals.push({ id: pState.id, state: pState, sprite: pedSprite, label: pedLabel });
        this.objects.push(pedSprite, pedLabel);
      });
    }

    this.refreshVisuals(room, puzzle);
    onToast(`Sala de Acertijo: ${puzzle.kind} — Acércate al Pilar [E] para leer el problema`);
  }

  private getChestCaption(room: DungeonRoom, puzzle: PuzzleRoomState): string {
    if (room.chestOpened) return 'Cofre Abierto';
    if (puzzle.solved) return `🔓 Abrir Cofre ${puzzle.chestTier} [E]`;
    return `🔒 Cofre (${puzzle.chestTier})`;
  }

  private refreshVisuals(room: DungeonRoom, puzzle: PuzzleRoomState): void {
    for (const slot of ROMAN_SLOTS) {
      const sg = this.slotGraphics[slot];
      const st = this.slotStatusTexts[slot];
      if (!sg || !st) continue;

      const pos = getRomanSlotWorldPos(slot);
      sg.clear();

      if (puzzle.kind === 'SECUENCIAL') {
        const orderIdx = puzzle.pressedSequence.indexOf(slot);
        const active = orderIdx !== -1 || puzzle.solved;
        sg.fillStyle(0x110c15, 1);
        sg.fillRect(pos.x - 44, pos.y - 44, 88, 88);
        sg.fillStyle(active ? 0x14532d : 0x1e293b, 0.96);
        sg.fillRect(pos.x - 40, pos.y - 40, 80, 80);
        sg.lineStyle(3, active ? 0x4ade80 : 0x38bdf8, 1);
        sg.strokeRect(pos.x - 40, pos.y - 40, 80, 80);
        st.setText(active ? `✔ Orden #${orderIdx + 1}` : 'Botón [Pisar / E]')
          .setColor(active ? '#86efac' : '#cbd5e1');
      } else if (puzzle.kind === 'BOOLEANO') {
        const lit = puzzle.currentBoolean[slot];
        sg.fillStyle(0x110c15, 1);
        sg.fillRect(pos.x - 44, pos.y - 44, 88, 88);
        sg.fillStyle(lit ? 0x7c2d12 : 0x272330, 0.96);
        sg.fillRect(pos.x - 40, pos.y - 40, 80, 80);
        sg.lineStyle(3, lit ? 0xf97316 : 0x64748b, 1);
        sg.strokeRect(pos.x - 40, pos.y - 40, 80, 80);
        if (lit) {
          sg.fillStyle(0xfacc15, 0.26);
          sg.fillCircle(pos.x, pos.y, 58);
          sg.lineStyle(2, 0x38bdf8, 0.85);
          sg.strokeRect(pos.x - 48, pos.y - 48, 96, 96);
        }
        st.setText(lit ? '🔥 Antorcha ON [E]' : '⚫ Antorcha OFF [E]')
          .setColor(lit ? '#fdba74' : '#94a3b8');
      } else {
        // PARES: base receptora I, II, III, IV tallada en piedra
        const hasPedestal = puzzle.pedestals.some((p) => p.placedOnSlot === slot);
        sg.fillStyle(0x110c15, 1);
        sg.fillRect(pos.x - 48, pos.y - 48, 96, 96);
        sg.fillStyle(hasPedestal ? 0x1e3a8a : 0x241f2b, 0.95);
        sg.fillRect(pos.x - 44, pos.y - 44, 88, 88);
        sg.lineStyle(3, hasPedestal ? 0x38bdf8 : 0x94a3b8, 1);
        sg.strokeRect(pos.x - 44, pos.y - 44, 88, 88);
        st.setText(hasPedestal ? 'Pilar encajado' : `Base ${slot}`)
          .setColor(hasPedestal ? '#7dd3fc' : '#cbd5e1');
      }
    }

    if (this.chestSprite && this.chestLabel) {
      const tex = room.chestOpened
        ? 'chest_open'
        : puzzle.solved
          ? 'chest_unlocked'
          : 'chest_locked';
      this.chestSprite.setTexture(tex);
      this.chestLabel
        .setText(this.getChestCaption(room, puzzle))
        .setColor(puzzle.solved ? '#fde047' : '#cbd5e1');
    }
  }

  /**
   * Busca una coordenada interior válida y despejada para soltar un pilar sólido
   * sin salirse jamás de las paredes ni tapar puertas, cofre u otros pilares.
   */
  private findSafeFloorDropPos(
    playerX: number,
    playerY: number,
    facingAngle: number,
    ignorePedestalId: string
  ): { x: number; y: number } {
    const doorwaySpots = [
      { x: ROOM_CENTER_X, y: ROOM_INNER_Y + 28 },
      { x: ROOM_CENTER_X, y: ROOM_INNER_Y + ROOM_INNER_H - 28 },
      { x: ROOM_INNER_X + 28, y: ROOM_CENTER_Y },
      { x: ROOM_INNER_X + ROOM_INNER_W - 28, y: ROOM_CENTER_Y }
    ];
    const cornerPots = [tileToWorld(0, 0), tileToWorld(12, 6)];

    const isSpotValid = (cx: number, cy: number): boolean => {
      if (cx < PEDESTAL_MIN_X || cx > PEDESTAL_MAX_X || cy < PEDESTAL_MIN_Y || cy > PEDESTAL_MAX_Y) {
        return false;
      }
      if (Phaser.Math.Distance.Between(cx, cy, PROBLEM_PILLAR_X, PROBLEM_PILLAR_Y + 12) < 54) {
        return false;
      }
      if (Phaser.Math.Distance.Between(cx, cy, ROOM_CENTER_X, ROOM_CENTER_Y + 14) < 76) {
        return false;
      }
      for (const dw of doorwaySpots) {
        if (Phaser.Math.Distance.Between(cx, cy, dw.x, dw.y) < 58) return false;
      }
      for (const pot of cornerPots) {
        if (Phaser.Math.Distance.Between(cx, cy, pot.x, pot.y) < 42) return false;
      }
      for (const other of this.pedestals) {
        if (other.id === ignorePedestalId) continue;
        if (Phaser.Math.Distance.Between(cx, cy, other.sprite.x, other.sprite.y) < 44) {
          return false;
        }
      }
      return true;
    };

    // Primero delante del personaje (hacia donde mira), alejándose si no cabe; solo después
    // se prueban ángulos cada vez más girados respecto a esa dirección.
    const angleOffsets = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6].map((k) => (k * Math.PI) / 6);
    for (const off of angleOffsets) {
      for (const radius of [42, 56, 76, 98]) {
        const ang = facingAngle + off;
        const cx = Phaser.Math.Clamp(Math.round(playerX + Math.cos(ang) * radius), PEDESTAL_MIN_X, PEDESTAL_MAX_X);
        const cy = Phaser.Math.Clamp(Math.round(playerY + Math.sin(ang) * radius), PEDESTAL_MIN_Y, PEDESTAL_MAX_Y);
        if (isSpotValid(cx, cy)) {
          return { x: cx, y: cy };
        }
      }
    }

    return {
      x: Phaser.Math.Clamp(ROOM_CENTER_X - 145, PEDESTAL_MIN_X, PEDESTAL_MAX_X),
      y: Phaser.Math.Clamp(ROOM_CENTER_Y - 35, PEDESTAL_MIN_Y, PEDESTAL_MAX_Y)
    };
  }

  /**
   * Separa suavemente al jugador del pilar sólido recién colocado para que no quede solapado.
   */
  private nudgePlayerClearOfPillar(pillarX: number, pillarY: number): void {
    if (!this.playerRef) return;
    const dx = this.playerRef.x - pillarX;
    const dy = this.playerRef.y - pillarY;
    const dist = Math.hypot(dx, dy);
    const minClearance = 38;
    if (dist >= minClearance) return;

    // Empujar hacia el centro de la sala si estaba exactamente encima del centro del pilar
    const fallbackAng = Phaser.Math.Angle.Between(pillarX, pillarY, ROOM_CENTER_X, ROOM_CENTER_Y);
    const ang = dist > 2 ? Math.atan2(dy, dx) : fallbackAng;
    const nx = Phaser.Math.Clamp(
      pillarX + Math.cos(ang) * minClearance,
      ROOM_INNER_X + 22,
      ROOM_INNER_X + ROOM_INNER_W - 22
    );
    const ny = Phaser.Math.Clamp(
      pillarY + Math.sin(ang) * minClearance,
      ROOM_INNER_Y + 22,
      ROOM_INNER_Y + ROOM_INNER_H - 22
    );
    this.movePlayer(nx, ny);
  }

  handleInteractKey(
    room: DungeonRoom,
    playerX: number,
    playerY: number,
    onToast: (msg: string) => void,
    onOpenRewardChest: (tier: 'EPICO' | 'RARO' | 'COMUN') => void,
    facingAngle = Math.PI / 2
  ): void {
    const puzzle = room.puzzle;
    if (!puzzle) return;

    // 0. Si estamos cerca del Pilar del Problema (y no llevamos un pilar de reliquia cargado), abrir el enunciado
    if (!this.carriedPedestalId) {
      const distProblemPillar = Phaser.Math.Distance.Between(
        playerX,
        playerY,
        PROBLEM_PILLAR_X,
        PROBLEM_PILLAR_Y + 12
      );
      if (distProblemPillar < 76) {
        sfx.puzzleStepOk();
        const extra = this.pillarExtraHint?.(room) ?? null;
        openPuzzleNoteModal(
          puzzle.noteTitle,
          puzzle.noteText,
          extra ? `${extra}  ·  ${puzzle.codexHint}` : puzzle.codexHint
        );
        return;
      }
    }

    // 1. Si el cofre central está desbloqueado y estamos cerca, abrirlo
    if (puzzle.solved && !room.chestOpened) {
      const distChest = Phaser.Math.Distance.Between(playerX, playerY, ROOM_CENTER_X, ROOM_CENTER_Y + 10);
      if (distChest < 86) {
        room.chestOpened = true;
        sfx.puzzleSolved();
        this.refreshVisuals(room, puzzle);
        onOpenRewardChest(puzzle.chestTier);
        return;
      }
    }

    // 2. Lógica por tipo de acertijo
    if (puzzle.kind === 'SECUENCIAL' && !puzzle.solved) {
      const nearSlot = this.findNearestSlot(playerX, playerY, 72);
      if (nearSlot) {
        this.triggerSequentialSlot(room, puzzle, nearSlot, onToast);
      }
      return;
    }

    if (puzzle.kind === 'BOOLEANO' && !puzzle.solved) {
      const nearSlot = this.findNearestSlot(playerX, playerY, 76);
      if (nearSlot) {
        toggleBooleanTorch(puzzle, nearSlot);
        sfx.puzzleStepOk();
        this.refreshVisuals(room, puzzle);
        return;
      }
      const distAltar = Phaser.Math.Distance.Between(playerX, playerY, ROOM_CENTER_X, ROOM_CENTER_Y + 72);
      if (distAltar < 95) {
        const res = validateBooleanTorches(puzzle);
        if (res.solvedNow) sfx.puzzleSolved();
        else if (res.mistakeNow) {
          sfx.puzzleFail();
          this.scene.cameras.main.shake(160, 0.008);
        }
        onToast(res.progressText);
        this.refreshVisuals(room, puzzle);
      }
      return;
    }

    if (puzzle.kind === 'PARES' && !puzzle.solved) {
      // Si lleva un pilar agarrado, soltarlo o encajarlo en una base I..IV
      if (this.carriedPedestalId) {
        const pv = this.pedestals.find((p) => p.id === this.carriedPedestalId);
        if (!pv) {
          this.carriedPedestalId = null;
          return;
        }

        const nearSlot = this.findNearestSlot(playerX, playerY, 84);
        if (nearSlot) {
          const occupiedByOther = puzzle.pedestals.some(
            (other) => other.id !== pv.id && other.placedOnSlot === nearSlot
          );
          if (occupiedByOther) {
            sfx.puzzleFail();
            onToast(`La Base ${nearSlot} ya tiene otro pilar. Retíralo antes o suéltalo fuera.`);
            return;
          }

          this.carriedPedestalId = null;
          const pos = getRomanSlotWorldPos(nearSlot);
          const body = pv.sprite.body as Phaser.Physics.Arcade.Body;
          pv.sprite.setDepth(8);
          pv.sprite.clearTint();
          pv.sprite.setPosition(pos.x, pos.y);
          body.enable = true;
          body.reset(pos.x, pos.y);
          pv.state.floorX = undefined;
          pv.state.floorY = undefined;
          this.nudgePlayerClearOfPillar(pos.x, pos.y);

          const snapRes = placePedestalOnBase(puzzle, pv.id, nearSlot);
          sfx.puzzleStepOk();
          if (snapRes.solvedNow) {
            sfx.puzzleSolved();
            onToast('¡Los 4 pilares están en sus bases correctas! Abre el cofre [E].');
          } else {
            onToast(`Pilar colocado en Base ${nearSlot}.`);
          }
          this.refreshVisuals(room, puzzle);
          return;
        }

        // Soltar sobre el suelo interior caminable
        this.carriedPedestalId = null;
        const dropPos = this.findSafeFloorDropPos(playerX, playerY, facingAngle, pv.id);
        const body = pv.sprite.body as Phaser.Physics.Arcade.Body;
        pv.sprite.setDepth(8);
        pv.sprite.clearTint();
        pv.sprite.setPosition(dropPos.x, dropPos.y);
        body.enable = true;
        body.reset(dropPos.x, dropPos.y);
        pv.state.floorX = dropPos.x;
        pv.state.floorY = dropPos.y;
        this.nudgePlayerClearOfPillar(dropPos.x, dropPos.y);

        placePedestalOnBase(puzzle, pv.id, null);
        sfx.puzzleStepOk();
        onToast('Pilar soltado en el suelo.');
        this.refreshVisuals(room, puzzle);
        return;
      }

      // Si está cerca del altar central, validar explícitamente
      const distAltar = Phaser.Math.Distance.Between(playerX, playerY, ROOM_CENTER_X, ROOM_CENTER_Y + 86);
      if (distAltar < 68) {
        const res = validatePairsPedestals(puzzle);
        if (res.solvedNow) sfx.puzzleSolved();
        else if (res.mistakeNow) {
          sfx.puzzleFail();
          this.scene.cameras.main.shake(160, 0.008);
        }
        onToast(res.progressText);
        this.refreshVisuals(room, puzzle);
        return;
      }

      // Si está cerca de un pilar, agarrarlo con [E] para movilizarlo
      let closestPed: PedestalVisual | null = null;
      let bestDist = 76;
      for (const pv of this.pedestals) {
        const d = Phaser.Math.Distance.Between(playerX, playerY, pv.sprite.x, pv.sprite.y);
        if (d < bestDist) {
          bestDist = d;
          closestPed = pv;
        }
      }
      if (closestPed) {
        this.carriedPedestalId = closestPed.id;
        const body = closestPed.sprite.body as Phaser.Physics.Arcade.Body;
        body.enable = false;
        closestPed.sprite.setDepth(12);
        closestPed.sprite.setTint(0xfef08a);
        placePedestalOnBase(puzzle, closestPed.id, null);
        sfx.puzzleStepOk();
        onToast('Pilar agarrado — Acércate a una base (I, II, III, IV) y pulsa [E] para soltarlo.');
        this.refreshVisuals(room, puzzle);
      }
    }
  }

  handleSwordHit(
    room: DungeonRoom,
    hitX: number,
    hitY: number,
    radius: number,
    onToast: (msg: string) => void
  ): boolean {
    const puzzle = room.puzzle;
    if (!puzzle || puzzle.solved) return false;

    const nearSlot = this.findNearestSlot(hitX, hitY, radius + 20);
    if (!nearSlot) return false;

    if (puzzle.kind === 'SECUENCIAL') {
      this.triggerSequentialSlot(room, puzzle, nearSlot, onToast);
    } else if (puzzle.kind === 'BOOLEANO') {
      toggleBooleanTorch(puzzle, nearSlot);
      sfx.puzzleStepOk();
      this.refreshVisuals(room, puzzle);
    }
    return true;
  }

  private triggerSequentialSlot(
    room: DungeonRoom,
    puzzle: PuzzleRoomState,
    slot: RomanSlot,
    onToast: (msg: string) => void
  ): void {
    const res = pressSequentialButton(puzzle, slot);
    if (res.solvedNow) {
      sfx.puzzleSolved();
    } else if (res.mistakeNow) {
      sfx.puzzleFail();
      this.scene.cameras.main.shake(160, 0.008);
    } else if (res.progressText) {
      sfx.puzzleStepOk();
    }
    if (res.progressText) onToast(res.progressText);
    this.refreshVisuals(room, puzzle);
  }

  private findNearestSlot(x: number, y: number, maxDist: number): RomanSlot | null {
    let best: RomanSlot | null = null;
    let bestD = maxDist;
    for (const slot of ROMAN_SLOTS) {
      const p = getRomanSlotWorldPos(slot);
      const d = Phaser.Math.Distance.Between(x, y, p.x, p.y);
      if (d < bestD) {
        bestD = d;
        best = slot;
      }
    }
    return best;
  }

  update(
    deltaMs: number,
    room: DungeonRoom,
    playerX: number,
    playerY: number,
    onToast: (msg: string) => void
  ): void {
    const puzzle = room.puzzle;
    if (!puzzle) return;

    if (this.problemPillarLabel) {
      const nearPillar =
        !this.carriedPedestalId &&
        Phaser.Math.Distance.Between(playerX, playerY, PROBLEM_PILLAR_X, PROBLEM_PILLAR_Y + 12) < 76;
      this.problemPillarLabel
        .setText(nearPillar ? '📜 [E] Leer Problema' : '🗿 Leer Problema [E]')
        .setColor(nearPillar ? '#fde047' : '#fef3c7');
    }

    if (this.stepCooldownMs > 0) {
      this.stepCooldownMs -= deltaMs;
    }

    // En SECUENCIAL también se puede activar pisando el botón directamente
    if (puzzle.kind === 'SECUENCIAL' && !puzzle.solved && this.stepCooldownMs <= 0) {
      const stepped = this.findNearestSlot(playerX, playerY, 36);
      if (stepped && !puzzle.pressedSequence.includes(stepped)) {
        this.stepCooldownMs = 480;
        this.triggerSequentialSlot(room, puzzle, stepped, onToast);
      }
    }

    // Actualizar posición en agarre e indicadores visuales de los pilares en PARES
    if (puzzle.kind === 'PARES') {
      let nearestGrabbableId: string | null = null;
      if (!this.carriedPedestalId && !puzzle.solved) {
        let bestD = 76;
        for (const pv of this.pedestals) {
          const d = Phaser.Math.Distance.Between(playerX, playerY, pv.sprite.x, pv.sprite.y);
          if (d < bestD) {
            bestD = d;
            nearestGrabbableId = pv.id;
          }
        }
      }

      for (const pv of this.pedestals) {
        if (this.carriedPedestalId === pv.id) {
          const carryX = Phaser.Math.Clamp(playerX, PEDESTAL_MIN_X, PEDESTAL_MAX_X);
          const carryY = Phaser.Math.Clamp(playerY - 34, PEDESTAL_MIN_Y - 12, PEDESTAL_MAX_Y);
          pv.sprite.setPosition(carryX, carryY);
          pv.label
            .setPosition(carryX, carryY - 34)
            .setText(`${pv.state.relicIcon} ${pv.state.relicName}\n[E] Soltar / Encajar`)
            .setColor('#fde047');
        } else {
          // Seguridad adicional: mantener todo pilar suelto dentro del área caminable
          const safeX = Phaser.Math.Clamp(pv.sprite.x, PEDESTAL_MIN_X, PEDESTAL_MAX_X);
          const safeY = Phaser.Math.Clamp(pv.sprite.y, PEDESTAL_MIN_Y, PEDESTAL_MAX_Y);
          if (safeX !== pv.sprite.x || safeY !== pv.sprite.y) {
            pv.sprite.setPosition(safeX, safeY);
            (pv.sprite.body as Phaser.Physics.Arcade.Body).reset(safeX, safeY);
          }

          const isNearGrab = nearestGrabbableId === pv.id;
          pv.label
            .setPosition(pv.sprite.x, pv.sprite.y - 36)
            .setText(
              isNearGrab
                ? `${pv.state.relicIcon} ${pv.state.relicName}\n✋ [E] Agarrar`
                : `${pv.state.relicIcon}\n${pv.state.relicName}`
            )
            .setColor(isNearGrab ? '#fde047' : '#fef9c3');
        }
      }
    }
  }
}
