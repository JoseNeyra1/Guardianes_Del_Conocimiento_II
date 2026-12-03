import Phaser from 'phaser';
import type { EnemyKind } from '../data/roomTemplates';
import { stepBushSpawner, type BushRuntimeState } from '../rules/dungeonGenerator';
import {
  ROOM_INNER_H,
  ROOM_INNER_W,
  ROOM_INNER_X,
  ROOM_INNER_Y,
  tileToWorld
} from './roomGeometry';
import { sfx } from './soundFx';

const ENEMY_WALL_PAD = 22;
const ENEMY_MIN_X = ROOM_INNER_X + ENEMY_WALL_PAD;
const ENEMY_MAX_X = ROOM_INNER_X + ROOM_INNER_W - ENEMY_WALL_PAD;
const ENEMY_MIN_Y = ROOM_INNER_Y + ENEMY_WALL_PAD;
const ENEMY_MAX_Y = ROOM_INNER_Y + ROOM_INNER_H - ENEMY_WALL_PAD;

export interface ActiveEnemy {
  sprite: Phaser.Physics.Arcade.Sprite;
  kind: EnemyKind;
  hp: number;
  maxHp: number;
  attackCooldownMs: number;
  windupMs: number;
  lungeDirX: number;
  lungeDirY: number;
  lungeActiveMs: number;
  knockbackMs: number;
  hitThisSwing: boolean;
  hpBar: Phaser.GameObjects.Graphics;
}

interface BushVisual {
  state: BushRuntimeState;
  sprite: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
}

export class EnemySystem {
  private scene: Phaser.Scene;
  public enemiesGroup: Phaser.Physics.Arcade.Group;
  public bulletsGroup: Phaser.Physics.Arcade.Group;
  public activeEnemies: ActiveEnemy[] = [];
  private bushes: BushVisual[] = [];

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.enemiesGroup = scene.physics.add.group({
      collideWorldBounds: true
    });
    this.bulletsGroup = scene.physics.add.group({
      defaultKey: 'bullet_enemy',
      maxSize: 60
    });
  }

  clearAll(): void {
    for (const e of this.activeEnemies) {
      e.hpBar.destroy();
      e.sprite.destroy();
    }
    this.activeEnemies = [];
    this.enemiesGroup.clear(true, true);

    for (const b of this.bulletsGroup.getChildren() as Phaser.Physics.Arcade.Sprite[]) {
      b.disableBody(true, true);
    }

    for (const bv of this.bushes) {
      bv.sprite.destroy();
      bv.label.destroy();
    }
    this.bushes = [];
  }

  setupBushes(bushStates: BushRuntimeState[], roomAlreadyCleared: boolean): void {
    for (const b of bushStates) {
      if (roomAlreadyCleared) {
        b.depleted = true;
      }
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
    const safeX = Phaser.Math.Clamp(x, ENEMY_MIN_X, ENEMY_MAX_X);
    const safeY = Phaser.Math.Clamp(y, ENEMY_MIN_Y, ENEMY_MAX_Y);
    const tex = kind === 'melee' ? 'enemy_melee' : 'enemy_ranged';
    const sprite = this.scene.physics.add.sprite(safeX, safeY, tex);
    sprite.setDepth(8);
    this.enemiesGroup.add(sprite);

    // Configurar colisión circular y límites estrictos DESPUÉS de añadir al grupo físico
    sprite.setCircle(15, 7, 7);
    const body = sprite.body as Phaser.Physics.Arcade.Body;
    body.setBoundsRectangle(
      new Phaser.Geom.Rectangle(ROOM_INNER_X + 6, ROOM_INNER_Y + 6, ROOM_INNER_W - 12, ROOM_INNER_H - 12)
    );
    body.setCollideWorldBounds(true);

    const maxHp = kind === 'melee' ? 68 : 52;
    const hpBar = this.scene.add.graphics().setDepth(9);

    const enemy: ActiveEnemy = {
      sprite,
      kind,
      hp: maxHp,
      maxHp,
      attackCooldownMs: Phaser.Math.Between(600, 1200),
      windupMs: 0,
      lungeDirX: 0,
      lungeDirY: 0,
      lungeActiveMs: 0,
      knockbackMs: 0,
      hitThisSwing: false,
      hpBar
    };

    // Pequeño pop de aparición
    sprite.setScale(0.35);
    this.scene.tweens.add({
      targets: sprite,
      scale: 1,
      duration: 200,
      ease: 'Back.Out'
    });

    this.activeEnemies.push(enemy);
    return enemy;
  }

  hasPendingThreat(): boolean {
    if (this.activeEnemies.length > 0) return true;
    return this.bushes.some((b) => !b.state.depleted);
  }

  resetSwingFlags(): void {
    for (const e of this.activeEnemies) {
      e.hitThisSwing = false;
    }
  }

  damageEnemy(
    enemy: ActiveEnemy,
    damage: number,
    fromX: number,
    fromY: number
  ): boolean {
    enemy.hp -= damage;
    sfx.enemyHit();

    // Flash blanco + knockback estilo Hades
    enemy.sprite.setTintFill(0xffffff);
    this.scene.time.delayedCall(80, () => {
      if (enemy.sprite.active) enemy.sprite.clearTint();
    });

    const angle = Phaser.Math.Angle.Between(fromX, fromY, enemy.sprite.x, enemy.sprite.y);
    const body = enemy.sprite.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(Math.cos(angle) * 290, Math.sin(angle) * 290);
    enemy.knockbackMs = 150;
    enemy.windupMs = 0;

    if (enemy.hp <= 0) {
      this.killEnemy(enemy);
      return true;
    }
    return false;
  }

  private killEnemy(enemy: ActiveEnemy): void {
    const burst = this.scene.add
      .circle(enemy.sprite.x, enemy.sprite.y, 16, enemy.kind === 'melee' ? 0xf87171 : 0xc084fc, 0.8)
      .setDepth(12);
    this.scene.tweens.add({
      targets: burst,
      scale: 2.1,
      alpha: 0,
      duration: 220,
      onComplete: () => burst.destroy()
    });

    enemy.hpBar.destroy();
    enemy.sprite.destroy();
    this.activeEnemies = this.activeEnemies.filter((item) => item !== enemy);
  }

  fireEnemyProjectile(fromX: number, fromY: number, targetX: number, targetY: number): void {
    const bullet = this.bulletsGroup.get(fromX, fromY, 'bullet_enemy') as Phaser.Physics.Arcade.Sprite | null;
    if (!bullet) return;
    bullet.enableBody(true, fromX, fromY, true, true);
    bullet.setDepth(10);
    bullet.setCircle(7, 3, 3);
    const body = bullet.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    const angle = Phaser.Math.Angle.Between(fromX, fromY, targetX, targetY);
    const speed = 255;
    body.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed);
  }

  update(deltaMs: number, playerX: number, playerY: number, onMeleeStrikePlayer: () => void): void {
    // 1. Actualizar arbustos spawners (con límite de bichos: ej. tras spawnear 3 se apaga)
    for (const bv of this.bushes) {
      if (!bv.state.depleted) {
        // Temblor sutil cuando está a punto de spawnear
        if (bv.state.elapsedMs > bv.state.intervalMs - 650) {
          bv.sprite.setAngle(Math.sin(this.scene.time.now * 0.04) * 6);
        } else {
          bv.sprite.setAngle(0);
        }

        const shouldSpawn = stepBushSpawner(bv.state, deltaMs);
        if (shouldSpawn) {
          bv.sprite.setAngle(0);
          const pos = tileToWorld(bv.state.col, bv.state.row);
          const jitterX = Phaser.Math.Between(-18, 18);
          const jitterY = Phaser.Math.Between(-18, 18);
          this.spawnEnemy(pos.x + jitterX, pos.y + jitterY, bv.state.spawnKind);
          sfx.bushSpawn();

          const remaining = Math.max(0, bv.state.maxSpawns - bv.state.spawnedCount);
          if (bv.state.depleted) {
            bv.sprite.setTexture('bush_dead');
            bv.label.setText('Arbusto apagado (0/3)').setColor('#9ca3af');
          } else {
            bv.label.setText(`Arbusto (${remaining}/${bv.state.maxSpawns})`);
          }
        }
      }
    }

    // 2. Actualizar IA de enemigos (Melee y Proyectiles) con animación Pixel Art 2-frames
    const animFrame = Math.floor(this.scene.time.now / 180) % 2;
    for (const e of this.activeEnemies) {
      const body = e.sprite.body as Phaser.Physics.Arcade.Body;
      const dist = Phaser.Math.Distance.Between(e.sprite.x, e.sprite.y, playerX, playerY);
      const angleToPlayer = Phaser.Math.Angle.Between(e.sprite.x, e.sprite.y, playerX, playerY);
      e.sprite.setFlipX(playerX < e.sprite.x);

      if (e.knockbackMs > 0) {
        e.knockbackMs -= deltaMs;
      } else if (e.kind === 'melee') {
        e.sprite.setTexture(animFrame === 0 ? 'enemy_melee' : 'enemy_melee_walk');
        if (e.lungeActiveMs > 0) {
          e.lungeActiveMs -= deltaMs;
          body.setVelocity(e.lungeDirX * 340, e.lungeDirY * 340);
          if (dist < 34) {
            onMeleeStrikePlayer();
            e.lungeActiveMs = 0;
          }
        } else if (e.windupMs > 0) {
          e.windupMs -= deltaMs;
          body.setVelocity(0, 0);
          e.sprite.setTint(0xfca5a5);
          if (e.windupMs <= 0) {
            e.sprite.clearTint();
            e.lungeDirX = Math.cos(angleToPlayer);
            e.lungeDirY = Math.sin(angleToPlayer);
            e.lungeActiveMs = 210;
            e.attackCooldownMs = 1150;
          }
        } else {
          e.attackCooldownMs -= deltaMs;
          if (dist < 88 && e.attackCooldownMs <= 0) {
            e.windupMs = 280;
          } else {
            const chaseSpeed = 128;
            body.setVelocity(Math.cos(angleToPlayer) * chaseSpeed, Math.sin(angleToPlayer) * chaseSpeed);
          }
        }
      } else {
        // RANGED: mantiene distancia óptima (160..265 px) sin arrinconarse fuera de los muros
        e.sprite.setTexture(animFrame === 0 ? 'enemy_ranged' : 'enemy_ranged_walk');
        e.attackCooldownMs -= deltaMs;
        if (e.windupMs > 0) {
          e.windupMs -= deltaMs;
          body.setVelocity(0, 0);
          e.sprite.setTint(0xf0abfc);
          if (e.windupMs <= 0) {
            e.sprite.clearTint();
            this.fireEnemyProjectile(e.sprite.x, e.sprite.y, playerX, playerY);
            e.attackCooldownMs = 1650;
          }
        } else {
          const idealMin = 165;
          const idealMax = 265;
          let vx = 0;
          let vy = 0;
          if (dist < idealMin) {
            // Se aleja del jugador; si toca pared, desliza lateralmente en vez de empujar el muro
            vx = -Math.cos(angleToPlayer) * 105;
            vy = -Math.sin(angleToPlayer) * 105;
            const nearHorizWall =
              (e.sprite.x <= ENEMY_MIN_X + 6 && vx < 0) ||
              (e.sprite.x >= ENEMY_MAX_X - 6 && vx > 0);
            const nearVertWall =
              (e.sprite.y <= ENEMY_MIN_Y + 6 && vy < 0) ||
              (e.sprite.y >= ENEMY_MAX_Y - 6 && vy > 0);
            if (nearHorizWall || nearVertWall) {
              const perp = angleToPlayer + Math.PI / 2;
              vx = Math.cos(perp) * 95;
              vy = Math.sin(perp) * 95;
            }
          } else if (dist > idealMax) {
            vx = Math.cos(angleToPlayer) * 105;
            vy = Math.sin(angleToPlayer) * 105;
          } else {
            const perp = angleToPlayer + Math.PI / 2;
            vx = Math.cos(perp) * 65;
            vy = Math.sin(perp) * 65;
          }
          body.setVelocity(vx, vy);

          if (e.attackCooldownMs <= 0 && dist < 460) {
            e.windupMs = 340;
          }
        }
      }

      // Garantía dura de confinamiento dentro de las 4 paredes del cuarto
      if (e.sprite.x < ENEMY_MIN_X) {
        e.sprite.x = ENEMY_MIN_X;
        if (body.velocity.x < 0) body.setVelocityX(0);
      } else if (e.sprite.x > ENEMY_MAX_X) {
        e.sprite.x = ENEMY_MAX_X;
        if (body.velocity.x > 0) body.setVelocityX(0);
      }
      if (e.sprite.y < ENEMY_MIN_Y) {
        e.sprite.y = ENEMY_MIN_Y;
        if (body.velocity.y < 0) body.setVelocityY(0);
      } else if (e.sprite.y > ENEMY_MAX_Y) {
        e.sprite.y = ENEMY_MAX_Y;
        if (body.velocity.y > 0) body.setVelocityY(0);
      }

      // Dibujar barra de vida sobre el enemigo
      e.hpBar.clear();
      if (e.hp < e.maxHp) {
        const bx = e.sprite.x - 18;
        const by = e.sprite.y - 28;
        e.hpBar.fillStyle(0x0f172a, 0.85);
        e.hpBar.fillRect(bx, by, 36, 5);
        e.hpBar.fillStyle(0xef4444, 1);
        e.hpBar.fillRect(bx + 1, by + 1, Math.max(0, 34 * (e.hp / e.maxHp)), 3);
      }
    }

    // 3. Reciclar balas fuera de límites
    for (const b of this.bulletsGroup.getChildren() as Phaser.Physics.Arcade.Sprite[]) {
      if (b.active && (b.x < 80 || b.x > 1120 || b.y < 80 || b.y > 700)) {
        b.disableBody(true, true);
      }
    }
  }
}
