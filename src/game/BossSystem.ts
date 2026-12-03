import Phaser from 'phaser';
import { ROMAN_SLOTS, type RomanSlot } from '../data/codexData';
import {
  applyDamageToBoss,
  createBossState,
  resolveOrbStrike,
  resolveSafeZoneDetonation,
  stepBossTimers,
  strikeThirdWaveRuptureOrb,
  type BossState
} from '../rules/bossRules';
import type { FloorBossProfile } from '../rules/dungeonGenerator';
import {
  ROOM_CENTER_X,
  ROOM_CENTER_Y,
  ROOM_INNER_H,
  ROOM_INNER_W,
  ROOM_INNER_X,
  ROOM_INNER_Y,
  getRomanSlotWorldPos
} from './roomGeometry';
import { sfx } from './soundFx';

interface MinigameOrbVisual {
  slot: RomanSlot | 'RUPTURE';
  sprite: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
}

type BossAttackPattern = 'IDLE' | 'RADIAL_HELL' | 'FAN_5' | 'MELEE_SLASH' | 'DASH';

const DEFAULT_PROFILE: FloorBossProfile = {
  archetypeId: 'GUARDIAN_CRANEO',
  name: 'Guardián del Cráneo',
  title: 'Señor de los Umbrales Óseos',
  maxHp: 600,
  tintHex: 0xffffff,
  accentHex: 0xe11d48,
  bulletSpeed: 240,
  chaseSpeed: 94,
  spiralShots: false,
  doubleDash: false
};

export class BossSystem {
  private scene: Phaser.Scene;
  public state: BossState | null = null;
  public profile: FloorBossProfile = DEFAULT_PROFILE;
  public sprite: Phaser.Physics.Arcade.Sprite | null = null;
  public bulletsGroup: Phaser.Physics.Arcade.Group;

  private arenaGfx: Phaser.GameObjects.Graphics | null = null;
  private shieldGfx: Phaser.GameObjects.Graphics | null = null;
  private orbVisuals: MinigameOrbVisual[] = [];
  private zoneLabels: Phaser.GameObjects.Text[] = [];

  private currentPattern: BossAttackPattern = 'IDLE';
  private patternTimerMs = 1200;
  private subStepCount = 0;
  private dashDirX = 0;
  private dashDirY = 0;
  private dashActive = false;
  private dashChainRemaining = 0;
  private spiralOffsetRad = 0;
  private patternCycleIdx = 0;
  public hitThisPlayerSwing = false;
  private orbSwingGuard = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.bulletsGroup = scene.physics.add.group({
      defaultKey: 'bullet_boss',
      maxSize: 160
    });
  }

  clear(): void {
    this.clearMinigameVisuals();
    this.arenaGfx?.destroy();
    this.arenaGfx = null;
    this.shieldGfx?.destroy();
    this.shieldGfx = null;
    this.sprite?.destroy();
    this.sprite = null;
    for (const b of this.bulletsGroup.getChildren() as Phaser.Physics.Arcade.Sprite[]) {
      b.disableBody(true, true);
    }
  }

  private clearMinigameVisuals(): void {
    for (const ov of this.orbVisuals) {
      ov.sprite.destroy();
      ov.label.destroy();
    }
    this.orbVisuals = [];
    for (const zl of this.zoneLabels) {
      zl.destroy();
    }
    this.zoneLabels = [];
  }

  spawnBoss(alreadyDefeated: boolean, profile: FloorBossProfile = DEFAULT_PROFILE): void {
    this.clear();
    this.profile = profile;
    if (alreadyDefeated) {
      this.state = null;
      return;
    }

    this.state = createBossState(profile.maxHp);
    this.arenaGfx = this.scene.add.graphics().setDepth(2);
    this.shieldGfx = this.scene.add.graphics().setDepth(11);

    const texKey =
      profile.archetypeId === 'ARCONTE_ECLIPSE'
        ? 'boss_eclipse'
        : profile.archetypeId === 'EMPERADOR_OBSIDIANA'
          ? 'boss_obsidian'
          : 'boss_skull';

    this.sprite = this.scene.physics.add.sprite(ROOM_CENTER_X, ROOM_CENTER_Y - 60, texKey);
    this.sprite.setDepth(10);
    this.sprite.setCircle(32, 16, 16);
    const bossBody = this.sprite.body as Phaser.Physics.Arcade.Body;
    bossBody.setBoundsRectangle(
      new Phaser.Geom.Rectangle(ROOM_INNER_X + 10, ROOM_INNER_Y + 10, ROOM_INNER_W - 20, ROOM_INNER_H - 20)
    );
    this.sprite.setCollideWorldBounds(true);
    this.sprite.setImmovable(true);

    this.currentPattern = 'IDLE';
    this.patternTimerMs = 1100;
    this.patternCycleIdx = 0;
    this.spiralOffsetRad = 0;
  }

  resetSwingFlags(): void {
    this.hitThisPlayerSwing = false;
    this.orbSwingGuard = false;
  }

  handlePlayerSwordArc(
    slashCenterX: number,
    slashCenterY: number,
    radius: number,
    playerDamage: number,
    onToast: (msg: string) => void,
    onBossDefeated: () => void
  ): void {
    if (!this.state || !this.sprite || this.state.phase === 'DEFEATED') return;

    // 1. Verificar golpe sobre Orbes de minijuego (4 Orbes o el Orbe de la 3ra ronda de suelo)
    if (this.state.phase === 'SHIELDED_MINIGAME' && !this.orbSwingGuard && this.orbVisuals.length > 0) {
      for (const ov of this.orbVisuals) {
        const dOrb = Phaser.Math.Distance.Between(slashCenterX, slashCenterY, ov.sprite.x, ov.sprite.y);
        if (dOrb <= radius + 24) {
          this.orbSwingGuard = true;
          if (ov.slot === 'RUPTURE') {
            const ok = strikeThirdWaveRuptureOrb(this.state);
            if (ok) {
              sfx.bossVulnerable();
              this.clearMinigameVisuals();
              this.arenaGfx?.clear();
              onToast('⚡ ¡Orbe destruido! ¡Escudo roto, el Jefe es VULNERABLE (daño x2.25)!');
            }
          } else {
            const res = resolveOrbStrike(this.state, ov.slot);
            this.clearMinigameVisuals();
            this.arenaGfx?.clear();
            if (res.correct) {
              sfx.bossVulnerable();
              onToast('⚡ ¡Orbe correcto! ¡Escudo roto! ¡Pégale más duro ahora (x2.25)!');
            } else {
              sfx.puzzleFail();
              this.scene.cameras.main.shake(180, 0.009);
              onToast(`❌ Orbe incorrecto: ${this.profile.name} absorbió energía (+${res.healedAmount} HP).`);
            }
          }
          return;
        }
      }
    }

    // 2. Verificar golpe directo al Jefe
    if (!this.hitThisPlayerSwing) {
      const distBoss = Phaser.Math.Distance.Between(slashCenterX, slashCenterY, this.sprite.x, this.sprite.y);
      if (distBoss <= radius + 34) {
        this.hitThisPlayerSwing = true;
        const dmgRes = applyDamageToBoss(this.state, playerDamage);

        if (dmgRes.blockedByShield) {
          sfx.puzzleStepOk();
          onToast('🛡️ ¡El Jefe tiene Escudo de Bloqueo! Completa el minijuego para dañarlo.');
          return;
        }

        sfx.enemyHit();
        this.sprite.setTintFill(0xffffff);
        this.scene.time.delayedCall(75, () => {
          if (this.sprite?.active) this.sprite.clearTint();
        });

        const isVuln = this.state.phase === 'VULNERABLE';
        const pop = this.scene.add
          .text(this.sprite.x + Phaser.Math.Between(-20, 20), this.sprite.y - 42, `-${dmgRes.dealtDamage}`, {
            fontFamily: 'Segoe UI, sans-serif',
            fontSize: isVuln ? '20px' : '15px',
            fontStyle: 'bold',
            color: isVuln ? '#fde047' : '#ffffff'
          })
          .setOrigin(0.5)
          .setDepth(15);
        this.scene.tweens.add({
          targets: pop,
          y: pop.y - 28,
          alpha: 0,
          duration: 480,
          onComplete: () => pop.destroy()
        });

        if (dmgRes.triggeredLockIndex !== null) {
          this.enterMinigamePresentation(onToast);
        } else if (dmgRes.defeatedNow) {
          sfx.puzzleSolved();
          this.clear();
          onBossDefeated();
        }
      }
    }
  }

  private enterMinigamePresentation(onToast: (msg: string) => void): void {
    if (!this.state || !this.sprite || !this.state.activeMinigame) return;

    sfx.bossShieldLock();
    this.currentPattern = 'IDLE';
    this.dashActive = false;
    (this.sprite.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);

    for (const b of this.bulletsGroup.getChildren() as Phaser.Physics.Arcade.Sprite[]) {
      b.disableBody(true, true);
    }

    this.scene.tweens.add({
      targets: this.sprite,
      x: ROOM_CENTER_X,
      y: ROOM_INNER_Y + 86,
      duration: 320,
      ease: 'Cubic.Out'
    });

    this.rebuildMinigameObjects();
    onToast(`🛡️ ¡BLOQUEO DE ${this.profile.name.toUpperCase()}! Consulta la consigna y el Códice [TAB].`);
  }

  private rebuildMinigameObjects(): void {
    this.clearMinigameVisuals();
    if (!this.state || !this.state.activeMinigame) return;

    const mg = this.state.activeMinigame;
    if (mg.kind === 'ORBS_4') {
      const orbCoords: Record<RomanSlot, { x: number; y: number }> = {
        I: { x: ROOM_CENTER_X - 180, y: ROOM_CENTER_Y - 10 },
        II: { x: ROOM_CENTER_X + 180, y: ROOM_CENTER_Y - 10 },
        III: { x: ROOM_CENTER_X - 140, y: ROOM_CENTER_Y + 135 },
        IV: { x: ROOM_CENTER_X + 140, y: ROOM_CENTER_Y + 135 }
      };

      for (const opt of mg.options) {
        const p = orbCoords[opt.slot];
        const spr = this.scene.add.image(p.x, p.y, 'orb_magic').setDepth(9);
        spr.setTint(opt.seal.colorHex);
        this.scene.tweens.add({
          targets: spr,
          y: p.y - 7,
          yoyo: true,
          repeat: -1,
          duration: 620,
          ease: 'Sine.InOut'
        });

        const lbl = this.scene.add
          .text(p.x, p.y, `${opt.seal.symbol}\n[${opt.slot}]`, {
            fontFamily: 'Segoe UI Symbol, sans-serif',
            fontSize: '16px',
            fontStyle: 'bold',
            align: 'center',
            color: '#ffffff',
            stroke: '#0f172a',
            strokeThickness: 4
          })
          .setOrigin(0.5)
          .setDepth(10);

        this.orbVisuals.push({ slot: opt.slot, sprite: spr, label: lbl });
      }
    } else if (mg.kind === 'SAFE_ZONES_3_STEPS') {
      if (mg.step === 1 || mg.step === 2) {
        for (const z of mg.zones) {
          const pos = getRomanSlotWorldPos(z.slot);
          const lbl = this.scene.add
            .text(pos.x, pos.y, `${z.seal.symbol}\nZona ${z.slot}`, {
              fontFamily: 'Segoe UI Symbol, sans-serif',
              fontSize: '19px',
              fontStyle: 'bold',
              align: 'center',
              color: z.seal.color,
              backgroundColor: '#0f172add',
              padding: { x: 6, y: 3 }
            })
            .setOrigin(0.5)
            .setDepth(4);
          this.zoneLabels.push(lbl);
        }
      } else if (mg.step === 3 && mg.ruptureOrbActive) {
        // Colocar el Orbe de Ruptura en una posición accesible fuera de pilares
        const candidateSpots = [
          { x: ROOM_CENTER_X - 180, y: ROOM_CENTER_Y },
          { x: ROOM_CENTER_X + 180, y: ROOM_CENTER_Y },
          { x: ROOM_CENTER_X, y: ROOM_CENTER_Y + 95 }
        ];
        const spot = candidateSpots[Phaser.Math.Between(0, candidateSpots.length - 1)];
        const spr = this.scene.add.image(spot.x, spot.y, 'orb_magic').setScale(1.22).setDepth(10);
        spr.setTint(0xfde047);
        this.scene.tweens.add({
          targets: spr,
          scale: 1.38,
          yoyo: true,
          repeat: -1,
          duration: 340
        });

        const lbl = this.scene.add
          .text(spot.x, spot.y - 38, '⚡ ¡GOLPÉAME CON ESPADA!', {
            fontFamily: 'Segoe UI, sans-serif',
            fontSize: '12.5px',
            fontStyle: 'bold',
            color: '#fef08a',
            backgroundColor: '#7c2d12ee',
            padding: { x: 6, y: 2 }
          })
          .setOrigin(0.5)
          .setDepth(11);

        this.orbVisuals.push({ slot: 'RUPTURE', sprite: spr, label: lbl });
      }
    }
  }

  private fireBullet(x: number, y: number, angleRad: number, speed: number): void {
    const b = this.bulletsGroup.get(x, y, 'bullet_boss') as Phaser.Physics.Arcade.Sprite | null;
    if (!b) return;
    b.enableBody(true, x, y, true, true);
    b.setDepth(9);
    b.setTint(this.profile.accentHex);
    b.setCircle(8, 4, 4);
    const body = b.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    body.setVelocity(Math.cos(angleRad) * speed, Math.sin(angleRad) * speed);
  }

  update(
    deltaMs: number,
    playerX: number,
    playerY: number,
    onDamagePlayer: (amount: number) => void,
    onToast: (msg: string) => void
  ): void {
    if (!this.state || !this.sprite || this.state.phase === 'DEFEATED') return;

    this.arenaGfx?.clear();
    this.shieldGfx?.clear();

    const timerRes = stepBossTimers(this.state, deltaMs);
    if (timerRes.orbTimeoutHealed > 0) {
      this.clearMinigameVisuals();
      sfx.puzzleFail();
      onToast(`⏱️ Tiempo agotado: ${this.profile.name} se curó +${timerRes.orbTimeoutHealed} HP.`);
    } else if (timerRes.vulnerableEnded) {
      onToast(`${this.profile.name} recuperó la postura.`);
    }

    if (this.state.phase === 'SHIELDED_MINIGAME') {
      this.shieldGfx?.lineStyle(4, 0x38bdf8, 0.9);
      this.shieldGfx?.strokeCircle(this.sprite.x, this.sprite.y, 46 + Math.sin(this.scene.time.now * 0.01) * 4);
      this.updateMinigameStep(deltaMs, playerX, playerY, onDamagePlayer, onToast);
    } else if (this.state.phase === 'VULNERABLE') {
      (this.sprite.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
      this.shieldGfx?.lineStyle(3, 0xfacc15, 0.9);
      this.shieldGfx?.strokeCircle(this.sprite.x, this.sprite.y, 42);
    } else if (this.state.phase === 'COMBAT') {
      this.updateCombatPatterns(deltaMs, playerX, playerY, onDamagePlayer);
    }

    for (const b of this.bulletsGroup.getChildren() as Phaser.Physics.Arcade.Sprite[]) {
      if (b.active && (b.x < 120 || b.x > 1080 || b.y < 110 || b.y > 680)) {
        b.disableBody(true, true);
      }
    }
  }

  private updateMinigameStep(
    deltaMs: number,
    playerX: number,
    playerY: number,
    onDamagePlayer: (amount: number) => void,
    onToast: (msg: string) => void
  ): void {
    const mg = this.state?.activeMinigame;
    if (!this.state || !mg || mg.kind !== 'SAFE_ZONES_3_STEPS' || !this.arenaGfx) return;

    mg.stepTimerMs -= deltaMs;
    const progress = Phaser.Math.Clamp(1 - mg.stepTimerMs / (mg.step === 3 ? 6000 : 5200), 0, 1);

    this.arenaGfx.fillStyle(0xdc2626, 0.14 + progress * 0.34);
    this.arenaGfx.fillRect(ROOM_INNER_X, ROOM_INNER_Y, ROOM_INNER_W, ROOM_INNER_H);
    this.arenaGfx.lineStyle(3, 0xf87171, 0.85);
    this.arenaGfx.strokeRect(ROOM_INNER_X + 2, ROOM_INNER_Y + 2, ROOM_INNER_W - 4, ROOM_INNER_H - 4);

    if (mg.step === 1 || mg.step === 2) {
      for (const z of mg.zones) {
        const pos = getRomanSlotWorldPos(z.slot);
        this.arenaGfx.fillStyle(0x1e293b, 0.92);
        this.arenaGfx.fillCircle(pos.x, pos.y, 60);
        this.arenaGfx.lineStyle(3, z.seal.colorHex, 0.95);
        this.arenaGfx.strokeCircle(pos.x, pos.y, 60);
      }
    }

    if (mg.stepTimerMs <= 0) {
      let currentZone: RomanSlot | null = null;
      if (mg.step === 1 || mg.step === 2) {
        for (const s of ROMAN_SLOTS) {
          const pos = getRomanSlotWorldPos(s);
          if (Phaser.Math.Distance.Between(playerX, playerY, pos.x, pos.y) <= 62) {
            currentZone = s;
            break;
          }
        }
      }

      const det = resolveSafeZoneDetonation(this.state, currentZone);
      this.scene.cameras.main.shake(240, 0.014);

      if (det.playerTookHeavyDamage) {
        sfx.playerHurt();
        onDamagePlayer(28);
        onToast('💥 ¡Impacto cataclísmico! No estabas en la zona segura (-28 Vida).');
      } else {
        sfx.puzzleStepOk();
        onToast('✨ ¡Zona correcta! Esquivaste todo el daño.');
      }

      if (det.nextStep === 'ENDED') {
        this.clearMinigameVisuals();
        this.arenaGfx.clear();
      } else {
        this.rebuildMinigameObjects();
      }
    }
  }

  private updateCombatPatterns(
    deltaMs: number,
    playerX: number,
    playerY: number,
    onDamagePlayer: (amount: number) => void
  ): void {
    if (!this.sprite || !this.state || !this.arenaGfx) return;
    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    const angleToPlayer = Phaser.Math.Angle.Between(this.sprite.x, this.sprite.y, playerX, playerY);
    const dist = Phaser.Math.Distance.Between(this.sprite.x, this.sprite.y, playerX, playerY);

    this.patternTimerMs -= deltaMs;

    if (this.currentPattern === 'IDLE') {
      body.setVelocity(
        Math.cos(angleToPlayer) * this.profile.chaseSpeed,
        Math.sin(angleToPlayer) * this.profile.chaseSpeed
      );

      if (this.patternTimerMs <= 0) {
        const order: BossAttackPattern[] = ['RADIAL_HELL', 'DASH', 'FAN_5', 'MELEE_SLASH'];
        this.currentPattern = order[this.patternCycleIdx % order.length];
        this.patternCycleIdx++;
        this.subStepCount = 0;

        if (this.currentPattern === 'RADIAL_HELL') {
          this.patternTimerMs = 240;
        } else if (this.currentPattern === 'FAN_5') {
          this.patternTimerMs = 260;
        } else if (this.currentPattern === 'MELEE_SLASH') {
          this.patternTimerMs = 500;
        } else if (this.currentPattern === 'DASH') {
          this.dashActive = false;
          this.dashChainRemaining = this.profile.doubleDash ? 1 : 0;
          const dashAng = Phaser.Math.Angle.Between(this.sprite.x, this.sprite.y, playerX, playerY);
          this.dashDirX = Math.cos(dashAng);
          this.dashDirY = Math.sin(dashAng);
          this.patternTimerMs = 500;
        }
      }
      return;
    }

    if (this.currentPattern === 'RADIAL_HELL') {
      body.setVelocity(0, 0);
      if (this.patternTimerMs <= 0) {
        const enraged = this.state.hp <= this.state.maxHp * 0.5;
        const dirs = this.profile.archetypeId === 'EMPERADOR_OBSIDIANA' ? (enraged ? 12 : 10) : enraged ? 10 : 8;
        const offset = this.profile.spiralShots
          ? (this.spiralOffsetRad += 0.34)
          : this.subStepCount * (Math.PI / dirs);

        for (let i = 0; i < dirs; i++) {
          const a = offset + (i * Math.PI * 2) / dirs;
          this.fireBullet(this.sprite.x, this.sprite.y, a, this.profile.bulletSpeed);
        }
        sfx.bossShot();
        this.subStepCount++;
        const totalWaves = this.profile.spiralShots ? 4 : 3;
        if (this.subStepCount >= totalWaves) {
          this.currentPattern = 'IDLE';
          this.patternTimerMs = 1100;
        } else {
          this.patternTimerMs = this.profile.spiralShots ? 310 : 380;
        }
      }
      return;
    }

    if (this.currentPattern === 'FAN_5') {
      body.setVelocity(0, 0);
      if (this.patternTimerMs <= 0) {
        const halfCount = this.profile.spiralShots && this.state.hp <= this.state.maxHp * 0.5 ? 3 : 2;
        const spread = 0.16;
        for (let i = -halfCount; i <= halfCount; i++) {
          this.fireBullet(
            this.sprite.x,
            this.sprite.y,
            angleToPlayer + i * spread,
            this.profile.bulletSpeed + 50
          );
        }
        sfx.bossShot();
        this.subStepCount++;
        if (this.subStepCount >= 2) {
          this.currentPattern = 'IDLE';
          this.patternTimerMs = 1020;
        } else {
          this.patternTimerMs = 400;
        }
      }
      return;
    }

    if (this.currentPattern === 'MELEE_SLASH') {
      if (dist > 95 && this.patternTimerMs > 180) {
        body.setVelocity(Math.cos(angleToPlayer) * 225, Math.sin(angleToPlayer) * 225);
      } else {
        body.setVelocity(0, 0);
      }

      const slashRadius = this.profile.archetypeId === 'EMPERADOR_OBSIDIANA' ? 130 : 118;
      this.arenaGfx.fillStyle(this.profile.accentHex, 0.24);
      this.arenaGfx.slice(
        this.sprite.x,
        this.sprite.y,
        slashRadius,
        angleToPlayer - 0.95,
        angleToPlayer + 0.95,
        false
      );
      this.arenaGfx.fillPath();

      if (this.patternTimerMs <= 0) {
        sfx.swordSlash();
        const arc = this.scene.add.graphics().setDepth(13);
        arc.lineStyle(10, 0xfda4af, 0.95);
        arc.beginPath();
        arc.arc(
          this.sprite.x,
          this.sprite.y,
          slashRadius - 8,
          angleToPlayer - 0.95,
          angleToPlayer + 0.95,
          false
        );
        arc.strokePath();
        this.scene.tweens.add({
          targets: arc,
          alpha: 0,
          duration: 210,
          onComplete: () => arc.destroy()
        });

        const angleDiff = Math.abs(
          Phaser.Math.Angle.Wrap(
            angleToPlayer - Phaser.Math.Angle.Between(this.sprite.x, this.sprite.y, playerX, playerY)
          )
        );
        if (dist <= slashRadius + 14 && angleDiff <= 1.1) {
          onDamagePlayer(18);
        }

        this.currentPattern = 'IDLE';
        this.patternTimerMs = 1050;
      }
      return;
    }

    if (this.currentPattern === 'DASH') {
      if (!this.dashActive) {
        body.setVelocity(0, 0);
        this.arenaGfx.lineStyle(6, 0xef4444, 0.55);
        this.arenaGfx.lineBetween(
          this.sprite.x,
          this.sprite.y,
          this.sprite.x + this.dashDirX * 360,
          this.sprite.y + this.dashDirY * 360
        );
        if (this.patternTimerMs <= 0) {
          this.dashActive = true;
          this.patternTimerMs = 350;
          sfx.dash();
        }
      } else {
        body.setVelocity(this.dashDirX * 545, this.dashDirY * 545);
        if (dist < 52) {
          onDamagePlayer(16);
        }
        if (this.patternTimerMs <= 0) {
          body.setVelocity(0, 0);
          this.dashActive = false;
          if (this.dashChainRemaining > 0) {
            this.dashChainRemaining--;
            const nextAng = Phaser.Math.Angle.Between(this.sprite.x, this.sprite.y, playerX, playerY);
            this.dashDirX = Math.cos(nextAng);
            this.dashDirY = Math.sin(nextAng);
            this.patternTimerMs = 340;
          } else {
            this.currentPattern = 'IDLE';
            this.patternTimerMs = 1100;
          }
        }
      }
    }
  }
}
