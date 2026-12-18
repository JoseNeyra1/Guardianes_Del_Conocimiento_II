import Phaser from 'phaser';
import type { BossState } from '../rules/bossRules';
import { roomDoorSlots, type DungeonMap, type DungeonRoom } from '../rules/dungeonGenerator';
import { toggleCodex } from '../ui/codexModal';
import { toggleGeneratorModal } from '../ui/generatorModal';
import { DEBUG_MODE } from '../game/debugMode';
import type { HudCharges } from '../game/classes/types';
import { ROOM_KIND_STYLE } from '../data/roomKindStyle';
import { hasCell, roomCells, roomGridCells } from '../rules/roomShape';

export interface HudSkillSlot {
  key: string;
  icon: string;
  name: string;
  unlocked: boolean;
  tier: 1 | 2 | 3;
  cooldownRatio: number;
  manaCost: number;
  affordable: boolean;
  /** v0.9.0: texto pequeño en la esquina (p. ej. monedas listas del Coin shot). */
  badge: string | null;
}

export interface HudSnapshot {
  hp: number;
  maxHp: number;
  swordDamage: number;
  defense: number;
  level: number;
  xpCurrent: number;
  xpNeeded: number;
  xpRatio: number;
  mana: number;
  maxMana: number;
  gold: number;
  potions: number;
  bombs: number;
  codexPct: number;
  skills: HudSkillSlot[];
  /** v0.9.0: barra de carga bajo una ranura (Tajo, Full shot, Dead Eye). */
  charge: { slot: number; ratio: number } | null;
  /** v0.9.0: munición del revólver (null si la clase no usa balas). */
  ammo: { current: number; max: number; reloadRatio: number } | null;
  /** v0.23.0: visor de cargas del curandero (null en las otras clases). */
  charges: HudCharges | null;
  hasShield: boolean;
  /** v0.9.0: la clase usa escudo (si no, no se avisa "sin escudo"). */
  usesShield: boolean;
  /** v0.9.0: línea de ayuda de la clase. */
  controls: string;
  hintRoomId: string | null;
  inHub: boolean;
  roomTitle: string;
  roomSubtitle: string;
  currentRoomId: string;
  dungeon: DungeonMap;
  boss: BossState | null;
  bossName: string;
  revealAllMap: boolean;
  fullMapOpen: boolean;
  toastMessage: string;
}

export class HudScene extends Phaser.Scene {
  private gfx!: Phaser.GameObjects.Graphics;
  private minimapGfx!: Phaser.GameObjects.Graphics;
  private fullMapGfx!: Phaser.GameObjects.Graphics;
  private hpText!: Phaser.GameObjects.Text;
  private statsText!: Phaser.GameObjects.Text;
  private floorSeedText!: Phaser.GameObjects.Text;
  private roomTitleText!: Phaser.GameObjects.Text;
  private roomSubText!: Phaser.GameObjects.Text;
  private toastText!: Phaser.GameObjects.Text;
  private controlsText!: Phaser.GameObjects.Text;
  private bossNameText!: Phaser.GameObjects.Text;
  private bossStateText!: Phaser.GameObjects.Text;
  private bossPromptText!: Phaser.GameObjects.Text;
  private minimapLabels: Phaser.GameObjects.Text[] = [];
  private levelText!: Phaser.GameObjects.Text;
  private manaText!: Phaser.GameObjects.Text;
  private invText!: Phaser.GameObjects.Text;
  private slotLabels: Phaser.GameObjects.Text[] = [];
  private slotKeyLabels: Phaser.GameObjects.Text[] = [];
  private slotTierLabels: Phaser.GameObjects.Text[] = [];
  private slotBadgeLabels: Phaser.GameObjects.Text[] = [];
  private ammoText!: Phaser.GameObjects.Text;
  private lastControls = '';
  private hintRoomId: string | null = null;
  private fullMapLabels: Phaser.GameObjects.Text[] = [];
  private lastMapKey = '';
  private lastMapDungeon: DungeonMap | null = null;

  constructor() {
    super('hud');
  }

  create(): void {
    // La escena se reutiliza al reiniciar: olvidar la firma para forzar el primer dibujo.
    this.lastMapKey = '';
    this.lastMapDungeon = null;
    this.minimapLabels = [];
    this.fullMapLabels = [];
    this.slotLabels = [];
    this.slotKeyLabels = [];
    this.slotTierLabels = [];
    this.slotBadgeLabels = [];
    this.lastControls = '';
    this.gfx = this.add.graphics();
    this.minimapGfx = this.add.graphics();
    this.fullMapGfx = this.add.graphics().setDepth(30);

    this.hpText = this.add.text(28, 22, 'VIDA: 100 / 100', {
      fontFamily: 'Glifos, Segoe UI, sans-serif',
      fontSize: '15px',
      fontStyle: 'bold',
      color: '#fef2f2'
    });

    this.statsText = this.add.text(22, 80, '', {
      fontFamily: 'Glifos, Segoe UI, sans-serif',
      fontSize: '13px',
      color: '#fde68a'
    });

    // Botones interactivos superiores izquierdos (compactos para no tocar barra del Jefe)
    this.manaText = this.add.text(238, 47, '', {
      fontFamily: 'Glifos, Consolas, monospace',
      fontSize: '11px',
      fontStyle: 'bold',
      color: '#93c5fd'
    });
    this.levelText = this.add.text(238, 62, '', {
      fontFamily: 'Glifos, Consolas, monospace',
      fontSize: '11px',
      fontStyle: 'bold',
      color: '#a5f3fc'
    });
    for (let i = 0; i < 4; i++) {
      const x = 30 + i * 62;
      this.slotLabels.push(
        this.add
          .text(x + 27, 652, '', { fontFamily: 'Glifos, Segoe UI Emoji, Segoe UI, sans-serif', fontSize: '22px' })
          .setOrigin(0.5)
          .setDepth(2)
      );
      this.slotKeyLabels.push(
        this.add
          .text(x + 4, 626, '', { fontFamily: 'Glifos, Consolas, monospace', fontSize: '11px', fontStyle: 'bold', color: '#fef08a' })
          .setDepth(3)
      );
      this.slotTierLabels.push(
        this.add
          .text(x + 51, 676, '', { fontFamily: 'Glifos, Consolas, monospace', fontSize: '10px', fontStyle: 'bold', color: '#c4b5fd' })
          .setOrigin(1, 1)
          .setDepth(3)
      );
      this.slotBadgeLabels.push(
        this.add
          .text(x + 52, 626, '', { fontFamily: 'Glifos, Consolas, monospace', fontSize: '10px', fontStyle: 'bold', color: '#fde047' })
          .setOrigin(1, 0)
          .setDepth(3)
      );
    }
    this.ammoText = this.add
      .text(30 + 6 * 11 + 6, 603, '', { fontFamily: 'Glifos, Consolas, monospace', fontSize: '11px', fontStyle: 'bold', color: '#fde68a' })
      .setOrigin(0, 0.5)
      .setDepth(3);
    this.invText = this.add.text(284, 630, '', {
      fontFamily: 'Glifos, Consolas, monospace',
      fontSize: '13px',
      fontStyle: 'bold',
      color: '#fef3c7',
      backgroundColor: '#110c15cc',
      padding: { x: 8, y: 4 },
      lineSpacing: 4
    });

    this.createHudButton(74, 112, 112, '📖 Códice [TAB]', 0xeab308, () => toggleCodex());
    if (DEBUG_MODE) this.createHudButton(196, 112, 120, '🎲 Semilla [G]', 0xf97316, () => toggleGeneratorModal());
    this.createHudButton(DEBUG_MODE ? 312 : 190, 112, 98, '🗺️ Mapa [M]', 0x38bdf8, () => {
      this.scene.get('play').events.emit('hud-toggle-fullmap');
    });

    this.floorSeedText = this.add
      .text(1068, 16, '', {
        fontFamily: 'Glifos, Segoe UI, sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#fde68a'
      })
      .setOrigin(0.5, 0);

    this.roomTitleText = this.add
      .text(600, 14, '', {
        fontFamily: 'Glifos, Segoe UI, sans-serif',
        fontSize: '16px',
        fontStyle: 'bold',
        color: '#fef3c7'
      })
      .setOrigin(0.5, 0);

    this.roomSubText = this.add
      .text(600, 35, '', {
        fontFamily: 'Glifos, Segoe UI, sans-serif',
        fontSize: '12px',
        color: '#cbd5e1'
      })
      .setOrigin(0.5, 0);

    // Textos del Jefe
    this.bossNameText = this.add
      .text(600, 56, '', {
        fontFamily: 'Glifos, Segoe UI, sans-serif',
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#fda4af'
      })
      .setOrigin(0.5, 0);

    this.bossStateText = this.add
      .text(600, 94, '', {
        fontFamily: 'Glifos, Segoe UI, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#fde047'
      })
      .setOrigin(0.5, 0);

    this.bossPromptText = this.add
      .text(600, 114, '', {
        fontFamily: 'Glifos, Segoe UI, sans-serif',
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#ffffff',
        backgroundColor: '#1e1b2ecc',
        padding: { x: 10, y: 4 }
      })
      .setOrigin(0.5, 0);

    this.toastText = this.add
      .text(600, 612, '', {
        fontFamily: 'Glifos, Segoe UI, sans-serif',
        fontSize: '14.5px',
        fontStyle: 'bold',
        color: '#fef08a',
        backgroundColor: '#140f1acc',
        padding: { x: 12, y: 5 }
      })
      .setOrigin(0.5, 1)
      .setDepth(25);

    this.controlsText = this.add
      .text(
        16,
        744,
        'WASD Mover · Clic/J Espada · Clic der. Escudo · Espacio Dash · E Interactuar · Q/R/F/X Habilidades · 1 Poción · 2 Bomba · I Inventario · TAB Códice · M Mapa' +
          (DEBUG_MODE ? ' · [DEBUG] N Nueva run · G Semilla · V Niebla · T Acertijo · F7 +XP · F8 Sello' : ''),
        {
          fontFamily: 'Glifos, Segoe UI, sans-serif',
          fontSize: '11px',
          color: '#cbd5e1',
          backgroundColor: '#0f0b14cc',
          padding: { x: 8, y: 4 }
        }
      )
      .setOrigin(0, 1);

    const onSync = (snap: HudSnapshot) => this.renderHud(snap);
    this.events.on('sync-hud', onSync);
    this.events.once('shutdown', () => {
      this.events.off('sync-hud', onSync);
    });
  }

  private createHudButton(
    x: number,
    y: number,
    width: number,
    label: string,
    strokeHex: number,
    onClick: () => void
  ): void {
    const bg = this.add
      .rectangle(x, y, width, 26, 0x2b1e30, 0.94)
      .setStrokeStyle(1.5, strokeHex)
      .setInteractive({ useHandCursor: true });
    this.add
      .text(x, y, label, {
        fontFamily: 'Glifos, Segoe UI, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#fef08a'
      })
      .setOrigin(0.5);
    bg.on('pointerdown', onClick);
  }

  private renderHud(snap: HudSnapshot): void {
    this.gfx.clear();

    // Barra de vida estilo Pixel Art con bisel doble y muescas
    this.gfx.fillStyle(0x110c15, 1);
    this.gfx.fillRect(18, 16, 214, 30);
    this.gfx.fillStyle(0x271d2b, 1);
    this.gfx.fillRect(20, 18, 210, 26);
    const hpRatio = Phaser.Math.Clamp(snap.hp / Math.max(1, snap.maxHp), 0, 1);
    const fillW = Math.floor(204 * hpRatio);
    if (fillW > 0) {
      this.gfx.fillStyle(0xb91c1c, 1);
      this.gfx.fillRect(23, 21, fillW, 20);
      this.gfx.fillStyle(0xef4444, 1);
      this.gfx.fillRect(23, 21, fillW, 7);
    }
    this.gfx.lineStyle(2, 0xd4a359, 1);
    this.gfx.strokeRect(20, 18, 210, 26);

    this.hpText.setText(`❤️ ${Math.ceil(snap.hp)} / ${snap.maxHp}`);
    this.statsText.setText(
      `${snap.ammo ? '🔫' : '⚔️'} ${snap.swordDamage}  🛡️ Def ${snap.defense}  📖 ${snap.codexPct}%  🏛️ Piso ${snap.dungeon.floorNumber}${snap.hasShield || !snap.usesShield ? '' : '  (sin escudo)'}`
    );
    this.hintRoomId = snap.hintRoomId;

    // Barra de maná
    this.gfx.fillStyle(0x110c15, 1);
    this.gfx.fillRect(18, 48, 214, 14);
    const manaRatio = Phaser.Math.Clamp(snap.mana / Math.max(1, snap.maxMana), 0, 1);
    const manaW = Math.floor(210 * manaRatio);
    if (manaW > 0) {
      this.gfx.fillStyle(manaRatio >= 1 ? 0x60a5fa : 0x2563eb, 1);
      this.gfx.fillRect(20, 50, manaW, 10);
    }
    this.gfx.lineStyle(1.5, 0x93c5fd, 1);
    this.gfx.strokeRect(20, 50, 210, 10);
    this.manaText.setText(`💧 ${Math.floor(snap.mana)}/${snap.maxMana}${manaRatio >= 1 ? ' LLENO' : ''}`);

    // Barra de XP y nivel
    this.gfx.fillStyle(0x110c15, 1);
    this.gfx.fillRect(18, 64, 214, 10);
    const xpW = Math.floor(210 * Phaser.Math.Clamp(snap.xpRatio, 0, 1));
    if (xpW > 0) {
      this.gfx.fillStyle(0x22d3ee, 1);
      this.gfx.fillRect(20, 66, xpW, 6);
    }
    this.levelText.setText(
      snap.level >= 10 ? `Nv ${snap.level} (MÁX)` : `Nv ${snap.level} · ${snap.xpCurrent}/${snap.xpNeeded} XP`
    );

    // Slots de habilidades Q R F X (cooldown, maná insuficiente y tier)
    for (let i = 0; i < 4; i++) {
      const s = snap.skills[i];
      const x = 30 + i * 62;
      const y = 624;
      this.gfx.fillStyle(0x110c15, 0.95);
      this.gfx.fillRect(x - 2, y - 2, 58, 58);
      this.gfx.fillStyle(s?.unlocked ? 0x2b1e30 : 0x16111a, 1);
      this.gfx.fillRect(x, y, 54, 54);
      if (s?.unlocked && s.cooldownRatio > 0) {
        this.gfx.fillStyle(0x000000, 0.6);
        this.gfx.fillRect(x, y, 54, Math.floor(54 * s.cooldownRatio));
      }
      if (s?.unlocked && !s.affordable) {
        this.gfx.fillStyle(0x1e3a8a, 0.45);
        this.gfx.fillRect(x, y, 54, 54);
      }
      const tierColor = s?.tier === 3 ? 0xc084fc : s?.tier === 2 ? 0x60a5fa : 0xd4a359;
      this.gfx.lineStyle(2, s?.unlocked ? tierColor : 0x3f3f46, 1);
      this.gfx.strokeRect(x, y, 54, 54);
      if (snap.charge && snap.charge.slot === i && snap.charge.ratio > 0) {
        const r = Phaser.Math.Clamp(snap.charge.ratio, 0, 1);
        this.gfx.fillStyle(r >= 1 ? 0xfde047 : 0x38bdf8, 0.95);
        this.gfx.fillRect(x, y + 57, Math.floor(54 * r), 4);
      }
      this.slotBadgeLabels[i].setText(s?.unlocked && s.badge ? s.badge : '');
      this.slotLabels[i].setText(s?.unlocked ? s.icon : '🔒').setAlpha(s?.unlocked ? 1 : 0.45);
      this.slotKeyLabels[i].setText(s ? s.key : '');
      this.slotTierLabels[i].setText(s?.unlocked ? ['', 'I', 'II', 'III'][s.tier] : '');
    }
    // v0.9.0: munición del revólver sobre las ranuras
    if (snap.ammo) {
      const a = snap.ammo;
      const reloading = a.reloadRatio < 1;
      for (let b = 0; b < a.max; b++) {
        const bx = 30 + b * 11;
        this.gfx.fillStyle(0x110c15, 0.95);
        this.gfx.fillRect(bx - 1, 596, 9, 15);
        this.gfx.fillStyle(b < a.current ? 0xfacc15 : 0x3f3f46, 1);
        this.gfx.fillRect(bx, 599, 7, 11);
        if (b < a.current) {
          this.gfx.fillStyle(0xb45309, 1);
          this.gfx.fillRect(bx, 597, 7, 3);
        }
      }
      if (reloading) {
        this.gfx.fillStyle(0xfde68a, 0.9);
        this.gfx.fillRect(30, 613, Math.floor((a.max * 11 - 4) * a.reloadRatio), 3);
      }
      this.ammoText.setText(reloading ? 'Recargando…' : `${a.current}/${a.max}`).setColor('#fde68a').setVisible(true);
    } else if (snap.charges) {
      this.drawCharges(snap.charges);
    } else {
      this.ammoText.setVisible(false);
    }
    if (snap.controls !== this.lastControls) {
      this.lastControls = snap.controls;
      this.controlsText.setText(
        `${snap.controls} · TAB Códice · M Mapa` +
          (DEBUG_MODE ? ' · [DEBUG] N Nueva run · G Semilla · V Niebla · T Acertijo · F7 +XP · F8 Sello' : '')
      );
    }
    this.invText.setText(
      `💰 ${snap.gold}   🧪 ${snap.potions} [1]   💣 ${snap.bombs} [2]\n${
        snap.inHub ? '🏕️ Campamento: Tienda · Forja · Portal [E]' : '🎒 Inventario [I]'
      }`
    );

    this.roomTitleText.setText(snap.roomTitle);
    this.roomSubText.setText(snap.roomSubtitle);
    this.toastText.setText(snap.toastMessage || '');
    this.toastText.setVisible(Boolean(snap.toastMessage));

    // Barra del Jefe estilo Pixel Art con 3 bloqueos visibles (75%, 50%, 25%)
    if (snap.boss && snap.boss.phase !== 'DEFEATED') {
      const b = snap.boss;
      const barX = 384;
      const barY = 74;
      const barW = 468;
      const barH = 16;

      this.gfx.fillStyle(0x110c15, 1);
      this.gfx.fillRect(barX - 2, barY - 2, barW + 4, barH + 4);
      this.gfx.fillStyle(0x1f1421, 1);
      this.gfx.fillRect(barX, barY, barW, barH);

      const ratio = Phaser.Math.Clamp(b.hp / b.maxHp, 0, 1);
      const fillColor =
        b.phase === 'SHIELDED_MINIGAME'
          ? 0x38bdf8
          : b.phase === 'VULNERABLE'
            ? 0xfacc15
            : 0xe11d48;

      this.gfx.fillStyle(fillColor, 1);
      this.gfx.fillRect(barX + 2, barY + 2, Math.floor((barW - 4) * ratio), barH - 4);
      this.gfx.lineStyle(2, 0xfda4af, 1);
      this.gfx.strokeRect(barX, barY, barW, barH);

      for (let i = 0; i < b.thresholds.length; i++) {
        const t = b.thresholds[i];
        const lx = barX + barW * t;
        const broken = b.triggeredThresholds[i];
        this.gfx.lineStyle(2, broken ? 0x64748b : 0xfef08a, 1);
        this.gfx.lineBetween(lx, barY - 3, lx, barY + barH + 3);
      }

      this.bossNameText
        .setVisible(true)
        .setText(`💀 ${snap.bossName.toUpperCase()} — ${b.hp} / ${b.maxHp} (${Math.round(ratio * 100)}%)`);

      if (b.phase === 'SHIELDED_MINIGAME') {
        this.bossStateText.setVisible(true).setText('🛡️ ESCUDO DE BLOQUEO ACTIVO (INMUNE) — ¡Supera el Minijuego!');
        this.bossPromptText.setVisible(true).setText(b.activeMinigame ? b.activeMinigame.prompt : '');
      } else if (b.phase === 'VULNERABLE') {
        const secs = (b.vulnerableRemainingMs / 1000).toFixed(1);
        this.bossStateText
          .setVisible(true)
          .setText(`⚡ ¡JEFE VULNERABLE! Daño x${b.vulnerableDamageMultiplier} (${secs}s)`);
        this.bossPromptText.setVisible(false);
      } else {
        this.bossStateText
          .setVisible(true)
          .setText(
            `Bloqueos de escudo en: ${b.thresholds
              .map((t, i) => `${b.triggeredThresholds[i] ? '✔' : ''}${Math.round(t * 100)}%`)
              .join(' · ')}`
          );
        this.bossPromptText.setVisible(false);
      }
    } else {
      this.bossNameText.setVisible(false);
      this.bossStateText.setVisible(false);
      this.bossPromptText.setVisible(false);
    }

    // v0.6.0: los mapas crean textos (★ ? ✦); solo se redibujan si algo del mapa cambió.
    const mapKey = this.mapSignature(snap);
    if (snap.dungeon !== this.lastMapDungeon || mapKey !== this.lastMapKey) {
      this.lastMapDungeon = snap.dungeon;
      this.lastMapKey = mapKey;
      this.drawCornerMinimap(snap.dungeon, snap.currentRoomId, snap.revealAllMap);
      this.drawFullMapOverlay(snap);
    }
  }

  /** Resume todo lo que dibujan los mapas; si no cambia, el dibujo anterior sigue valiendo. */
  /**
   * v0.23.0: visor de cargas del curandero sobre las ranuras: sus últimos disparos (☀ sol dorado,
   * ☾ luna violeta; el más nuevo a la derecha) y, al lado, la postura actual.
   */
  private drawCharges(c: HudCharges): void {
    const g = this.gfx;
    for (let i = 0; i < c.max; i++) {
      const cx = 36 + i * 18;
      const cy = 603;
      g.fillStyle(0x110c15, 0.95);
      g.fillCircle(cx, cy, 8);
      g.lineStyle(1, 0x52525b, 1);
      g.strokeCircle(cx, cy, 8);
      // Alineadas a la derecha: con menos de 3 disparos, los huecos quedan a la izquierda
      const s = c.slots[i - (c.max - c.slots.length)];
      if (s === 'gracia') {
        g.fillStyle(0xfde047, 1);
        g.fillCircle(cx, cy, 4);
        g.lineStyle(1, 0xfde047, 1);
        for (let r = 0; r < 8; r++) {
          const a = (r * Math.PI) / 4;
          g.lineBetween(cx + Math.cos(a) * 5, cy + Math.sin(a) * 5, cx + Math.cos(a) * 7, cy + Math.sin(a) * 7);
        }
      } else if (s === 'condena') {
        g.fillStyle(0xa78bfa, 1);
        g.fillCircle(cx, cy, 6);
        g.fillStyle(0x110c15, 1);
        g.fillCircle(cx + 3, cy - 2, 5);
      }
    }
    this.ammoText
      .setText(c.stance === 'gracia' ? '☀ Gracia' : '☾ Condena')
      .setColor(c.stance === 'gracia' ? '#fde047' : '#c4b5fd')
      .setVisible(true);
  }

  private mapSignature(snap: HudSnapshot): string {
    let key = `${snap.currentRoomId}|${snap.revealAllMap ? 1 : 0}|${snap.fullMapOpen ? 1 : 0}|${snap.hintRoomId ?? ''}|${snap.bossName}|`;
    for (const r of snap.dungeon.roomList) {
      const solved = r.puzzle?.solved ?? r.quiz?.solved;
      key +=
        (r.visited ? 'v' : '-') +
        (r.discovered ? 'd' : '-') +
        (r.cleared ? 'c' : '-') +
        (r.chestOpened ? 'o' : '-') +
        (r.sanctuaryUsed ? 's' : '-') +
        (r.secretHidden ? 'h' : '-') +
        (solved ? 'q' : '-');
    }
    return key;
  }

  private isRoomVisibleOnMap(room: DungeonRoom, revealAll: boolean): boolean {
    if (revealAll) return true;
    if (room.kind === 'SECRET' && room.secretHidden && !room.visited) return false;
    return room.visited || room.discovered;
  }

  /**
   * Minimapa estilo Binding of Isaac auto-centrado en la sala actual con niebla de guerra.
   */
  private drawCornerMinimap(dungeon: DungeonMap, currentRoomId: string, revealAll: boolean): void {
    this.minimapGfx.clear();
    for (const lbl of this.minimapLabels) lbl.destroy();
    this.minimapLabels = [];

    const boxX = 948;
    const boxY = 12;
    const boxW = 240;
    const boxH = 150;

    this.minimapGfx.fillStyle(0x110c15, 0.96);
    this.minimapGfx.fillRect(boxX - 2, boxY - 2, boxW + 4, boxH + 4);
    this.minimapGfx.fillStyle(0x1b1524, 0.94);
    this.minimapGfx.fillRect(boxX, boxY, boxW, boxH);
    this.minimapGfx.lineStyle(2, 0xd4a359, 0.95);
    this.minimapGfx.strokeRect(boxX, boxY, boxW, boxH);

    const modeBadge = revealAll ? ' · 👁️' : '';
    this.floorSeedText.setText(`Piso ${dungeon.floorNumber} · ${dungeon.seed}${modeBadge}`);

    const current = dungeon.rooms[currentRoomId];
    if (!current) return;

    const cellW = 25;
    const cellH = 19;
    const gap = 4;
    const stepX = cellW + gap;
    const stepY = cellH + gap;

    // Área útil debajo del encabezado de semilla (y >= boxY + 24)
    const innerTop = boxY + 24;
    const innerH = boxH - 28;
    const centerX = boxX + boxW / 2 - cellW / 2;
    const centerY = innerTop + innerH / 2 - cellH / 2;

    const inBounds = (rx: number, ry: number) =>
      rx >= boxX + 6 &&
      rx + cellW <= boxX + boxW - 6 &&
      ry >= innerTop &&
      ry + cellH <= boxY + boxH - 5;

    // 1. Conexiones entre salas visibles
    this.minimapGfx.lineStyle(2.5, 0x94a3b8, 0.72);
    // v0.17.0: cada puerta sale de su celda (las salas XL tienen puertas en varias celdas)
    for (const room of dungeon.roomList) {
      if (!this.isRoomVisibleOnMap(room, revealAll)) continue;
      for (const d of roomDoorSlots(room)) {
        if (d.dir !== 'E' && d.dir !== 'S') continue;
        const nb = dungeon.rooms[d.to];
        if (!nb || !this.isRoomVisibleOnMap(nb, revealAll)) continue;
        const rx = centerX + (room.gx + d.dx - current.gx) * stepX;
        const ry = centerY + (room.gy + d.dy - current.gy) * stepY;
        if (!inBounds(rx, ry)) continue;
        if (d.dir === 'E') {
          const nrx = rx + stepX;
          if (inBounds(nrx, ry)) this.minimapGfx.lineBetween(rx + cellW, ry + cellH / 2, nrx, ry + cellH / 2);
        } else {
          const nry = ry + stepY;
          if (inBounds(rx, nry)) this.minimapGfx.lineBetween(rx + cellW / 2, ry + cellH, rx + cellW / 2, nry);
        }
      }
    }

    // 2. Celdas e íconos
    for (const room of dungeon.roomList) {
      if (!this.isRoomVisibleOnMap(room, revealAll)) continue;
      const rx = centerX + (room.gx - current.gx) * stepX;
      const ry = centerY + (room.gy - current.gy) * stepY;
      if (!inBounds(rx, ry)) continue;

      this.drawMapRoomCell(
        this.minimapGfx,
        this.minimapLabels,
        room,
        room.id === currentRoomId,
        rx,
        ry,
        cellW,
        cellH,
        false,
        gap,
        inBounds
      );
    }
  }

  /**
   * Mapa Completo desplegable con [M] al centro de la pantalla (estilo Tab/Map de Isaac).
   */
  private drawFullMapOverlay(snap: HudSnapshot): void {
    this.fullMapGfx.clear();
    for (const lbl of this.fullMapLabels) lbl.destroy();
    this.fullMapLabels = [];

    if (!snap.fullMapOpen) return;

    const dungeon = snap.dungeon;
    const panelW = 700;
    const panelH = 490;
    const panelX = (1200 - panelW) / 2;
    const panelY = (760 - panelH) / 2;

    this.fullMapGfx.fillStyle(0x09060e, 0.94);
    this.fullMapGfx.fillRoundedRect(panelX, panelY, panelW, panelH, 14);
    this.fullMapGfx.lineStyle(2.5, 0xf59e0b, 0.92);
    this.fullMapGfx.strokeRoundedRect(panelX, panelY, panelW, panelH, 14);

    const clearedCount = dungeon.roomList.filter((r) => r.cleared).length;
    const bossRoom = dungeon.rooms[dungeon.bossRoomId];

    const header = this.add
      .text(
        600,
        panelY + 18,
        `🗺️ ${dungeon.biome.name.toUpperCase()}  —  Semilla: ${dungeon.seed}`,
        {
          fontFamily: 'Glifos, Segoe UI, sans-serif',
          fontSize: '16px',
          fontStyle: 'bold',
          color: '#fef08a'
        }
      )
      .setOrigin(0.5, 0)
      .setDepth(31);

    const sub = this.add
      .text(
        600,
        panelY + 42,
        `Salas despejadas: ${clearedCount}/${dungeon.roomList.length}  |  Distancia Inicio→Jefe: ${bossRoom?.distanceFromStart ?? '?'} cuartos  |  Jefe: ${snap.bossName}`,
        {
          fontFamily: 'Glifos, Segoe UI, sans-serif',
          fontSize: '12.5px',
          color: '#cbd5e1'
        }
      )
      .setOrigin(0.5, 0)
      .setDepth(31);

    const legend = this.add
      .text(
        600,
        panelY + panelH - 28,
        '🏠 Inicio   🎁 Cofre   ❓ Acertijo (azul) / Preguntas (ámbar)   ✦ Santuario   🕯️ Secreto   💀 Jefe   |   [M] Cerrar Mapa' +
          (DEBUG_MODE ? '   [V] Alternar Niebla   [G] Cambiar Semilla' : ''),
        {
          fontFamily: 'Glifos, Segoe UI, sans-serif',
          fontSize: '12px',
          color: '#fde68a'
        }
      )
      .setOrigin(0.5, 0.5)
      .setDepth(31);

    this.fullMapLabels.push(header, sub, legend);

    const visibleRooms = dungeon.roomList.filter((r) =>
      this.isRoomVisibleOnMap(r, snap.revealAllMap)
    );
    if (visibleRooms.length === 0) return;

    // v0.8.5: las salas XL ocupan varias casillas
    const allCells = visibleRooms.flatMap((r) => roomGridCells(r));
    const minX = Math.min(...allCells.map((c) => c.gx));
    const maxX = Math.max(...allCells.map((c) => c.gx));
    const minY = Math.min(...allCells.map((c) => c.gy));
    const maxY = Math.max(...allCells.map((c) => c.gy));

    const colsSpan = Math.max(1, maxX - minX + 1);
    const rowsSpan = Math.max(1, maxY - minY + 1);

    const cellW = Math.min(44, Math.floor((panelW - 110) / colsSpan) - 6);
    const cellH = Math.min(32, Math.floor((panelH - 135) / rowsSpan) - 6);
    const gap = 6;
    const totalW = colsSpan * cellW + (colsSpan - 1) * gap;
    const totalH = rowsSpan * cellH + (rowsSpan - 1) * gap;

    const originX = 600 - totalW / 2;
    const originY = panelY + 72 + (panelH - 122 - totalH) / 2;

    // Pasillos
    this.fullMapGfx.lineStyle(3.5, 0x94a3b8, 0.8);
    for (const room of visibleRooms) {
      for (const d of roomDoorSlots(room)) {
        if (d.dir !== 'E' && d.dir !== 'S') continue;
        const nb = dungeon.rooms[d.to];
        if (!nb || !this.isRoomVisibleOnMap(nb, snap.revealAllMap)) continue;
        const rx = originX + (room.gx + d.dx - minX) * (cellW + gap);
        const ry = originY + (room.gy + d.dy - minY) * (cellH + gap);
        if (d.dir === 'E') this.fullMapGfx.lineBetween(rx + cellW, ry + cellH / 2, rx + cellW + gap, ry + cellH / 2);
        else this.fullMapGfx.lineBetween(rx + cellW / 2, ry + cellH, rx + cellW / 2, ry + cellH + gap);
      }
    }

    for (const room of visibleRooms) {
      const rx = originX + (room.gx - minX) * (cellW + gap);
      const ry = originY + (room.gy - minY) * (cellH + gap);
      this.drawMapRoomCell(
        this.fullMapGfx,
        this.fullMapLabels,
        room,
        room.id === snap.currentRoomId,
        rx,
        ry,
        cellW,
        cellH,
        true,
        gap
      );
    }
  }

  /**
   * v0.8.5: dibuja la sala con todas sus casillas como una sola pieza (relleno y contorno
   * con el estilo ya puesto en `gfx`). (rx, ry) es la casilla ancla.
   */
  private drawRoomShape(
    gfx: Phaser.GameObjects.Graphics,
    room: DungeonRoom,
    rx: number,
    ry: number,
    cellW: number,
    cellH: number,
    gap: number,
    inBounds: (x: number, y: number) => boolean
  ): void {
    if (!room.xl) {
      gfx.fillRect(rx, ry, cellW, cellH);
      gfx.strokeRect(rx, ry, cellW, cellH);
      return;
    }
    const has = (dx: number, dy: number) => hasCell(room, dx, dy);
    const cells = roomCells(room)
      .map((c) => ({ ...c, x: rx + c.dx * (cellW + gap), y: ry + c.dy * (cellH + gap) }))
      .filter((c) => inBounds(c.x, c.y));
    // Relleno: cada casilla y los huecos que la unen con sus vecinas de la misma sala
    for (const c of cells) {
      gfx.fillRect(c.x, c.y, cellW, cellH);
      const e = has(c.dx + 1, c.dy);
      const s = has(c.dx, c.dy + 1);
      if (e) gfx.fillRect(c.x + cellW, c.y, gap, cellH);
      if (s) gfx.fillRect(c.x, c.y + cellH, cellW, gap);
      if (e && s && has(c.dx + 1, c.dy + 1)) gfx.fillRect(c.x + cellW, c.y + cellH, gap, gap);
    }
    // Contorno: solo los lados que no tocan otra casilla de la sala
    for (const c of cells) {
      const x0 = c.x;
      const y0 = c.y;
      const x1 = c.x + cellW;
      const y1 = c.y + cellH;
      const extW = has(c.dx - 1, c.dy) ? gap : 0;
      const extE = has(c.dx + 1, c.dy) ? gap : 0;
      const extN = has(c.dx, c.dy - 1) ? gap : 0;
      const extS = has(c.dx, c.dy + 1) ? gap : 0;
      if (!extN) gfx.lineBetween(x0 - extW, y0, x1 + extE, y0);
      if (!extS) gfx.lineBetween(x0 - extW, y1, x1 + extE, y1);
      if (!extW) gfx.lineBetween(x0, y0 - extN, x0, y1 + extS);
      if (!extE) gfx.lineBetween(x1, y0 - extN, x1, y1 + extS);
    }
  }

  private drawMapRoomCell(
    gfx: Phaser.GameObjects.Graphics,
    labelStore: Phaser.GameObjects.Text[],
    room: DungeonRoom,
    isCurrent: boolean,
    rx: number,
    ry: number,
    cellW: number,
    cellH: number,
    isLarge: boolean,
    gap: number,
    inBounds: (x: number, y: number) => boolean = () => true
  ): void {
    const fill = isCurrent
      ? 0xfde047
      : room.visited
        ? 0x475569
        : 0x1e2533;

    const strokeByKind = ROOM_KIND_STYLE[room.kind].minimapColor;

    gfx.fillStyle(fill, isCurrent ? 0.42 : 0.95);
    gfx.lineStyle(isCurrent ? 2 : 1.5, isCurrent ? 0xfacc15 : strokeByKind, 1);
    this.drawRoomShape(gfx, room, rx, ry, cellW, cellH, gap, inBounds);

    const mx = rx + cellW / 2;
    const my = ry + cellH / 2;
    const depth = isLarge ? 31 : 5;

    // v0.6: sala marcada por el Pilar (ahí está la hoja clave que te falta)
    if (room.id === this.hintRoomId && !isCurrent) {
      gfx.lineStyle(2, 0xfde047, 1);
      gfx.strokeRect(rx - 2, ry - 2, cellW + 4, cellH + 4);
      const star = this.add
        .text(rx + cellW, ry, '★', {
          fontFamily: 'Glifos, Segoe UI Symbol, sans-serif',
          fontSize: isLarge ? '14px' : '11px',
          color: '#fde047',
          stroke: '#0f172a',
          strokeThickness: 3
        })
        .setOrigin(0.5)
        .setDepth(depth + 1);
      labelStore.push(star);
    }

    if (room.minimapIcon === 'CASA') {
      gfx.fillStyle(0x4ade80, 1);
      gfx.fillTriangle(mx - 6, my - 1, mx + 6, my - 1, mx, my - 7);
      gfx.fillRect(mx - 4.5, my - 1, 9, 7);
      gfx.fillStyle(0x0f172a, 1);
      gfx.fillRect(mx - 1.5, my + 2, 3, 4);
    } else if (room.minimapIcon === 'COFRE') {
      const opened = room.chestOpened;
      gfx.fillStyle(opened ? 0x94a3b8 : 0xf59e0b, 1);
      gfx.fillRect(mx - 5.5, my - 4.5, 11, 9);
      gfx.lineStyle(1.2, 0x0f172a, 1);
      gfx.strokeRect(mx - 5.5, my - 4.5, 11, 9);
      gfx.lineBetween(mx - 5.5, my, mx + 5.5, my);
    } else if (room.minimapIcon === 'INTERROGACION') {
      // v0.5.0: las salas de preguntas de historia van en ámbar
      const solved = Boolean(room.puzzle?.solved ?? room.quiz?.solved);
      const q = this.add
        .text(mx, my, '?', {
          fontFamily: 'Glifos, Segoe UI, sans-serif',
          fontSize: isLarge ? '15px' : '12.5px',
          fontStyle: 'bold',
          color: solved ? '#4ade80' : room.quiz ? '#fbbf24' : '#38bdf8'
        })
        .setOrigin(0.5)
        .setDepth(depth);
      labelStore.push(q);
    } else if (room.minimapIcon === 'SANTUARIO') {
      const s = this.add
        .text(mx, my, '✦', {
          fontFamily: 'Glifos, Segoe UI Symbol, sans-serif',
          fontSize: isLarge ? '15px' : '12px',
          fontStyle: 'bold',
          color: room.sanctuaryUsed ? '#94a3b8' : '#4ade80'
        })
        .setOrigin(0.5)
        .setDepth(depth);
      labelStore.push(s);
    } else if (room.minimapIcon === 'SECRETO') {
      const sec = this.add
        .text(mx, my, '?', {
          fontFamily: 'Glifos, Georgia, serif',
          fontSize: isLarge ? '15px' : '12.5px',
          fontStyle: 'bold',
          color: room.chestOpened ? '#94a3b8' : '#e879f9'
        })
        .setOrigin(0.5)
        .setDepth(depth);
      labelStore.push(sec);
    } else if (room.minimapIcon === 'CRANEO') {
      gfx.fillStyle(room.cleared ? 0xfacc15 : 0xf87171, 1);
      gfx.fillCircle(mx, my - 2, 5.5);
      gfx.fillRect(mx - 3.5, my + 1, 7, 4.5);
      gfx.fillStyle(0x0f172a, 1);
      gfx.fillCircle(mx - 2, my - 2.3, 1.4);
      gfx.fillCircle(mx + 2, my - 2.3, 1.4);
    }
  }
}
