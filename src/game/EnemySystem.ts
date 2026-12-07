import Phaser from 'phaser';
import type { EnemyKind } from '../data/roomTemplates';
import type { BushRuntimeState } from '../rules/dungeonGenerator';
import { bushAboutToSpawn, clearBushes, depleteBushes, hasPendingThreat, setBushes, stepBushes } from '../sim/room/bushes';
import { STATUS_TAG } from '../rules/status';
import {
  clearEnemies,
  enemiesInSwing,
  damageEnemy as simDamageEnemy,
  destroyEnemyBulletsInCircle,
  killEnemy,
  pullEnemyTowards as simPullEnemyTowards,
  setEnemyVelocity,
  setRoomGeometry,
  spawnEnemy as simSpawnEnemy,
  stepEnemies,
  stunEnemy as simStunEnemy,
  type Bounds,
  type EnemyTarget,
  type Rect,
  type SimEnemyBullet,
  type SimEvent,
  type SimFrame,
  type SimWorld
} from '../sim';
import { ENEMY_DEFS } from './enemies';
import type { ActiveEnemy, EnemyLook, EnemyStrikeFn } from './enemies/types';
import { tileToWorld } from './roomGeometry';
import { sfx } from './soundFx';

// v0.8.0: los tipos viven en ./enemies; se re-exportan para no romper los imports existentes.
export type { ActiveEnemy, EnemyStrikeFn } from './enemies/types';

interface BushVisual {
  state: BushRuntimeState;
  sprite: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
}

/** Lo que se dibuja de un enemigo. */
interface EnemyView {
  enemy: ActiveEnemy;
  sprite: Phaser.GameObjects.Image;
  hpBar: Phaser.GameObjects.Graphics;
  /** Vida con la que se dibujó la barra (solo se redibuja si cambia). */
  hpBarDrawnHp?: number;
  /** Hasta cuándo dura el destello blanco del golpe (reloj de la escena). */
  flashUntil: number;
  /** Último tinte aplicado (-1 sin tinte, -2 destello), para no repetir llamadas. */
  tintKey: number;
}

/** Hitbox del jugador para las balas enemigas. */
export type PlayerHitboxFn = () => { x: number; y: number; r: number; dodging: boolean };

const HIT_FLASH_MS = 80;
const STUN_TINT = 0x93c5fd;

/**
 * v0.11.1: VISTA de los enemigos. El estado, la IA, la física, el daño y las balas enemigas
 * viven en la simulación (`src/sim/enemySim.ts`, dentro del `SimWorld`). Este sistema:
 * - da los pasos fijos del cuadro (`SimFrame`, el reloj es de la escena) e interpola el dibujo;
 * - dibuja sprites, barras de vida, tintes, destellos y balas;
 * - convierte los eventos de la simulación en sonido, cámara y callbacks del juego;
 * - maneja los arbustos que generan enemigos (pasan a la simulación con las salas, v0.11.4).
 */
export class EnemySystem {
  private scene: Phaser.Scene;
  private world: SimWorld;
  /** Pasos de este cuadro (los decide la escena, v0.11.2). */
  private readonly frame: SimFrame;
  private views = new Map<number, EnemyView>();
  private bulletViews = new Map<number, Phaser.GameObjects.Image>();
  private freeBulletImages: Phaser.GameObjects.Image[] = [];
  private bushes: BushVisual[] = [];
  /** Callback al morir un enemigo (XP, oro, orbes de maná). Lo asigna PlayScene. */
  public onEnemyKilled: ((enemy: ActiveEnemy) => void) | null = null;
  /** Bala enemiga que alcanzó al jugador. Lo asigna PlayScene. */
  public onBulletHitPlayer: EnemyStrikeFn | null = null;
  /** Hitbox del jugador para las balas. Lo asigna PlayScene. */
  public playerHitbox: PlayerHitboxFn | null = null;
  /** Eventos que no son de enemigos (los maneja la escena). */
  public onOtherEvent: ((ev: SimEvent) => void) | null = null;
  private strikeFn: EnemyStrikeFn | null = null;
  private readonly target: EnemyTarget = { x: 0, y: 0, hitR: 13, dodging: false };
  private readonly look: EnemyLook = { texture: '', tint: null };

  constructor(scene: Phaser.Scene, world: SimWorld, frame: SimFrame) {
    this.scene = scene;
    this.world = world;
    this.frame = frame;
  }

  /** Enemigos vivos (estado de la simulación). Se reemplaza al morir uno: es seguro recorrerlo. */
  get activeEnemies(): readonly ActiveEnemy[] {
    return this.world.enemies;
  }

  /** Cambia de partida (nuevo piso o nueva run). */
  setWorld(world: SimWorld): void {
    this.clearAll();
    this.world = world;
  }

  /** Geometría de la sala activa para la física de la simulación. */
  setRoomGeometry(bounds: Bounds, solids: Rect[]): void {
    setRoomGeometry(this.world, bounds, solids);
  }

  clearAll(): void {
    clearEnemies(this.world);
    this.world.events.length = 0;
    for (const v of this.views.values()) {
      v.hpBar.destroy();
      v.sprite.destroy();
    }
    this.views.clear();
    for (const img of this.bulletViews.values()) this.releaseBulletImage(img);
    this.bulletViews.clear();

    for (const bv of this.bushes) {
      bv.sprite.destroy();
      bv.label.destroy();
    }
    this.bushes = [];
    clearBushes(this.world);
  }

  /** v0.11.4: los arbustos sueltan criaturillas en la simulación (`sim/room/bushes.ts`); aquí se dibujan. */
  setupBushes(bushStates: BushRuntimeState[], roomAlreadyCleared: boolean): void {
    setBushes(this.world, bushStates, roomAlreadyCleared);
    for (const b of bushStates) {
      const pos = tileToWorld(b.col, b.row);
      const tex = b.depleted ? 'bush_dead' : 'bush_alive';
      const sprite = this.scene.add.image(pos.x, pos.y, tex).setDepth(4);
      const remaining = Math.max(0, b.maxSpawns - b.spawnedCount);
      const label = this.scene.add
        .text(
          pos.x,
          pos.y + 26,
          b.depleted ? 'Arbusto seco (0)' : `Arbusto (${remaining}/${b.maxSpawns})`,
          {
            fontFamily: 'Segoe UI, sans-serif',
            fontSize: '11px',
            fontStyle: 'bold',
            color: b.depleted ? '#9ca3af' : '#86efac',
            backgroundColor: '#0f172acc',
            padding: { x: 4, y: 1 }
          }
        )
        .setOrigin(0.5)
        .setDepth(5);

      this.bushes.push({ state: b, sprite, label });
    }
  }

  spawnEnemy(x: number, y: number, kind: EnemyKind): ActiveEnemy {
    const enemy = simSpawnEnemy(this.world, x, y, kind);
    this.createView(enemy);
    this.flushEvents();
    return enemy;
  }

  private createView(enemy: ActiveEnemy): EnemyView {
    const def = ENEMY_DEFS[enemy.kind];
    const sprite = this.scene.add.image(enemy.body.x, enemy.body.y, def.textures[0]).setDepth(8);
    const hpBar = this.scene.add.graphics().setDepth(9);
    // Pequeño pop de aparición
    sprite.setScale(0.35);
    this.scene.tweens.add({ targets: sprite, scale: 1, duration: 200, ease: 'Back.Out' });
    const view: EnemyView = { enemy, sprite, hpBar, flashUntil: 0, tintKey: -1 };
    this.views.set(enemy.id, view);
    return view;
  }

  /** Debug: mata a todos los enemigos (dan XP como siempre) y seca los arbustos. */
  debugKillAll(): void {
    depleteBushes(this.world);
    for (const e of [...this.world.enemies]) killEnemy(this.world, e);
    this.flushEvents();
  }

  hasPendingThreat(): boolean {
    return hasPendingThreat(this.world);
  }

  resetSwingFlags(): void {
    for (const e of this.world.enemies) {
      e.hitThisSwing = false;
    }
  }

  /** Golpe del jugador a un enemigo (espada, habilidades, bombas). Devuelve true si lo mató. */
  damageEnemy(enemy: ActiveEnemy, damage: number, fromX: number, fromY: number, knockback: number = 290): boolean {
    const killed = simDamageEnemy(this.world, enemy, damage, fromX, fromY, knockback);
    this.flushEvents();
    return killed;
  }

  /** Aturde (sin moverse ni atacar) durante `ms`. Interrumpe embestidas y telegrafías. */
  stunEnemy(enemy: ActiveEnemy, ms: number): void {
    simStunEnemy(enemy, ms);
  }

  /** Empuja/atrae al enemigo hacia un punto (velocidad instantánea). */
  pullEnemyTowards(enemy: ActiveEnemy, x: number, y: number, speed: number): void {
    simPullEnemyTowards(enemy, x, y, speed);
  }

  setEnemyVelocity(enemy: ActiveEnemy, vx: number, vy: number): void {
    setEnemyVelocity(enemy, vx, vy);
  }

  /** Enemigos que alcanza un tajo de espada (y los marca para no repetirlos en el mismo tajo). */
  enemiesInSwing(x: number, y: number, angle: number, radius: number, arcHalf: number): ActiveEnemy[] {
    return enemiesInSwing(this.world, x, y, angle, radius, arcHalf);
  }

  /** Destruye proyectiles enemigos dentro de un círculo (Tajo Tier III, bombas). Devuelve cuántos. */
  destroyBulletsInCircle(x: number, y: number, r: number): number {
    return destroyEnemyBulletsInCircle(this.world, x, y, r);
  }

  update(deltaMs: number, playerX: number, playerY: number, onStrikePlayer: EnemyStrikeFn): void {
    // 1. Arbustos spawners: solo generan "criaturillas" (melee/ranged)
    // (v0.11.4: los arbustos dan su paso en la simulación; aquí solo tiemblan antes de soltar)
    for (const bv of this.bushes) {
      bv.sprite.setAngle(bushAboutToSpawn(bv.state) ? Math.sin(this.scene.time.now * 0.04) * 6 : 0);
    }

    // 2. Simulación en pasos fijos
    const t = this.target;
    t.x = playerX;
    t.y = playerY;
    const hb = this.playerHitbox?.();
    if (hb) {
      t.hitR = hb.r;
      t.dodging = hb.dodging;
    }
    this.strikeFn = onStrikePlayer;
    for (let i = 0; i < this.frame.steps; i++) {
      stepBushes(this.world, this.world.stepMs);
      stepEnemies(this.world, t, this.world.stepMs);
      this.flushEvents();
    }

    // 3. Dibujo (interpolado entre el paso anterior y el actual)
    this.render(this.frame.alpha);
  }

  /** Convierte los eventos de la simulación en efectos y avisos del juego. */
  /** Reparte los eventos pendientes del mundo (bajas, golpes) a la vista y a la escena. */
  flushEvents(): void {
    const events = this.world.events;
    if (events.length === 0) return;
    this.world.events = [];
    for (const ev of events) {
      if (!this.handleEvent(ev)) this.onOtherEvent?.(ev);
    }
  }

  /** Efectos de un evento de enemigos. false si el evento no es de enemigos. */
  handleEvent(ev: SimEvent): boolean {
    {
      switch (ev.type) {
        case 'enemyHit': {
          sfx.enemyHit();
          const v = this.views.get(ev.id);
          if (v) v.flashUntil = this.scene.time.now + HIT_FLASH_MS;
          break;
        }
        case 'enemyKilled': {
          const burst = this.scene.add.circle(ev.x, ev.y, 16, ENEMY_DEFS[ev.kind].burstColor, 0.8).setDepth(12);
          this.scene.tweens.add({ targets: burst, scale: 2.1, alpha: 0, duration: 220, onComplete: () => burst.destroy() });
          const v = this.views.get(ev.id);
          if (v) {
            this.views.delete(ev.id);
            this.onEnemyKilled?.(v.enemy);
            v.hpBar.destroy();
            v.sprite.destroy();
          }
          break;
        }
        case 'enemyStrike':
          this.strikeFn?.(ev.damage, ev.fromX, ev.fromY);
          break;
        case 'bulletHitPlayer':
          this.onBulletHitPlayer?.(ev.damage, ev.fromX, ev.fromY);
          break;
        case 'enemyCue':
          if (ev.cue === 'howl') sfx.wolfHowl();
          else if (ev.cue === 'caw') sfx.crowCaw();
          else this.scene.cameras.main.shake(70, 0.004);
          break;
        case 'enemySpawned':
          break;
        case 'bushSpawned': {
          const bv = this.bushes.find((b) => b.state.id === ev.bushId);
          if (!bv) break;
          sfx.bushSpawn();
          bv.sprite.setAngle(0);
          const remaining = Math.max(0, bv.state.maxSpawns - bv.state.spawnedCount);
          if (bv.state.depleted) {
            bv.sprite.setTexture('bush_dead');
            bv.label.setText(`Arbusto apagado (0/${bv.state.maxSpawns})`).setColor('#9ca3af');
          } else {
            bv.label.setText(`Arbusto (${remaining}/${bv.state.maxSpawns})`);
          }
          break;
        }
        default:
          return false;
      }
    }
    return true;
  }

  private render(alpha: number): void {
    const now = this.scene.time.now;
    const animFrame = Math.floor(now / 180) % 2;
    const look = this.look;
    for (const e of this.world.enemies) {
      const v = this.views.get(e.id) ?? this.createView(e);
      const x = e.prevX + (e.body.x - e.prevX) * alpha;
      const y = e.prevY + (e.body.y - e.prevY) * alpha;
      const s = v.sprite;
      s.setPosition(x, y);
      s.setFlipX(e.facingLeft);

      // Empujado (sin aturdir): se queda como estaba, igual que antes
      const stunned = e.status.has(STATUS_TAG.stunned);
      if (stunned || !e.status.has(STATUS_TAG.knockback)) {
        ENEMY_DEFS[e.kind].look(e, animFrame, now, look);
        if (s.texture.key !== look.texture) s.setTexture(look.texture);
      }
      const tintKey = now < v.flashUntil ? -2 : stunned ? STUN_TINT : look.tint ?? -1;
      if (tintKey !== v.tintKey) {
        v.tintKey = tintKey;
        if (tintKey === -2) s.setTintFill(0xffffff);
        else if (tintKey === -1) s.clearTint();
        else s.setTint(tintKey);
      }

      // Barra de vida: se dibuja en coordenadas locales solo cuando cambia la vida
      if (e.hp < e.maxHp) {
        if (v.hpBarDrawnHp !== e.hp) {
          v.hpBarDrawnHp = e.hp;
          v.hpBar.clear();
          v.hpBar.fillStyle(0x0f172a, 0.85);
          v.hpBar.fillRect(-18, -28, 36, 5);
          v.hpBar.fillStyle(0xef4444, 1);
          v.hpBar.fillRect(-17, -27, Math.max(0, 34 * (e.hp / e.maxHp)), 3);
        }
        v.hpBar.setPosition(x, y);
      } else if (v.hpBarDrawnHp !== undefined) {
        v.hpBarDrawnHp = undefined;
        v.hpBar.clear();
      }
    }

    // Balas: una imagen por bala viva; las que ya no están vuelven al pozo
    const bullets = this.world.enemyBullets;
    const seen = this.seenBullets;
    seen.clear();
    for (const b of bullets) {
      seen.add(b.id);
      let img = this.bulletViews.get(b.id);
      if (!img) {
        img = this.takeBulletImage(b);
        this.bulletViews.set(b.id, img);
      }
      img.setPosition(b.prevX + (b.body.x - b.prevX) * alpha, b.prevY + (b.body.y - b.prevY) * alpha);
    }
    if (this.bulletViews.size !== seen.size) {
      for (const [id, img] of this.bulletViews) {
        if (seen.has(id)) continue;
        this.bulletViews.delete(id);
        this.releaseBulletImage(img);
      }
    }
  }

  private readonly seenBullets = new Set<number>();

  private takeBulletImage(b: SimEnemyBullet): Phaser.GameObjects.Image {
    const tex = b.look === 'crow' ? 'bullet_crow' : b.look === 'boss' ? 'bullet_boss' : 'bullet_enemy';
    const img = this.freeBulletImages.pop() ?? this.scene.add.image(0, 0, tex).setDepth(10);
    if (b.tint !== undefined) img.setTint(b.tint);
    else img.clearTint();
    return img.setTexture(tex).setDepth(b.look === 'boss' ? 9 : 10).setActive(true).setVisible(true);
  }

  private releaseBulletImage(img: Phaser.GameObjects.Image): void {
    img.setActive(false).setVisible(false);
    this.freeBulletImages.push(img);
  }
}
