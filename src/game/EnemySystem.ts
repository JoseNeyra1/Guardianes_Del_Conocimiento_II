import Phaser from 'phaser';
import { BALANCE } from '../data/balanceConfig';
import type { EnemyKind } from '../data/roomTemplates';
import { stepBushSpawner, type BushRuntimeState } from '../rules/dungeonGenerator';
import { ENEMY_DEFS } from './enemies';
import { enemyBounds } from './enemies/movement';
import type { ActiveEnemy, EnemyFrame, EnemyProjectileOpts, EnemyStrikeFn } from './enemies/types';
import {
  ROOM_BOUNDS,
  tileToWorld
} from './roomGeometry';
import { sfx } from './soundFx';
import { applyHit, type Damageable } from './combat/applyHit';
import { STATUS } from '../data/statusCatalog';
import { STATUS_TAG, StatusSet, statusDamageModifiers } from '../rules/status';

// v0.8.0: los tipos viven en ./enemies; se re-exportan para no romper los imports existentes.
export type { ActiveEnemy, EnemyStrikeFn } from './enemies/types';

interface BushVisual {
  state: BushRuntimeState;
  sprite: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
}

/**
 * Sistema de enemigos: aparición, daño, muerte, balas y arbustos.
 * v0.8.0: la IA y los datos de cada tipo están en `src/game/enemies/` (registro `ENEMY_DEFS`);
 * aquí no hay ningún `kind === '...'`.
 */
export class EnemySystem {
  private scene: Phaser.Scene;
  public enemiesGroup: Phaser.Physics.Arcade.Group;
  public bulletsGroup: Phaser.Physics.Arcade.Group;
  public activeEnemies: ActiveEnemy[] = [];
  private bushes: BushVisual[] = [];
  /** Callback al morir un enemigo (XP, oro, orbes de maná). Lo asigna PlayScene. */
  public onEnemyKilled: ((enemy: ActiveEnemy) => void) | null = null;
  /** Tipos con `prepareFrame` ya llamado en este frame (reutilizado, sin asignar memoria). */
  private readonly preparedKinds = new Set<EnemyKind>();
  /** Objeto del frame reutilizado para todos los enemigos (ver `EnemyFrame`). */
  private readonly frame: EnemyFrame;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.enemiesGroup = scene.physics.add.group({
      collideWorldBounds: true
    });
    this.bulletsGroup = scene.physics.add.group({
      defaultKey: 'bullet_enemy',
      maxSize: 80
    });
    this.frame = {
      body: null as unknown as Phaser.Physics.Arcade.Body,
      dist: 0,
      angleToPlayer: 0,
      animFrame: 0,
      deltaMs: 0,
      now: 0,
      playerX: 0,
      playerY: 0,
      onStrikePlayer: () => {},
      fireProjectile: (x, y, angle, opts) => this.fireEnemyProjectile(x, y, angle, opts)
    };
  }

  clearAll(): void {
    for (const e of this.activeEnemies) {
      e.dead = true;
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
    const def = ENEMY_DEFS[kind];
    const eb = enemyBounds();
    const safeX = Phaser.Math.Clamp(x, eb.minX, eb.maxX);
    const safeY = Phaser.Math.Clamp(y, eb.minY, eb.maxY);
    const sprite = this.scene.physics.add.sprite(safeX, safeY, def.textures[0]);
    sprite.setDepth(8);
    this.enemiesGroup.add(sprite);

    // Configurar colisión circular y límites estrictos DESPUÉS de añadir al grupo físico
    const radius = def.bodyRadius;
    sprite.setCircle(radius, sprite.width / 2 - radius, sprite.height / 2 - radius);
    const body = sprite.body as Phaser.Physics.Arcade.Body;
    body.setBoundsRectangle(
      new Phaser.Geom.Rectangle(ROOM_BOUNDS.x + 6, ROOM_BOUNDS.y + 6, ROOM_BOUNDS.w - 12, ROOM_BOUNDS.h - 12)
    );
    body.setCollideWorldBounds(true);

    const maxHp = BALANCE.enemies[kind].hp;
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
      status: new StatusSet(),
      hitThisSwing: false,
      chargeHitDone: false,
      hpBar
    };
    if (def.createBrain) enemy.brain = def.createBrain(this.activeEnemies);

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

  /** Debug: mata a todos los enemigos (dan XP como siempre) y seca los arbustos. */
  debugKillAll(): void {
    for (const bv of this.bushes) bv.state.depleted = true;
    for (const e of [...this.activeEnemies]) this.killEnemy(e);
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

  /** v0.8.8: los enemigos como objetivo del pipeline de daño. */
  private readonly damageable: Damageable<ActiveEnemy> = {
    team: 'hostil',
    modifiers: (enemy, _intent, out) => {
      statusDamageModifiers(enemy.status, out);
      ENEMY_DEFS[enemy.kind].damageModifiers?.(enemy, out);
    },
    receive: (enemy, result, intent) => this.receiveHit(enemy, result.finalAmount, intent.fromX ?? enemy.sprite.x, intent.fromY ?? enemy.sprite.y, intent.knockback ?? 0)
  };

  /** Golpe del jugador a un enemigo (espada, habilidades, bombas). Devuelve true si lo mató. */
  damageEnemy(
    enemy: ActiveEnemy,
    damage: number,
    fromX: number,
    fromY: number,
    knockback: number = 290
  ): boolean {
    if (enemy.dead) return false;
    applyHit(this.damageable, enemy, { amount: damage, sourceTeam: 'jugador', fromX, fromY, knockback });
    return enemy.hp <= 0; // receiveHit lo mató en este golpe
  }

  private receiveHit(enemy: ActiveEnemy, amount: number, fromX: number, fromY: number, knockback: number): void {
    enemy.hp -= amount;
    sfx.enemyHit();

    // Flash blanco + knockback estilo Hades
    enemy.sprite.setTintFill(0xffffff);
    this.scene.time.delayedCall(80, () => {
      if (enemy.sprite.active) enemy.sprite.clearTint();
    });

    if (knockback > 0 && !ENEMY_DEFS[enemy.kind].ignoresKnockback?.(enemy)) {
      const angle = Phaser.Math.Angle.Between(fromX, fromY, enemy.sprite.x, enemy.sprite.y);
      const body = enemy.sprite.body as Phaser.Physics.Arcade.Body;
      body.setVelocity(Math.cos(angle) * knockback, Math.sin(angle) * knockback);
      enemy.status.add(STATUS.empujado, 150);
      enemy.windupMs = 0;
    }

    if (enemy.hp <= 0) this.killEnemy(enemy);
  }

  /** Aturde (sin moverse ni atacar) durante `ms`. Interrumpe embestidas y telegrafías. */
  stunEnemy(enemy: ActiveEnemy, ms: number): void {
    enemy.status.add(STATUS.aturdido, ms);
    enemy.windupMs = 0;
    enemy.lungeActiveMs = 0;
    ENEMY_DEFS[enemy.kind].onStunned?.(enemy);
    (enemy.sprite.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
  }

  /** Empuja/atrae al enemigo hacia un punto (velocidad instantánea). */
  pullEnemyTowards(enemy: ActiveEnemy, x: number, y: number, speed: number): void {
    const a = Phaser.Math.Angle.Between(enemy.sprite.x, enemy.sprite.y, x, y);
    (enemy.sprite.body as Phaser.Physics.Arcade.Body).setVelocity(Math.cos(a) * speed, Math.sin(a) * speed);
    enemy.status.add(STATUS.empujado, 120);
  }

  private killEnemy(enemy: ActiveEnemy): void {
    const burst = this.scene.add
      .circle(enemy.sprite.x, enemy.sprite.y, 16, ENEMY_DEFS[enemy.kind].burstColor, 0.8)
      .setDepth(12);
    this.scene.tweens.add({
      targets: burst,
      scale: 2.1,
      alpha: 0,
      duration: 220,
      onComplete: () => burst.destroy()
    });

    enemy.dead = true;
    // Copia nueva a propósito: update() recorre el arreglo anterior sin copiarlo cada frame.
    this.activeEnemies = this.activeEnemies.filter((item) => item !== enemy);
    this.onEnemyKilled?.(enemy);
    enemy.hpBar.destroy();
    enemy.sprite.destroy();
  }

  fireEnemyProjectile(fromX: number, fromY: number, angle: number, opts: EnemyProjectileOpts = {}): void {
    const tex = opts.texture ?? 'bullet_enemy';
    const bullet = this.bulletsGroup.get(fromX, fromY, tex) as Phaser.Physics.Arcade.Sprite | null;
    if (!bullet) return;
    bullet.enableBody(true, fromX, fromY, true, true);
    bullet.setTexture(tex);
    bullet.setDepth(10);
    bullet.setCircle(7, bullet.width / 2 - 7, bullet.height / 2 - 7);
    bullet.setData('damage', opts.damage ?? BALANCE.enemies.ranged.bulletDamage);
    const body = bullet.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    const speed = opts.speed ?? 255;
    body.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed);
  }

  /** Destruye proyectiles enemigos dentro de un círculo (Tajo Tier III, bombas). Devuelve cuántos. */
  destroyBulletsInCircle(x: number, y: number, r: number): number {
    let n = 0;
    for (const b of this.bulletsGroup.getChildren() as Phaser.Physics.Arcade.Sprite[]) {
      if (b.active && Phaser.Math.Distance.Between(x, y, b.x, b.y) <= r) {
        b.disableBody(true, true);
        n++;
      }
    }
    return n;
  }

  update(deltaMs: number, playerX: number, playerY: number, onStrikePlayer: EnemyStrikeFn): void {
    // 1. Arbustos spawners: solo generan "criaturillas" (melee/ranged)
    for (const bv of this.bushes) {
      if (!bv.state.depleted) {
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
            bv.label.setText(`Arbusto apagado (0/${bv.state.maxSpawns})`).setColor('#9ca3af');
          } else {
            bv.label.setText(`Arbusto (${remaining}/${bv.state.maxSpawns})`);
          }
        }
      }
    }

    // 2. IA por tipo (cada definición en src/game/enemies/)
    const now = this.scene.time.now;
    const animFrame = Math.floor(now / 180) % 2;
    // v0.6.0: sin copiar el arreglo ni buscar con includes() (era O(n²) por frame).
    // killEnemy() reemplaza this.activeEnemies, así que `list` no cambia bajo el bucle;
    // los que nazcan durante el bucle (al final) esperan al siguiente frame, como antes.
    const list = this.activeEnemies;
    const count = list.length;

    // Preparación por tipo, una vez por frame (p. ej. la manada de lobos)
    this.preparedKinds.clear();
    for (let i = 0; i < count; i++) {
      const kind = list[i].kind;
      if (this.preparedKinds.has(kind)) continue;
      this.preparedKinds.add(kind);
      ENEMY_DEFS[kind].prepareFrame?.(list);
    }

    const f = this.frame;
    f.animFrame = animFrame;
    f.deltaMs = deltaMs;
    f.now = now;
    f.playerX = playerX;
    f.playerY = playerY;
    f.onStrikePlayer = onStrikePlayer;

    for (let i = 0; i < count; i++) {
      const e = list[i];
      if (e.dead) continue;
      const def = ENEMY_DEFS[e.kind];
      const body = e.sprite.body as Phaser.Physics.Arcade.Body;
      const dist = Phaser.Math.Distance.Between(e.sprite.x, e.sprite.y, playerX, playerY);
      const angleToPlayer = Phaser.Math.Angle.Between(e.sprite.x, e.sprite.y, playerX, playerY);

      // v0.8.9: se mira el estado ANTES de avanzar el tiempo (igual que con los campos de antes)
      const stunned = e.status.has(STATUS_TAG.stunned);
      const pushed = e.status.has(STATUS_TAG.knockback);
      if (e.status.size > 0) e.status.tick(deltaMs);
      if (stunned) {
        if (!pushed) body.setVelocity(0, 0);
        // El tinte azul sale del estado: mientras siga aturdido
        if (e.status.has(STATUS_TAG.stunned)) e.sprite.setTint(0x93c5fd);
        else e.sprite.clearTint();
      } else if (pushed) {
        // el empuje lo mueve; la IA espera
      } else {
        f.body = body;
        f.dist = dist;
        f.angleToPlayer = angleToPlayer;
        def.update(e, f);
      }

      if (!def.locksFacing?.(e)) {
        e.sprite.setFlipX(playerX < e.sprite.x);
      }

      // Garantía dura de confinamiento dentro de las 4 paredes del cuarto
      let hitWall = false;
      const eb = enemyBounds();
      if (e.sprite.x < eb.minX) {
        e.sprite.x = eb.minX;
        if (body.velocity.x < 0) body.setVelocityX(0);
        hitWall = true;
      } else if (e.sprite.x > eb.maxX) {
        e.sprite.x = eb.maxX;
        if (body.velocity.x > 0) body.setVelocityX(0);
        hitWall = true;
      }
      if (e.sprite.y < eb.minY) {
        e.sprite.y = eb.minY;
        if (body.velocity.y < 0) body.setVelocityY(0);
        hitWall = true;
      } else if (e.sprite.y > eb.maxY) {
        e.sprite.y = eb.maxY;
        if (body.velocity.y > 0) body.setVelocityY(0);
        hitWall = true;
      }
      // Reacción propia al chocar (el lobo que se estrella embistiendo queda aturdido)
      if (def.onCollision?.(e, body, hitWall)) {
        this.scene.cameras.main.shake(70, 0.004);
      }

      // Barra de vida: se dibuja en coordenadas locales solo cuando cambia la vida
      // y luego solo se mueve con el enemigo.
      if (e.hp < e.maxHp) {
        if (e.hpBarDrawnHp !== e.hp) {
          e.hpBarDrawnHp = e.hp;
          e.hpBar.clear();
          e.hpBar.fillStyle(0x0f172a, 0.85);
          e.hpBar.fillRect(-18, -28, 36, 5);
          e.hpBar.fillStyle(0xef4444, 1);
          e.hpBar.fillRect(-17, -27, Math.max(0, 34 * (e.hp / e.maxHp)), 3);
        }
        e.hpBar.setPosition(e.sprite.x, e.sprite.y);
      } else if (e.hpBarDrawnHp !== undefined) {
        e.hpBarDrawnHp = undefined;
        e.hpBar.clear();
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
