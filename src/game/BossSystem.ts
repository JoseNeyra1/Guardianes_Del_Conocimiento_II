import Phaser from 'phaser';
import { ROMAN_SLOTS, type RomanSlot } from '../data/codexData';
import { BALANCE } from '../data/balanceConfig';
import { FINAL_MINIGAME_PLAN, type FinalResolution } from '../rules/finalBossRules';
import { FinalBossArena, type FinalArenaCallbacks } from './FinalBossArena';
import {
  applyBossHpLoss,
  brokenLockCount,
  enterBossVulnerable,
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
import { applyHit, type Damageable } from './combat/applyHit';

const SWORD_TAGS: readonly string[] = ['espada'];

interface MinigameOrbVisual {
  slot: RomanSlot | 'RUPTURE';
  sprite: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
}

type BossAttackPattern =
  | 'IDLE'
  | 'RADIAL_HELL'
  | 'FAN_5'
  | 'MELEE_SLASH'
  | 'DASH'
  // Patrones propios del Amaru (jefe final)
  | 'IMPACT_MARKS'
  | 'QUADRANT_SWEEP'
  | 'TRAIL_DASH'
  | 'SPIRAL'
  | 'FRENZY';

/** Zona de peligro telegrafiada (marcas de impacto, barridos, estelas). */
interface HazardZone {
  shape: 'circle' | 'rect';
  x: number;
  y: number;
  r: number;
  w: number;
  h: number;
  /** ms hasta que detona (telegrafía). */
  delayMs: number;
  /** ms que permanece activa tras detonar (estelas). 0 = instantánea. */
  lingerMs: number;
  damage: number;
  detonated: boolean;
  color: number;
}

/** Ciclo de patrones del Amaru según cuántos sellos lleva rotos (0..5). */
const AMARU_PATTERNS: BossAttackPattern[][] = [
  ['IMPACT_MARKS', 'RADIAL_HELL', 'IMPACT_MARKS', 'FAN_5'],
  ['QUADRANT_SWEEP', 'DASH', 'IMPACT_MARKS', 'QUADRANT_SWEEP'],
  ['TRAIL_DASH', 'FAN_5', 'TRAIL_DASH', 'IMPACT_MARKS'],
  ['SPIRAL', 'IMPACT_MARKS', 'TRAIL_DASH', 'SPIRAL'],
  ['FRENZY', 'SPIRAL', 'QUADRANT_SWEEP', 'FRENZY'],
  ['FRENZY', 'TRAIL_DASH', 'SPIRAL', 'QUADRANT_SWEEP']
];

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

  // v0.6: jefe final
  private finalArena: FinalBossArena;
  private hazards: HazardZone[] = [];
  private hazardGfx: Phaser.GameObjects.Graphics | null = null;
  private pressureMs = 0;
  private lastOnDamage: (amount: number) => void = () => {};
  private lastOnToast: (msg: string) => void = () => {};

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.finalArena = new FinalBossArena(scene);
    this.bulletsGroup = scene.physics.add.group({
      defaultKey: 'bullet_boss',
      maxSize: 160
    });
  }

  clear(): void {
    this.clearMinigameVisuals();
    this.finalArena.clear();
    this.hazards = [];
    this.hazardGfx?.destroy();
    this.hazardGfx = null;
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

    this.state = profile.isFinal
      ? createBossState(profile.maxHp, {
          thresholds: BALANCE.finalBoss.thresholds,
          minigamePlan: FINAL_MINIGAME_PLAN,
          healRatioOnFail: BALANCE.finalBoss.healRatioOnFail,
          vulnerableDurationMs: BALANCE.finalBoss.vulnerableMs,
          seedBase: `amaru-${Date.now()}`
        })
      : createBossState(profile.maxHp);
    this.arenaGfx = this.scene.add.graphics().setDepth(2);
    this.shieldGfx = this.scene.add.graphics().setDepth(11);
    this.hazardGfx = this.scene.add.graphics().setDepth(3);
    this.hazards = [];
    this.pressureMs = 0;

    const texKey = profile.isFinal
      ? 'boss_amaru'
      : profile.archetypeId === 'ARCONTE_ECLIPSE'
        ? 'boss_eclipse'
        : profile.archetypeId === 'EMPERADOR_OBSIDIANA'
          ? 'boss_obsidian'
          : 'boss_skull';

    this.sprite = this.scene.physics.add.sprite(ROOM_CENTER_X, ROOM_CENTER_Y - 60, texKey);
    this.sprite.setDepth(10);
    const radius = profile.isFinal ? 40 : 32;
    this.sprite.setCircle(radius, this.sprite.width / 2 - radius, this.sprite.height / 2 - radius);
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
    this.finalArena.resetSwing();
  }

  // ----------------------------- jefe final: API para PlayScene -----------------------------
  private isFinalMinigameActive(): boolean {
    return Boolean(
      this.state?.phase === 'SHIELDED_MINIGAME' && this.state.activeMinigame?.kind.startsWith('FINAL_')
    );
  }

  private arenaCallbacks(onToast: (m: string) => void): FinalArenaCallbacks {
    return {
      toast: onToast,
      damagePlayer: (n) => this.lastOnDamage(n),
      resolved: (res) => this.onFinalResolved(res, onToast)
    };
  }

  private onFinalResolved(res: FinalResolution, _onToast: (m: string) => void): void {
    this.finalArena.clear();
    this.hazards = [];
    if (res.success) {
      sfx.bossVulnerable();
    } else if (res.failed) {
      sfx.puzzleFail();
      this.scene.cameras.main.shake(220, 0.012);
      if (res.punishDamage > 0) this.lastOnDamage(res.punishDamage);
    }
    this.currentPattern = 'IDLE';
    this.patternTimerMs = 1200;
  }

  isCarryingStone(): boolean {
    return this.finalArena.isCarryingStone(this.state);
  }

  throwStone(fromX: number, fromY: number, angle: number): void {
    if (this.state) this.finalArena.throwStone(this.state, fromX, fromY, angle);
  }

  /** Tecla E en la arena final (agarrar piedras). Devuelve true si la consumió. */
  handleInteract(px: number, py: number, onToast: (m: string) => void): boolean {
    if (!this.state || !this.isFinalMinigameActive()) return false;
    return this.finalArena.handleInteract(this.state, px, py, this.arenaCallbacks(onToast));
  }

  /** Depuración [F8]: fuerza el siguiente bloqueo (o resuelve el minijuego activo). */
  debugForceNextLock(onToast: (m: string) => void, onBossDefeated: () => void): void {
    const st = this.state;
    if (!st || !this.sprite || st.phase === 'DEFEATED') return;
    if (st.phase === 'SHIELDED_MINIGAME') {
      this.clearMinigameVisuals();
      this.finalArena.clear();
      this.arenaGfx?.clear();
      enterBossVulnerable(st);
      onToast('🛠️ [F8] Minijuego resuelto (depuración).');
      return;
    }
    st.phase = 'COMBAT';
    const next = st.triggeredThresholds.findIndex((t) => !t);
    if (next === -1) {
      this.damageBossDirect(st.hp, onToast, onBossDefeated);
      return;
    }
    const target = Math.round(st.maxHp * st.thresholds[next]);
    const amount = Math.max(1, st.hp - target + 1);
    this.damageBossDirect(amount, onToast, onBossDefeated);
    onToast(`🛠️ [F8] Forzado el bloqueo ${next + 1}/${st.thresholds.length}.`);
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

    // 0. Minijuegos del jefe final (tótems y sello central)
    if (this.isFinalMinigameActive()) {
      const used = this.finalArena.handleSwordHit(this.state, slashCenterX, slashCenterY, radius, this.arenaCallbacks(onToast));
      if (!used && !this.hitThisPlayerSwing) {
        const distBoss = Phaser.Math.Distance.Between(slashCenterX, slashCenterY, this.sprite.x, this.sprite.y);
        if (distBoss <= radius + 34) {
          this.hitThisPlayerSwing = true;
          sfx.puzzleStepOk();
          onToast('🛡️ El Amaru está sellado: resuelve el minijuego para dañarlo.');
        }
      }
      return;
    }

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
        this.damageBossDirect(playerDamage, onToast, onBossDefeated, true);
      }
    }
  }

  /** ¿El punto (x,y) con radio r toca el cuerpo del jefe? (para habilidades y bombas) */
  bossOverlaps(x: number, y: number, r: number): boolean {
    if (!this.state || !this.sprite || this.state.phase === 'DEFEATED') return false;
    return Phaser.Math.Distance.Between(x, y, this.sprite.x, this.sprite.y) <= r + 34;
  }

  /**
   * Daño directo al jefe (espada, habilidades, bombas). Respeta escudos de bloqueo y umbrales.
   * Devuelve true si el daño se aplicó.
   */
  damageBossDirect(
    amount: number,
    onToast: (msg: string) => void,
    onBossDefeated: () => void,
    announceShield = false
  ): boolean {
    if (!this.state || !this.sprite || this.state.phase === 'DEFEATED') return false;
    this.hitToast = onToast;
    this.hitDefeated = onBossDefeated;
    this.hitLanded = false;
    applyHit(this.damageable, this.state, {
      amount,
      sourceTeam: 'jugador',
      tags: announceShield ? SWORD_TAGS : undefined
    });
    return this.hitLanded;
  }

  // v0.8.8: el jefe como objetivo del pipeline de daño. El escudo de bloqueo y la fase
  // vulnerable son modificadores; los umbrales los resuelve applyBossHpLoss.
  private hitToast: (msg: string) => void = () => {};
  private hitDefeated: () => void = () => {};
  private hitLanded = false;
  private readonly damageable: Damageable<BossState> = {
    team: 'hostil',
    modifiers: (st, _intent, out) => {
      if (st.phase === 'DEFEATED') out.push({ kind: 'inmune', id: 'derrotado' });
      else if (st.phase === 'SHIELDED_MINIGAME') out.push({ kind: 'escudado', id: 'escudo-de-bloqueo' });
      else if (st.phase === 'VULNERABLE') {
        out.push({ kind: 'multiplicador', id: 'vulnerable', value: st.vulnerableDamageMultiplier });
      }
    },
    receive: (st, result, intent) => this.receiveHit(st, result.finalAmount, intent.tags?.includes('espada') ?? false)
  };

  private receiveHit(st: BossState, amount: number, announceShield: boolean): void {
    const onToast = this.hitToast;
    const onBossDefeated = this.hitDefeated;
    if (st.phase === 'SHIELDED_MINIGAME' || !this.sprite) {
      if (announceShield) {
        sfx.puzzleStepOk();
        onToast('🛡️ ¡El Jefe tiene Escudo de Bloqueo! Completa el minijuego para dañarlo.');
      }
      return;
    }
    const dmgRes = applyBossHpLoss(st, amount);
    this.hitLanded = true;

    sfx.enemyHit();
    this.sprite.setTintFill(0xffffff);
    this.scene.time.delayedCall(75, () => {
      if (this.sprite?.active) this.sprite.clearTint();
    });

    const isVuln = st.phase === 'VULNERABLE';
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

    this.hazards = [];
    this.pressureMs = 2500;
    if (this.isFinalMinigameActive()) {
      this.finalArena.ensureBuilt(this.state);
      onToast(`🐍 ¡SELLO DEL AMARU! Lee la consigna y repasa la Hoja Única del Códice [TAB].`);
      return;
    }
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
    this.lastOnDamage = onDamagePlayer;
    this.lastOnToast = onToast;

    this.arenaGfx?.clear();
    this.shieldGfx?.clear();

    const timerRes = stepBossTimers(this.state, deltaMs);
    if (timerRes.orbTimeoutHealed > 0) {
      this.clearMinigameVisuals();
      sfx.puzzleFail();
      onToast(`⏱️ Tiempo agotado: ${this.profile.name} se curó +${timerRes.orbTimeoutHealed} HP.`);
    } else if (timerRes.finalTimeoutHealed > 0) {
      this.onFinalResolved({ success: false, failed: true, healed: timerRes.finalTimeoutHealed, punishDamage: 0 }, onToast);
      onToast(`⏱️ Se acabó el tiempo del sello: el Amaru se curó +${timerRes.finalTimeoutHealed} HP.`);
    } else if (timerRes.vulnerableEnded) {
      onToast(`${this.profile.name} recuperó la postura.`);
    }

    this.updateHazards(deltaMs, playerX, playerY, onDamagePlayer);

    if (this.state.phase === 'SHIELDED_MINIGAME' && this.isFinalMinigameActive()) {
      this.shieldGfx?.lineStyle(5, 0x84cc16, 0.9);
      this.shieldGfx?.strokeCircle(this.sprite.x, this.sprite.y, 54 + Math.sin(this.scene.time.now * 0.01) * 4);
      (this.sprite.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
      this.finalArena.update(
        this.state,
        deltaMs,
        playerX,
        playerY,
        this.sprite.x,
        this.sprite.y,
        this.arenaCallbacks(onToast)
      );
      this.applyMinigamePressure(deltaMs, playerX, playerY);
    } else if (this.state.phase === 'SHIELDED_MINIGAME') {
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

  // ============================== ZONAS DE PELIGRO (Amaru) ==============================
  private addCircleHazard(x: number, y: number, r: number, delayMs: number, damage: number, lingerMs = 0, color = 0xef4444): void {
    this.hazards.push({ shape: 'circle', x, y, r, w: 0, h: 0, delayMs, lingerMs, damage, detonated: false, color });
  }

  private addRectHazard(x: number, y: number, w: number, h: number, delayMs: number, damage: number): void {
    this.hazards.push({ shape: 'rect', x, y, r: 0, w, h, delayMs, lingerMs: 0, damage, detonated: false, color: 0xf97316 });
  }

  private updateHazards(deltaMs: number, px: number, py: number, onDamagePlayer: (n: number) => void): void {
    const g = this.hazardGfx;
    g?.clear();
    for (const z of this.hazards) { // v0.6.0: sin copia (las bajas usan filter)
      const inside =
        z.shape === 'circle'
          ? Phaser.Math.Distance.Between(px, py, z.x, z.y) <= z.r
          : px >= z.x && px <= z.x + z.w && py >= z.y && py <= z.y + z.h;
      if (!z.detonated) {
        z.delayMs -= deltaMs;
        const pulse = 0.18 + 0.12 * Math.sin(this.scene.time.now * 0.02);
        g?.fillStyle(z.color, pulse);
        g?.lineStyle(2, z.color, 0.9);
        if (z.shape === 'circle') {
          g?.fillCircle(z.x, z.y, z.r);
          g?.strokeCircle(z.x, z.y, z.r);
        } else {
          g?.fillRect(z.x, z.y, z.w, z.h);
          g?.strokeRect(z.x, z.y, z.w, z.h);
        }
        if (z.delayMs <= 0) {
          z.detonated = true;
          if (z.lingerMs <= 0) {
            this.scene.cameras.main.shake(90, 0.006);
            const cx = z.shape === 'circle' ? z.x : z.x + z.w / 2;
            const cy = z.shape === 'circle' ? z.y : z.y + z.h / 2;
            const boom = this.scene.add.circle(cx, cy, 12, z.color, 0.7).setDepth(12);
            this.scene.tweens.add({ targets: boom, scale: 3, alpha: 0, duration: 200, onComplete: () => boom.destroy() });
            if (inside) onDamagePlayer(z.damage);
            this.hazards = this.hazards.filter((h) => h !== z);
          }
        }
      } else {
        // Estela persistente: daña al pisarla
        z.lingerMs -= deltaMs;
        g?.fillStyle(0xf97316, 0.42);
        g?.fillCircle(z.x, z.y, z.r);
        if (inside) onDamagePlayer(z.damage);
        if (z.lingerMs <= 0) this.hazards = this.hazards.filter((h) => h !== z);
      }
    }
  }

  private randomArenaPoint(margin = 60): { x: number; y: number } {
    return {
      x: Phaser.Math.Between(ROOM_INNER_X + margin, ROOM_INNER_X + ROOM_INNER_W - margin),
      y: Phaser.Math.Between(ROOM_INNER_Y + margin, ROOM_INNER_Y + ROOM_INNER_H - margin)
    };
  }

  private spawnImpactMarks(px: number, py: number, count: number, delayMs = 950): void {
    this.addCircleHazard(px, py, 62, delayMs, 18);
    for (let i = 1; i < count; i++) {
      const p = this.randomArenaPoint();
      this.addCircleHazard(p.x, p.y, 62, delayMs + i * 120, 18);
    }
    sfx.bossShieldLock();
  }

  /** "Bajo fuego": presión ligera mientras el jugador resuelve un minijuego final. */
  private applyMinigamePressure(deltaMs: number, px: number, py: number): void {
    if (!this.sprite || !this.state?.activeMinigame) return;
    const mg = this.state.activeMinigame;
    this.pressureMs -= deltaMs;
    if (this.pressureMs > 0) return;
    if (mg.kind === 'FINAL_STONE' && mg.stage === 'SURVIVE') {
      // Frenesí: marcas sobre el jugador y ráfagas radiales
      this.pressureMs = 1100;
      this.spawnImpactMarks(px, py, 2, 800);
      this.spiralOffsetRad += 0.4;
      for (let i = 0; i < 10; i++) {
        this.fireBullet(this.sprite.x, this.sprite.y, this.spiralOffsetRad + (i * Math.PI * 2) / 10, 190);
      }
      sfx.bossShot();
    } else if (mg.kind === 'FINAL_TOTEMS' || mg.kind === 'FINAL_POLARITY') {
      this.pressureMs = 2600;
      this.spawnImpactMarks(px, py, 1, 1100);
    } else if (mg.kind === 'FINAL_QUADRANTS' || mg.kind === 'FINAL_ORBS_PILLARS') {
      this.pressureMs = 2200;
      for (let i = 0; i < 6; i++) {
        this.fireBullet(this.sprite.x, this.sprite.y, (i * Math.PI * 2) / 6 + Math.random(), 150);
      }
      sfx.bossShot();
    } else {
      this.pressureMs = 2000;
    }
  }

  /** Patrones propios del Amaru. Devuelve true si gestionó el patrón actual. */
  private updateAmaruPattern(
    deltaMs: number,
    playerX: number,
    playerY: number,
    onDamagePlayer: (amount: number) => void
  ): boolean {
    if (!this.sprite || !this.state || !this.arenaGfx) return false;
    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    const p = this.currentPattern;

    if (p === 'IMPACT_MARKS') {
      body.setVelocity(0, 0);
      if (this.patternTimerMs <= 0) {
        this.spawnImpactMarks(playerX, playerY, 3 + this.subStepCount);
        this.subStepCount++;
        if (this.subStepCount >= 2) {
          this.currentPattern = 'IDLE';
          this.patternTimerMs = 1300;
        } else {
          this.patternTimerMs = 900;
        }
      }
      return true;
    }

    if (p === 'QUADRANT_SWEEP') {
      body.setVelocity(0, 0);
      if (this.patternTimerMs <= 0) {
        const halfW = ROOM_INNER_W / 2;
        const halfH = ROOM_INNER_H / 2;
        const leftSide = playerX < ROOM_CENTER_X;
        const topSide = playerY < ROOM_CENTER_Y;
        // Barre la mitad donde está el jugador (horizontal o vertical alternando)
        if (this.subStepCount % 2 === 0) {
          this.addRectHazard(leftSide ? ROOM_INNER_X : ROOM_INNER_X + halfW, ROOM_INNER_Y, halfW, ROOM_INNER_H, 1100, 20);
        } else {
          this.addRectHazard(ROOM_INNER_X, topSide ? ROOM_INNER_Y : ROOM_INNER_Y + halfH, ROOM_INNER_W, halfH, 1100, 20);
        }
        sfx.bossShieldLock();
        this.subStepCount++;
        if (this.subStepCount >= 2) {
          this.currentPattern = 'IDLE';
          this.patternTimerMs = 1700;
        } else {
          this.patternTimerMs = 1300;
        }
      }
      return true;
    }

    if (p === 'TRAIL_DASH') {
      if (!this.dashActive) {
        body.setVelocity(0, 0);
        this.arenaGfx.lineStyle(8, 0xf97316, 0.5);
        this.arenaGfx.lineBetween(this.sprite.x, this.sprite.y, this.sprite.x + this.dashDirX * 420, this.sprite.y + this.dashDirY * 420);
        if (this.patternTimerMs <= 0) {
          this.dashActive = true;
          this.patternTimerMs = 420;
          sfx.dash();
        }
      } else {
        body.setVelocity(this.dashDirX * 560, this.dashDirY * 560);
        if (Math.random() < 0.5) this.addCircleHazard(this.sprite.x, this.sprite.y + 20, 26, 0, 8, 2600, 0xf97316);
        if (Phaser.Math.Distance.Between(this.sprite.x, this.sprite.y, playerX, playerY) < 56) onDamagePlayer(18);
        if (this.patternTimerMs <= 0) {
          body.setVelocity(0, 0);
          this.dashActive = false;
          this.subStepCount++;
          if (this.subStepCount < 2) {
            const a = Phaser.Math.Angle.Between(this.sprite.x, this.sprite.y, playerX, playerY);
            this.dashDirX = Math.cos(a);
            this.dashDirY = Math.sin(a);
            this.patternTimerMs = 420;
          } else {
            this.currentPattern = 'IDLE';
            this.patternTimerMs = 1200;
          }
        }
      }
      return true;
    }

    if (p === 'SPIRAL') {
      body.setVelocity(0, 0);
      if (this.patternTimerMs <= 0) {
        this.spiralOffsetRad += 0.28;
        for (let arm = 0; arm < 4; arm++) {
          this.fireBullet(this.sprite.x, this.sprite.y, this.spiralOffsetRad + (arm * Math.PI) / 2, this.profile.bulletSpeed);
        }
        sfx.bossShot();
        this.subStepCount++;
        if (this.subStepCount >= 14) {
          this.currentPattern = 'IDLE';
          this.patternTimerMs = 1100;
        } else {
          this.patternTimerMs = 120;
        }
      }
      return true;
    }

    if (p === 'FRENZY') {
      const a = Phaser.Math.Angle.Between(this.sprite.x, this.sprite.y, playerX, playerY);
      body.setVelocity(Math.cos(a) * 70, Math.sin(a) * 70);
      if (this.patternTimerMs <= 0) {
        if (this.subStepCount % 2 === 0) {
          this.spawnImpactMarks(playerX, playerY, 3, 800);
        } else {
          for (let i = -2; i <= 2; i++) this.fireBullet(this.sprite.x, this.sprite.y, a + i * 0.18, this.profile.bulletSpeed + 60);
          sfx.bossShot();
        }
        this.subStepCount++;
        if (this.subStepCount >= 5) {
          this.currentPattern = 'IDLE';
          this.patternTimerMs = 1300;
        } else {
          this.patternTimerMs = 650;
        }
      }
      return true;
    }
    return false;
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
        const order: BossAttackPattern[] = this.profile.isFinal
          ? AMARU_PATTERNS[Math.min(AMARU_PATTERNS.length - 1, brokenLockCount(this.state))]
          : ['RADIAL_HELL', 'DASH', 'FAN_5', 'MELEE_SLASH'];
        this.currentPattern = order[this.patternCycleIdx % order.length];
        this.patternCycleIdx++;
        this.subStepCount = 0;

        if (this.currentPattern === 'TRAIL_DASH') {
          this.dashActive = false;
          const a = Phaser.Math.Angle.Between(this.sprite.x, this.sprite.y, playerX, playerY);
          this.dashDirX = Math.cos(a);
          this.dashDirY = Math.sin(a);
          this.patternTimerMs = 650;
        } else if (
          this.currentPattern === 'IMPACT_MARKS' ||
          this.currentPattern === 'QUADRANT_SWEEP' ||
          this.currentPattern === 'SPIRAL' ||
          this.currentPattern === 'FRENZY'
        ) {
          this.patternTimerMs = 300;
        } else if (this.currentPattern === 'RADIAL_HELL') {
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

    if (this.updateAmaruPattern(deltaMs, playerX, playerY, onDamagePlayer)) return;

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
