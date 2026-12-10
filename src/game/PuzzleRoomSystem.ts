import Phaser from 'phaser';
import type { DungeonRoom } from '../rules/dungeonGenerator';
import { NODE_LABELS, PUZZLE_FORMATS, wallSentence, type MovablePedestalState, type PuzzleRoomState } from '../rules/puzzleRules';
import type { SimPlayer } from '../sim/player/playerSim';
import { CARRY_KINDS, PROBLEM_PILLAR, PUZZLE_CHEST, type PuzzleSim } from '../sim/room/puzzle';
import { nazcaCellCenter, roomNazcaLayout, roomNodePositions } from '../sim/room/puzzleLayout';
import { ROOM_CENTER_X, ROOM_CENTER_Y } from './roomGeometry';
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
 * v0.22.0: de 3 a 6 nodos en círculo (`sim/room/puzzleLayout.ts`); el cofre hace de altar.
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
  private nodeGraphics: Phaser.GameObjects.Graphics[] = [];
  private nodeStatusTexts: Phaser.GameObjects.Text[] = [];
  private nodeGlyphTexts: Phaser.GameObjects.Text[] = [];
  /** v0.22.1: tablero de Nazca (baldosas y estela). */
  private boardGraphics: Phaser.GameObjects.Graphics | null = null;
  private boardTexts: Phaser.GameObjects.Text[] = [];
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
    this.nodeGraphics = [];
    this.nodeStatusTexts = [];
    this.nodeGlyphTexts = [];
    this.boardGraphics = null;
    this.boardTexts = [];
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

    const pillarSprite = this.scene.add.image(PROBLEM_PILLAR_X, PROBLEM_PILLAR_Y, 'puzzle_problem_pillar').setDepth(6);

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

    this.objects.push(pillarGlow, pillarSprite, this.problemPillarLabel);

    // 2. Alfombra ceremonial Pixel Art + Tarima de piedra 3/4 + Cofre en medio (también es el altar)
    const rug = this.scene.add.image(ROOM_CENTER_X, ROOM_CENTER_Y + 14, 'rug_ceremonial').setDepth(1);
    const dais = this.scene.add.image(ROOM_CENTER_X, ROOM_CENTER_Y + 14, 'dais_stone').setDepth(2);
    const chestGlow = this.scene.add
      .image(PUZZLE_CHEST.x, PUZZLE_CHEST.y - 2, 'light_glow_soft')
      .setTint(puzzle.solved ? 0xfacc15 : 0x38bdf8)
      .setAlpha(puzzle.solved ? 0.42 : 0.22)
      .setScale(1.45)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(3);
    this.objects.push(rug, dais, chestGlow);

    this.chestSprite = this.scene.add.image(ROOM_CENTER_X, ROOM_CENTER_Y + 6, this.chestTexture(room, puzzle)).setDepth(6);
    this.chestLabel = this.scene.add
      .text(ROOM_CENTER_X, ROOM_CENTER_Y + 46, this.getChestCaption(room, puzzle), {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '11.5px',
        fontStyle: 'bold',
        align: 'center',
        color: puzzle.solved ? '#fde047' : '#cbd5e1',
        backgroundColor: '#0f172acc',
        padding: { x: 6, y: 2 }
      })
      .setOrigin(0.5)
      .setDepth(7);
    this.objects.push(this.chestSprite, this.chestLabel);

    // 3. Los N nodos en círculo (I, II, III…)
    const positions = roomNodePositions(room);
    puzzle.nodes.forEach((node, idx) => {
      const pos = positions[idx];
      const sg = this.scene.add.graphics().setDepth(3);
      this.nodeGraphics[idx] = sg;
      this.objects.push(sg);

      const romanTxt = this.scene.add
        .text(pos.x - 30, pos.y - 34, NODE_LABELS[idx], {
          fontFamily: 'Georgia, serif',
          fontSize: '15px',
          fontStyle: 'bold',
          color: '#f8fafc',
          backgroundColor: '#0f172acc',
          padding: { x: 4, y: 1 }
        })
        .setOrigin(0.5)
        .setDepth(5);

      const glyphTxt = this.scene.add
        .text(pos.x, pos.y - 2, node.symbol, {
          fontFamily: 'Segoe UI Symbol, sans-serif',
          fontSize: '30px',
          fontStyle: 'bold',
          color: node.color
        })
        .setOrigin(0.5)
        .setDepth(5);

      const statusTxt = this.scene.add
        .text(pos.x, pos.y + 36, '', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '11px',
          fontStyle: 'bold',
          color: '#e2e8f0',
          backgroundColor: '#0f172acc',
          padding: { x: 5, y: 1 }
        })
        .setOrigin(0.5)
        .setDepth(5);

      this.nodeStatusTexts[idx] = statusTxt;
      this.nodeGlyphTexts[idx] = glyphTxt;
      this.objects.push(romanTxt, glyphTxt, statusTxt);
    });

    // 3b. v0.22.1 NAZCA: el tablero con sus glifos (la estela se pinta en refreshVisuals)
    const layout = roomNazcaLayout(room);
    if (puzzle.board && layout) {
      this.boardGraphics = this.scene.add.graphics().setDepth(2);
      this.objects.push(this.boardGraphics);
      puzzle.board.cells.forEach((cell, i) => {
        const c = nazcaCellCenter(layout, i);
        const special = i === puzzle.board!.start || i === puzzle.board!.end;
        const t = this.scene.add
          .text(c.x, c.y, cell.symbol, {
            fontFamily: special ? 'Georgia, serif' : 'Segoe UI Symbol, sans-serif',
            fontSize: special ? '22px' : '24px',
            fontStyle: 'bold',
            color: cell.color
          })
          .setOrigin(0.5)
          .setDepth(4);
        this.boardTexts.push(t);
        this.objects.push(t);
      });
    }

    // 4. Las piezas que se cargan (pedestales, reliquias de las balanzas, tablillas del muro)
    if (CARRY_KINDS.has(puzzle.kind)) {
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
    onToast(`Sala de Acertijo: ${PUZZLE_FORMATS[puzzle.kind].title} — Acércate al Pilar [E] para leer el problema`);
  }

  private chestTexture(room: DungeonRoom, puzzle: PuzzleRoomState): string {
    return room.chestOpened ? 'chest_open' : puzzle.solved ? 'chest_unlocked' : 'chest_locked';
  }

  private getChestCaption(room: DungeonRoom, puzzle: PuzzleRoomState): string {
    if (room.chestOpened) return 'Cofre Abierto';
    if (puzzle.solved && puzzle.failed) return `🔓 Abrir Cofre ${puzzle.chestTier} (empobrecido) [E]`;
    if (puzzle.solved) return `🔓 Abrir Cofre ${puzzle.chestTier} [E]`;
    if (puzzle.kind !== 'ANTORCHAS' && puzzle.kind !== 'PEDESTALES' && puzzle.kind !== 'BALANZAS') return `🔒 Cofre (${puzzle.chestTier})`;
    return `🔒 Cofre (${puzzle.chestTier})\n⚙️ Validar [E]`;
  }

  private refreshVisuals(room: DungeonRoom, puzzle: PuzzleRoomState): void {
    const positions = roomNodePositions(room);
    puzzle.nodes.forEach((_, idx) => {
      const sg = this.nodeGraphics[idx];
      const st = this.nodeStatusTexts[idx];
      const pos = positions[idx];
      if (!sg || !st || !pos) return;
      sg.clear();

      if (puzzle.kind === 'INTERRUPTORES') {
        const orderIdx = puzzle.pressedSequence.indexOf(idx);
        const active = orderIdx !== -1 || puzzle.solved;
        sg.fillStyle(0x110c15, 1);
        sg.fillRect(pos.x - 44, pos.y - 44, 88, 88);
        sg.fillStyle(active ? 0x14532d : 0x1e293b, 0.96);
        sg.fillRect(pos.x - 40, pos.y - 40, 80, 80);
        sg.lineStyle(3, active ? 0x4ade80 : 0x38bdf8, 1);
        sg.strokeRect(pos.x - 40, pos.y - 40, 80, 80);
        st.setText(active ? `✔ Orden #${orderIdx + 1}` : 'Pisar / [E]').setColor(active ? '#86efac' : '#cbd5e1');
      } else if (puzzle.kind === 'ALTAR') {
        // v0.22.1: estatua de piedra en pie, o escombros
        const broken = puzzle.broken[idx];
        sg.fillStyle(0x000000, 0.28);
        sg.fillEllipse(pos.x, pos.y + 26, 64, 16);
        if (broken) {
          sg.fillStyle(0x57534e, 1);
          sg.fillRect(pos.x - 26, pos.y + 12, 18, 10);
          sg.fillRect(pos.x - 4, pos.y + 16, 22, 8);
          sg.fillRect(pos.x + 14, pos.y + 8, 12, 12);
          sg.fillStyle(0x78716c, 1);
          sg.fillRect(pos.x - 14, pos.y + 4, 14, 10);
        } else {
          sg.fillStyle(0x44403c, 1);
          sg.fillRect(pos.x - 22, pos.y + 10, 44, 16);
          sg.fillStyle(0x78716c, 1);
          sg.fillRect(pos.x - 18, pos.y - 30, 36, 42);
          sg.fillStyle(0xa8a29e, 1);
          sg.fillRect(pos.x - 18, pos.y - 30, 36, 5);
          sg.lineStyle(2, 0x292524, 1);
          sg.strokeRect(pos.x - 18, pos.y - 30, 36, 42);
        }
        this.nodeGlyphTexts[idx]?.setAlpha(broken ? 0.35 : 1).setPosition(pos.x, broken ? pos.y + 10 : pos.y - 10);
        st.setText(broken ? '💥 Rota' : '🗿 En pie').setColor(broken ? '#a8a29e' : '#e7e5e4');
      } else if (puzzle.kind === 'ANTORCHAS') {
        const lit = puzzle.lit[idx];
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
        st.setText(lit ? '🔥 ON [E]' : '⚫ OFF [E]').setColor(lit ? '#fdba74' : '#94a3b8');
      } else if (puzzle.kind === 'BALANZAS') {
        // v0.22.2: altar de categoría (plato de la balanza) que recibe varias reliquias
        const count = puzzle.pedestals.filter((q) => q.placedOnNode === idx).length;
        sg.fillStyle(0x110c15, 1);
        sg.fillCircle(pos.x, pos.y + 4, 66);
        sg.fillStyle(count ? 0x3f2f12 : 0x29241f, 0.96);
        sg.fillCircle(pos.x, pos.y + 4, 60);
        sg.lineStyle(3, puzzle.nodes[idx].colorHex, 1);
        sg.strokeCircle(pos.x, pos.y + 4, 60);
        this.nodeGlyphTexts[idx]?.setPosition(pos.x, pos.y - 56).setFontSize(26);
        st.setText(`${puzzle.nodes[idx].name} · ${count}`).setColor('#fde68a').setPosition(pos.x, pos.y + 76);
      } else {
        // PEDESTALES: base receptora tallada en piedra
        const hasPedestal = puzzle.pedestals.some((p) => p.placedOnNode === idx);
        sg.fillStyle(0x110c15, 1);
        sg.fillRect(pos.x - 48, pos.y - 48, 96, 96);
        sg.fillStyle(hasPedestal ? 0x1e3a8a : 0x241f2b, 0.95);
        sg.fillRect(pos.x - 44, pos.y - 44, 88, 88);
        sg.lineStyle(3, hasPedestal ? 0x38bdf8 : 0x94a3b8, 1);
        sg.strokeRect(pos.x - 44, pos.y - 44, 88, 88);
        st.setText(hasPedestal ? 'Pilar encajado' : `Base ${NODE_LABELS[idx]}`).setColor(hasPedestal ? '#7dd3fc' : '#cbd5e1');
      }
    });

    const layout = roomNazcaLayout(room);
    if (this.boardGraphics && puzzle.board && layout) {
      const g = this.boardGraphics;
      const b = puzzle.board;
      const trail = new Set(puzzle.trail);
      g.clear();
      g.fillStyle(0x1c1917, 0.9);
      g.fillRect(layout.x0 - 6, layout.y0 - 6, layout.size * layout.tile + 12, layout.size * layout.tile + 12);
      b.cells.forEach((_, i) => {
        const c = nazcaCellCenter(layout, i);
        const special = i === b.start || i === b.end;
        const lit = trail.has(i);
        g.fillStyle(lit ? 0x854d0e : special ? 0x3f3a2e : 0x57534e, 1);
        g.fillRect(c.x - layout.tile / 2 + 2, c.y - layout.tile / 2 + 2, layout.tile - 4, layout.tile - 4);
        g.lineStyle(2, lit ? 0xfacc15 : special ? 0xfde68a : 0x292524, 1);
        g.strokeRect(c.x - layout.tile / 2 + 2, c.y - layout.tile / 2 + 2, layout.tile - 4, layout.tile - 4);
      });
      const line = puzzle.trail;
      if (line.length > 1) {
        g.lineStyle(6, 0xfde047, 0.85);
        g.beginPath();
        line.forEach((cell, k) => {
          const c = nazcaCellCenter(layout, cell);
          if (k === 0) g.moveTo(c.x, c.y);
          else g.lineTo(c.x, c.y);
        });
        g.strokePath();
      }
    }

    if (this.chestSprite && this.chestLabel) {
      this.chestSprite.setTexture(this.chestTexture(room, puzzle));
      this.chestLabel.setText(this.getChestCaption(room, puzzle)).setColor(puzzle.solved ? '#fde047' : '#cbd5e1');
    }
  }

  /** v0.12.0: [E] ya lo resolvió la partida; si tocaba el pilar, aquí se abre el enunciado. */
  showNote(room: DungeonRoom): void {
    const puzzle = room.puzzle;
    if (!puzzle) return;
    const extra = this.pillarExtraHint?.(room) ?? null;
    openPuzzleNoteModal(puzzle.noteTitle, puzzle.noteText, extra ? `${extra}  ·  ${puzzle.codexHint}` : puzzle.codexHint);
  }

  /** Repinta tras un [E] (nodos, pedestales y cofre). */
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
      if (puzzle.kind === 'MURO' && puzzle.wall) {
        // v0.22.2: de lejos, garabatos; de cerca, la frase con sus huecos
        const near = Math.hypot(p.x - PROBLEM_PILLAR_X, p.y - PROBLEM_PILLAR_Y) < 170;
        const carrying = this.sim.carriedBy(me.id) !== null;
        const head = carrying && near ? '🪨 [E] Encajar tablilla' : nearPillar ? '📜 [E] Leer el Muro' : '🗿 Muro del Cronista';
        this.problemPillarLabel
          .setOrigin(0.5, 1)
          .setWordWrapWidth(460)
          .setText(near ? `${head}\n${wallSentence(puzzle)}` : `${head}\n᚛ ⟡ ◦ ⌇ ◦ ⟡ ◦ ⌇ ᚜`)
          .setColor(near ? '#fde047' : '#fef3c7');
      } else {
        this.problemPillarLabel
          .setText(nearPillar ? '📜 [E] Leer Problema' : '🗿 Leer Problema [E]')
          .setColor(nearPillar ? '#fde047' : '#fef3c7');
      }
    }
    this.render(room);

    if (!CARRY_KINDS.has(puzzle.kind)) return;
    const nearestGrabbableId = this.sim.nearestGrabbable(room, me.id, p.x, p.y);
    for (const pv of this.pedestals) {
      const ped = this.sim.pedestals.find((q) => q.id === pv.id);
      if (!ped) {
        // Tablilla ya encajada en el muro
        pv.sprite.setVisible(false);
        pv.label.setVisible(false);
        continue;
      }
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
