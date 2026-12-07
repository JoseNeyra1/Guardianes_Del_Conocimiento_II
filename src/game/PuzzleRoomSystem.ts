import Phaser from 'phaser';
import { ROMAN_SLOTS, type RomanSlot } from '../data/codexData';
import type { DungeonRoom } from '../rules/dungeonGenerator';
import type { MovablePedestalState, PuzzleRoomState } from '../rules/puzzleRules';
import type { SimPlayer } from '../sim/player/playerSim';
import { PROBLEM_PILLAR, type PuzzleSim } from '../sim/room/puzzle';
import { ROOM_CENTER_X, ROOM_CENTER_Y, getRomanSlotWorldPos } from './roomGeometry';
import { hideNoteBanner, openPuzzleNoteModal } from '../ui/codexModal';

const PROBLEM_PILLAR_X = PROBLEM_PILLAR.x;
const PROBLEM_PILLAR_Y = PROBLEM_PILLAR.y;

interface PedestalVisual {
  id: string;
  state: MovablePedestalState;
  sprite: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
}

/**
 * Vista de las salas de acertijo. Desde la v0.11.4 la lógica (pilares que frenan, botones,
 * antorchas, pedestales que se cargan) vive en `sim/room/puzzle.ts` (`PuzzleSim`); esto solo
 * dibuja, abre el enunciado y repinta cuando cambia el estado.
 */
export class PuzzleRoomSystem {
  private scene: Phaser.Scene;
  /** v0.12.0: el acertijo vive en la partida (`match.puzzle`). */
  get sim(): PuzzleSim {
    return this.puzzle();
  }
  /** v0.6: aviso extra del Pilar (p. ej. "Te falta la hoja X"). Lo asigna PlayScene. */
  public pillarExtraHint: ((room: DungeonRoom) => string | null) | null = null;
  private objects: Phaser.GameObjects.GameObject[] = [];
  private slotGraphics: Partial<Record<RomanSlot, Phaser.GameObjects.Graphics>> = {};
  private slotStatusTexts: Partial<Record<RomanSlot, Phaser.GameObjects.Text>> = {};
  private problemPillarLabel: Phaser.GameObjects.Text | null = null;
  private chestSprite: Phaser.GameObjects.Image | null = null;
  private chestLabel: Phaser.GameObjects.Text | null = null;
  private pedestals: PedestalVisual[] = [];
  private drawnVersion = -1;

  constructor(
    scene: Phaser.Scene,
    private readonly puzzle: () => PuzzleSim,
    private readonly player: () => SimPlayer
  ) {
    this.scene = scene;
  }

  clear(): void {
    for (const obj of this.objects) {
      obj.destroy();
    }
    this.objects = [];
    this.slotGraphics = {};
    this.slotStatusTexts = {};
    this.problemPillarLabel = null;
    this.chestSprite = null;
    this.chestLabel = null;
    this.pedestals = [];
    this.drawnVersion = -1;
    hideNoteBanner();
  }

  /** Sólidos que solo frenan al jugador (pilar del problema y pedestales). */
  solids(room: DungeonRoom | null): { x: number; y: number; w: number; h: number }[] {
    return room?.kind === 'PUZZLE' && room.puzzle ? this.sim.solids(room) : [];
  }

  buildPuzzleRoom(room: DungeonRoom, onToast: (msg: string) => void): void {
    this.clear();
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

    const pillarSprite = this.scene.add
      .image(PROBLEM_PILLAR_X, PROBLEM_PILLAR_Y, 'puzzle_problem_pillar')
      .setDepth(6);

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

    // 4. Si es PARES, los 4 pilares de reliquia (la posición la lleva la simulación)
    if (puzzle.kind === 'PARES') {
      for (const ped of this.sim.pedestals) {
        const pState = puzzle.pedestals.find((q) => q.id === ped.id);
        if (!pState) continue;
        const pedSprite = this.scene.add.image(ped.x, ped.y, 'pedestal_movable').setDepth(8);
        const pedLabel = this.scene.add
          .text(ped.x, ped.y - 36, `${pState.relicIcon}\n${pState.relicName}`, {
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
        this.pedestals.push({ id: ped.id, state: pState, sprite: pedSprite, label: pedLabel });
        this.objects.push(pedSprite, pedLabel);
      }
    }

    this.refreshVisuals(room, puzzle);
    this.drawnVersion = this.sim.version;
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

  /** v0.12.0: [E] ya lo resolvió la partida; si tocaba el pilar, aquí se abre el enunciado. */
  showNote(room: DungeonRoom): void {
    const puzzle = room.puzzle;
    if (!puzzle) return;
    const extra = this.pillarExtraHint?.(room) ?? null;
    openPuzzleNoteModal(puzzle.noteTitle, puzzle.noteText, extra ? `${extra}  ·  ${puzzle.codexHint}` : puzzle.codexHint);
  }

  /** Repinta tras un [E] (bases, pedestales y cofre). */
  afterInteract(room: DungeonRoom): void {
    this.render(room);
  }

  handleSwordHit(room: DungeonRoom, hitX: number, hitY: number, radius: number): boolean {
    const hit = this.sim.swordHit(room, hitX, hitY, radius);
    this.render(room);
    return hit;
  }

  /** Cada cuadro: carteles, pedestales en su sitio y repintar si cambió el estado. */
  update(room: DungeonRoom): void {
    const puzzle = room.puzzle;
    if (!puzzle) return;
    const me = this.player();
    const p = me.body;
    if (this.problemPillarLabel) {
      const nearPillar = this.sim.isNearPillar(me.id, p.x, p.y);
      this.problemPillarLabel
        .setText(nearPillar ? '📜 [E] Leer Problema' : '🗿 Leer Problema [E]')
        .setColor(nearPillar ? '#fde047' : '#fef3c7');
    }
    this.render(room);

    if (puzzle.kind !== 'PARES') return;
    const nearestGrabbableId = this.sim.nearestGrabbable(room, me.id, p.x, p.y);
    for (const pv of this.pedestals) {
      const ped = this.sim.pedestals.find((q) => q.id === pv.id);
      if (!ped) continue;
      pv.sprite.setPosition(ped.x, ped.y);
      // v0.13.4: el que cargas tú (dorado, con su ayuda) o el que carga un compañero (azulado)
      if (ped.carriedBy && ped.carriedBy !== me.id) {
        pv.sprite.setDepth(12).setTint(0xbae6fd);
        pv.label.setPosition(ped.x, ped.y - 34).setText(`${pv.state.relicIcon} ${pv.state.relicName}`).setColor('#bae6fd');
      } else if (ped.carriedBy === me.id) {
        pv.sprite.setDepth(12).setTint(0xfef08a);
        pv.label
          .setPosition(ped.x, ped.y - 34)
          .setText(`${pv.state.relicIcon} ${pv.state.relicName}\n[E] Soltar / Encajar`)
          .setColor('#fde047');
      } else {
        pv.sprite.setDepth(8).clearTint();
        const isNearGrab = nearestGrabbableId === pv.id;
        pv.label
          .setPosition(ped.x, ped.y - 36)
          .setText(isNearGrab ? `${pv.state.relicIcon} ${pv.state.relicName}\n✋ [E] Agarrar` : `${pv.state.relicIcon}\n${pv.state.relicName}`)
          .setColor(isNearGrab ? '#fde047' : '#fef9c3');
      }
    }
  }

  private render(room: DungeonRoom): void {
    if (!room.puzzle || this.drawnVersion === this.sim.version) return;
    this.drawnVersion = this.sim.version;
    this.refreshVisuals(room, room.puzzle);
  }
}
