import Phaser from 'phaser';
import { BALANCE } from '../data/balanceConfig';
import type { EnemyKind } from '../data/roomTemplates';
import { stepBushSpawner, type BushRuntimeState } from '../rules/dungeonGenerator';
import {
  createCrowBrain,
  createWolfBrain,
  crowDamageTakenMultiplier,
  crowVolleyAngles,
  interruptWolfCharge,
  packChargeSlotsFree,
  stepCrowBrain,
  stepWolfBrain,
  type CrowBrain,
  type WolfBrain
} from '../rules/enemyAi';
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
  /** Aturdido (escudo perfecto, Embiste, Tajo…): no se mueve ni ataca. */
  stunMs: number;
  hitThisSwing: boolean;
  /** Ya golpeó al jugador en esta embestida (lobo). */
  chargeHitDone: boolean;
  hpBar: Phaser.GameObjects.Graphics;
  /** v0.6.0: vida con la que se dibujó la barra (solo se redibuja si cambia). */
  hpBarDrawnHp?: number;
  /** v0.6.0: muerto o retirado; reemplaza las búsquedas `includes()` por frame. */
  dead?: boolean;
  wolf?: WolfBrain;
  crow?: CrowBrain;
}

interface BushVisual {
  state: BushRuntimeState;
  sprite: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
}

/** Golpe de contacto de un enemigo: daño y origen (para el arco del escudo). */
export type EnemyStrikeFn = (damage: number, fromX: number, fromY: number) => void;

const TEXTURES: Record<EnemyKind, [string, string]> = {
  melee: ['enemy_melee', 'enemy_melee_walk'],
  ranged: ['enemy_ranged', 'enemy_ranged_walk'],
  wolf: ['enemy_wolf', 'enemy_wolf_walk'],
  crow: ['enemy_crow', 'enemy_crow_walk']
};

const BURST_COLOR: Record<EnemyKind, number> = {
  melee: 0xf87171,
  ranged: 0xc084fc,
  wolf: 0xa8a29e,
  crow: 0x8b5cf6
};

function randBetween(range: [number, number]): number {
  return Phaser.Math.Between(range[0], range[1]);
}

export class EnemySystem {
  private scene: Phaser.Scene;
  public enemiesGroup: Phaser.Physics.Arcade.Group;
  public bulletsGroup: Phaser.Physics.Arcade.Group;
  public activeEnemies: ActiveEnemy[] = [];
  /** Arreglo reutilizado cada frame para la manada de lobos. */
  private readonly wolfPackScratch: WolfBrain[] = [];
  private bushes: BushVisual[] = [];
  /** Callback al morir un enemigo (XP, oro, orbes de maná). Lo asigna PlayScene. */
  public onEnemyKilled: ((enemy: ActiveEnemy) => void) | null = null;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.enemiesGroup = scene.physics.add.group({
      collideWorldBounds: true
    });
    this.bulletsGroup = scene.physics.add.group({
      defaultKey: 'bullet_enemy',
      maxSize: 80
    });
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
    const safeX = Phaser.Math.Clamp(x, ENEMY_MIN_X, ENEMY_MAX_X);
    const safeY = Phaser.Math.Clamp(y, ENEMY_MIN_Y, ENEMY_MAX_Y);
    const sprite = this.scene.physics.add.sprite(safeX, safeY, TEXTURES[kind][0]);
    sprite.setDepth(8);
    this.enemiesGroup.add(sprite);

    // Configurar colisión circular y límites estrictos DESPUÉS de añadir al grupo físico
    const radius = kind === 'wolf' ? 16 : kind === 'crow' ? 13 : 15;
    sprite.setCircle(radius, sprite.width / 2 - radius, sprite.height / 2 - radius);
    const body = sprite.body as Phaser.Physics.Arcade.Body;
    body.setBoundsRectangle(
      new Phaser.Geom.Rectangle(ROOM_INNER_X + 6, ROOM_INNER_Y + 6, ROOM_INNER_W - 12, ROOM_INNER_H - 12)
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
      knockbackMs: 0,
      stunMs: 0,
      hitThisSwing: false,
      chargeHitDone: false,
      hpBar
    };
    if (kind === 'wolf') {
      const side: 1 | -1 = this.activeEnemies.filter((e) => e.kind === 'wolf').length % 2 === 0 ? 1 : -1;
      enemy.wolf = createWolfBrain(randBetween(BALANCE.enemies.wolf.cooldownMs), side);
    } else if (kind === 'crow') {
      enemy.crow = createCrowBrain(randBetween(BALANCE.enemies.crow.cooldownMs));
    }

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

  /** Multiplicador de daño recibido por el enemigo (el cuervo descansando recibe más). */
  damageTakenMultiplier(enemy: ActiveEnemy): number {
    return enemy.crow ? crowDamageTakenMultiplier(enemy.crow) : 1;
  }

  damageEnemy(
    enemy: ActiveEnemy,
    damage: number,
    fromX: number,
    fromY: number,
    knockback: number = 290
  ): boolean {
    if (enemy.dead) return false;
    const finalDamage = Math.round(damage * this.damageTakenMultiplier(enemy));
    enemy.hp -= finalDamage;
    sfx.enemyHit();

    // Flash blanco + knockback estilo Hades
    enemy.sprite.setTintFill(0xffffff);
    this.scene.time.delayedCall(80, () => {
      if (enemy.sprite.active) enemy.sprite.clearTint();
    });

    if (knockback > 0) {
      const angle = Phaser.Math.Angle.Between(fromX, fromY, enemy.sprite.x, enemy.sprite.y);
      const body = enemy.sprite.body as Phaser.Physics.Arcade.Body;
      // El lobo embistiendo no se frena con un golpe normal (hay que esquivar o bloquear)
      const isCharging = enemy.wolf?.phase === 'CHARGE';
      if (!isCharging) {
        body.setVelocity(Math.cos(angle) * knockback, Math.sin(angle) * knockback);
        enemy.knockbackMs = 150;
        enemy.windupMs = 0;
      }
    }

    if (enemy.hp <= 0) {
      this.killEnemy(enemy);
      return true;
    }
    return false;
  }

  /** Aturde (sin moverse ni atacar) durante `ms`. Interrumpe embestidas y telegrafías. */
  stunEnemy(enemy: ActiveEnemy, ms: number): void {
    enemy.stunMs = Math.max(enemy.stunMs, ms);
    enemy.windupMs = 0;
    enemy.lungeActiveMs = 0;
    if (enemy.wolf && (enemy.wolf.phase === 'CHARGE' || enemy.wolf.phase === 'TELEGRAPH')) {
      enemy.wolf.phase = 'RECOVER';
      enemy.wolf.timerMs = BALANCE.enemies.wolf.recoverMs;
    }
    (enemy.sprite.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
  }

  /** Empuja/atrae al enemigo hacia un punto (velocidad instantánea). */
  pullEnemyTowards(enemy: ActiveEnemy, x: number, y: number, speed: number): void {
    const a = Phaser.Math.Angle.Between(enemy.sprite.x, enemy.sprite.y, x, y);
    (enemy.sprite.body as Phaser.Physics.Arcade.Body).setVelocity(Math.cos(a) * speed, Math.sin(a) * speed);
    enemy.knockbackMs = Math.max(enemy.knockbackMs, 120);
  }

  private killEnemy(enemy: ActiveEnemy): void {
    const burst = this.scene.add
      .circle(enemy.sprite.x, enemy.sprite.y, 16, BURST_COLOR[enemy.kind], 0.8)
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

  fireEnemyProjectile(
    fromX: number,
    fromY: number,
    angle: number,
    opts: { speed?: number; damage?: number; texture?: string } = {}
  ): void {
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

    // 2. IA por tipo
    const animFrame = Math.floor(this.scene.time.now / 180) % 2;
    // v0.6.0: sin copiar el arreglo ni buscar con includes() (era O(n²) por frame).
    // killEnemy() reemplaza this.activeEnemies, así que `list` no cambia bajo el bucle;
    // los que nazcan durante el bucle (al final) esperan al siguiente frame, como antes.
    const list = this.activeEnemies;
    const count = list.length;
    const wolfPack = this.wolfPackScratch;
    wolfPack.length = 0;
    for (let i = 0; i < count; i++) if (list[i].wolf) wolfPack.push(list[i].wolf!);
    for (let i = 0; i < count; i++) {
      const e = list[i];
      if (e.dead) continue;
      const body = e.sprite.body as Phaser.Physics.Arcade.Body;
      const dist = Phaser.Math.Distance.Between(e.sprite.x, e.sprite.y, playerX, playerY);
      const angleToPlayer = Phaser.Math.Angle.Between(e.sprite.x, e.sprite.y, playerX, playerY);

      if (e.stunMs > 0) {
        e.stunMs -= deltaMs;
        if (e.knockbackMs > 0) e.knockbackMs -= deltaMs;
        else body.setVelocity(0, 0);
        e.sprite.setTint(0x93c5fd);
        if (e.stunMs <= 0) e.sprite.clearTint();
      } else if (e.knockbackMs > 0) {
        e.knockbackMs -= deltaMs;
      } else if (e.kind === 'melee') {
        this.updateMelee(e, body, dist, angleToPlayer, animFrame, deltaMs, onStrikePlayer);
      } else if (e.kind === 'ranged') {
        this.updateRanged(e, body, dist, angleToPlayer, animFrame, deltaMs, playerX, playerY);
      } else if (e.kind === 'wolf') {
        this.updateWolf(e, body, dist, angleToPlayer, animFrame, deltaMs, wolfPack, onStrikePlayer);
      } else if (e.kind === 'crow') {
        this.updateCrow(e, body, dist, angleToPlayer, animFrame, deltaMs);
      }

      if (!(e.wolf && e.wolf.phase === 'CHARGE')) {
        e.sprite.setFlipX(playerX < e.sprite.x);
      }

      // Garantía dura de confinamiento dentro de las 4 paredes del cuarto
      let hitWall = false;
      if (e.sprite.x < ENEMY_MIN_X) {
        e.sprite.x = ENEMY_MIN_X;
        if (body.velocity.x < 0) body.setVelocityX(0);
        hitWall = true;
      } else if (e.sprite.x > ENEMY_MAX_X) {
        e.sprite.x = ENEMY_MAX_X;
        if (body.velocity.x > 0) body.setVelocityX(0);
        hitWall = true;
      }
      if (e.sprite.y < ENEMY_MIN_Y) {
        e.sprite.y = ENEMY_MIN_Y;
        if (body.velocity.y < 0) body.setVelocityY(0);
        hitWall = true;
      } else if (e.sprite.y > ENEMY_MAX_Y) {
        e.sprite.y = ENEMY_MAX_Y;
        if (body.velocity.y > 0) body.setVelocityY(0);
        hitWall = true;
      }
      // El lobo que se estrella contra un muro u obstáculo queda aturdido (ventana de castigo)
      if (e.wolf && e.wolf.phase === 'CHARGE' && (hitWall || !body.blocked.none)) {
        interruptWolfCharge(e.wolf);
        body.setVelocity(0, 0);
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

  private updateMelee(
    e: ActiveEnemy,
    body: Phaser.Physics.Arcade.Body,
    dist: number,
    angleToPlayer: number,
    animFrame: number,
    deltaMs: number,
    onStrikePlayer: EnemyStrikeFn
  ): void {
    e.sprite.setTexture(TEXTURES.melee[animFrame]);
    if (e.lungeActiveMs > 0) {
      e.lungeActiveMs -= deltaMs;
      body.setVelocity(e.lungeDirX * 340, e.lungeDirY * 340);
      if (dist < 34) {
        onStrikePlayer(BALANCE.enemies.melee.contactDamage, e.sprite.x, e.sprite.y);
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
  }

  /** Movimiento "mantener distancia" compartido por ranged y cuervo. */
  private keepDistance(
    e: ActiveEnemy,
    body: Phaser.Physics.Arcade.Body,
    dist: number,
    angleToPlayer: number,
    idealMin: number,
    idealMax: number,
    speed: number
  ): void {
    let vx = 0;
    let vy = 0;
    if (dist < idealMin) {
      vx = -Math.cos(angleToPlayer) * speed;
      vy = -Math.sin(angleToPlayer) * speed;
      const nearHorizWall =
        (e.sprite.x <= ENEMY_MIN_X + 6 && vx < 0) || (e.sprite.x >= ENEMY_MAX_X - 6 && vx > 0);
      const nearVertWall =
        (e.sprite.y <= ENEMY_MIN_Y + 6 && vy < 0) || (e.sprite.y >= ENEMY_MAX_Y - 6 && vy > 0);
      if (nearHorizWall || nearVertWall) {
        const perp = angleToPlayer + Math.PI / 2;
        vx = Math.cos(perp) * speed * 0.9;
        vy = Math.sin(perp) * speed * 0.9;
      }
    } else if (dist > idealMax) {
      vx = Math.cos(angleToPlayer) * speed;
      vy = Math.sin(angleToPlayer) * speed;
    } else {
      const perp = angleToPlayer + Math.PI / 2;
      vx = Math.cos(perp) * speed * 0.62;
      vy = Math.sin(perp) * speed * 0.62;
    }
    body.setVelocity(vx, vy);
  }

  private updateRanged(
    e: ActiveEnemy,
    body: Phaser.Physics.Arcade.Body,
    dist: number,
    angleToPlayer: number,
    animFrame: number,
    deltaMs: number,
    playerX: number,
    playerY: number
  ): void {
    e.sprite.setTexture(TEXTURES.ranged[animFrame]);
    e.attackCooldownMs -= deltaMs;
    if (e.windupMs > 0) {
      e.windupMs -= deltaMs;
      body.setVelocity(0, 0);
      e.sprite.setTint(0xf0abfc);
      if (e.windupMs <= 0) {
        e.sprite.clearTint();
        const a = Phaser.Math.Angle.Between(e.sprite.x, e.sprite.y, playerX, playerY);
        this.fireEnemyProjectile(e.sprite.x, e.sprite.y, a, { damage: BALANCE.enemies.ranged.bulletDamage });
        e.attackCooldownMs = 1650;
      }
    } else {
      this.keepDistance(e, body, dist, angleToPlayer, 165, 265, 105);
      if (e.attackCooldownMs <= 0 && dist < 460) {
        e.windupMs = 340;
      }
    }
  }

  private updateWolf(
    e: ActiveEnemy,
    body: Phaser.Physics.Arcade.Body,
    dist: number,
    angleToPlayer: number,
    animFrame: number,
    deltaMs: number,
    pack: WolfBrain[],
    onStrikePlayer: EnemyStrikeFn
  ): void {
    const cfg = BALANCE.enemies.wolf;
    const w = e.wolf!;
    const res = stepWolfBrain(w, deltaMs, {
      distToPlayer: dist,
      packAllowsCharge: packChargeSlotsFree(pack) > 0,
      nextCooldownMs: randBetween(cfg.cooldownMs)
    });

    if (res.startedTelegraph) {
      sfx.wolfHowl();
    }
    if (res.startedCharge) {
      e.lungeDirX = Math.cos(angleToPlayer);
      e.lungeDirY = Math.sin(angleToPlayer);
      e.chargeHitDone = false;
      e.sprite.setFlipX(e.lungeDirX < 0);
    }

    if (w.phase === 'STALK') {
      e.sprite.clearTint();
      e.sprite.setTexture(TEXTURES.wolf[animFrame]);
      // Acecha: mantiene la distancia y rodea al jugador por su lado
      let vx: number;
      let vy: number;
      if (dist > cfg.stalkMaxDist) {
        vx = Math.cos(angleToPlayer);
        vy = Math.sin(angleToPlayer);
      } else if (dist < cfg.stalkMinDist) {
        vx = -Math.cos(angleToPlayer);
        vy = -Math.sin(angleToPlayer);
      } else {
        const perp = angleToPlayer + (Math.PI / 2) * w.circleSide;
        vx = Math.cos(perp);
        vy = Math.sin(perp);
      }
      body.setVelocity(vx * cfg.stalkSpeed, vy * cfg.stalkSpeed);
    } else if (w.phase === 'TELEGRAPH') {
      // Se agacha y parpadea en rojo: aviso claro antes de embestir
      body.setVelocity(0, 0);
      e.sprite.setTexture(TEXTURES.wolf[0]);
      e.sprite.setTint(Math.floor(this.scene.time.now / 70) % 2 === 0 ? 0xef4444 : 0xffffff);
    } else if (w.phase === 'CHARGE') {
      e.sprite.clearTint();
      e.sprite.setTexture(TEXTURES.wolf[animFrame]);
      body.setVelocity(e.lungeDirX * cfg.chargeSpeed, e.lungeDirY * cfg.chargeSpeed);
      if (!e.chargeHitDone && dist < 38) {
        e.chargeHitDone = true;
        onStrikePlayer(cfg.chargeDamage, e.sprite.x, e.sprite.y);
      }
    } else {
      // RECOVER: jadea quieto (gris) — ventana de castigo
      body.setVelocity(0, 0);
      e.sprite.setTexture(TEXTURES.wolf[0]);
      e.sprite.setTint(0x9ca3af);
    }
  }

  private updateCrow(
    e: ActiveEnemy,
    body: Phaser.Physics.Arcade.Body,
    dist: number,
    angleToPlayer: number,
    animFrame: number,
    deltaMs: number
  ): void {
    const cfg = BALANCE.enemies.crow;
    const c = e.crow!;
    const res = stepCrowBrain(c, deltaMs, { distToPlayer: dist, nextCooldownMs: randBetween(cfg.cooldownMs) });

    if (res.fireVolley) {
      for (const a of crowVolleyAngles(angleToPlayer)) {
        this.fireEnemyProjectile(e.sprite.x, e.sprite.y, a, {
          speed: cfg.bulletSpeed,
          damage: cfg.bulletDamage,
          texture: 'bullet_crow'
        });
      }
      sfx.crowCaw();
    }

    if (c.phase === 'KEEP_AWAY') {
      e.sprite.clearTint();
      e.sprite.setTexture(TEXTURES.crow[animFrame]);
      this.keepDistance(e, body, dist, angleToPlayer, cfg.keepAwayMin, cfg.keepAwayMax, cfg.flySpeed);
    } else if (c.phase === 'AIM') {
      body.setVelocity(0, 0);
      e.sprite.setTexture(TEXTURES.crow[Math.floor(this.scene.time.now / 60) % 2]);
      e.sprite.setTint(0xc4b5fd);
    } else {
      // REST: posado en el suelo, vulnerable (recibe ×1.5)
      body.setVelocity(0, 0);
      e.sprite.clearTint();
      e.sprite.setTexture('enemy_crow_rest');
    }
  }
}
