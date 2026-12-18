import Phaser from 'phaser';
import { CLASS_BY_ID } from '../data/classCatalog';
import type { DungeonRoom } from '../rules/dungeonGenerator';
import { getEquipped } from '../rules/equipment';
import { STATUS_TAG } from '../rules/status';
import { kitOf, runOf, statsOf, type SimMatch } from '../sim/match';
import type { SimPlayer, SimWorld } from '../sim';
import type { ClassFx } from '../sim/classes/types';
import { createClassKit, type ClassKit } from './classes';
import { playClassFx } from './classes/classFxView';
import { PlayerShield } from './player/PlayerShield';
import type { PlayerHost } from './player/types';
import { PLAYER_BODY, PLAYER_ORIGIN, PLAYER_START_FRAME, PlayerGearLayers, playerSheetKey, updatePlayerAnim } from './playerSprite';
import type { NetHero } from './runContext';

/** Lo que la vista de un compañero necesita de la escena. */
export interface AllyDeps {
  match(): SimMatch;
  simWorld(): SimWorld;
  inHub(): boolean;
  floor(): number;
  currentRoom(): DungeonRoom;
  sparks(x: number, y: number, color: number, count?: number): void;
}

const noop = () => {};

/**
 * v0.13.1: UN COMPAÑERO en pantalla. Se dibuja con lo que manda el servidor (su posición,
 * su kit, su run): el sprite de su clase con su equipo, lo que hace su kit (espada, escudo,
 * habilidades, revólver), su nombre y su barra de vida. No se predice: va interpolado.
 */
export class AllyView {
  readonly sprite: Phaser.Physics.Arcade.Sprite;
  private readonly gear: PlayerGearLayers;
  private readonly kit: ClassKit;
  private readonly tag: Phaser.GameObjects.Text;
  private readonly bar: Phaser.GameObjects.Graphics;
  private wasDowned = false;
  private look: 'ok' | 'downed' | 'away' = 'ok';

  constructor(
    private readonly scene: Phaser.Scene,
    readonly hero: NetHero,
    private readonly deps: AllyDeps
  ) {
    const sim = this.sim;
    this.sprite = scene.physics.add.sprite(sim.body.x, sim.body.y, playerSheetKey(hero.classId), PLAYER_START_FRAME);
    this.sprite.setOrigin(PLAYER_ORIGIN.x, PLAYER_ORIGIN.y).setDepth(9.5);
    this.sprite.setCircle(PLAYER_BODY.radius, PLAYER_BODY.offsetX, PLAYER_BODY.offsetY);
    (this.sprite.body as Phaser.Physics.Arcade.Body).moves = false;
    this.gear = new PlayerGearLayers(scene, this.sprite);

    const host: PlayerHost = {
      playerId: hero.id,
      scene,
      sprite: this.sprite,
      simWorld: () => deps.simWorld(),
      simPlayer: () => this.sim,
      run: () => runOf(deps.match(), this.sim),
      stats: () => statsOf(deps.match(), this.sim),
      inHub: () => deps.inHub(),
      floor: () => deps.floor(),
      currentRoom: () => deps.currentRoom(),
      aimAngle: () => kitOf(deps.match(), this.sim).aim,
      toast: noop,
      sparks: (x, y, c, n) => deps.sparks(x, y, c, n),
      syncHud: noop
    };
    const shield = new PlayerShield(host, sim.state, () => deps.simWorld().timeMs);
    this.kit = createClassKit(hero.classId, { ...host, state: sim.state, shield, simKit: kitOf(deps.match(), sim) });

    const cls = CLASS_BY_ID[hero.classId];
    this.tag = scene.add
      .text(sim.body.x, sim.body.y, `${cls.icon} ${hero.name}`, {
        fontFamily: 'Glifos, monospace',
        fontSize: '10px',
        color: '#e0f2fe',
        stroke: '#000000',
        strokeThickness: 3
      })
      .setOrigin(0.5, 1)
      .setDepth(16);
    this.bar = scene.add.graphics().setDepth(16);
  }

  /** Su jugador en la copia de la partida (el mismo objeto mientras dure la run). */
  get sim(): SimPlayer {
    const m = this.deps.match();
    return m.players.find((p) => p.id === this.hero.id) ?? m.players[0];
  }

  /** Lo dibuja entre sus dos últimas fotos (`alpha`). */
  render(alpha: number, delta: number): void {
    const m = this.deps.match();
    const p = this.sim;
    const x = p.prevX + (p.body.x - p.prevX) * alpha;
    const y = p.prevY + (p.body.y - p.prevY) * alpha;
    this.sprite.setPosition(x, y);
    const kit = kitOf(m, p);
    updatePlayerAnim(this.sprite, kit.aim, p.moving, this.hero.classId);

    const run = runOf(m, p);
    const sword = getEquipped(run, 'sword');
    const shield = CLASS_BY_ID[this.hero.classId].usesShield ? getEquipped(run, 'shield') : null;
    // v0.13.2: caído es un fantasma gris; si no, parpadea mientras es invulnerable (tras un golpe)
    // v0.13.5: desconectado (la partida lo espera): translúcido y con aviso en su nombre
    const look = p.downed ? 'downed' : p.away ? 'away' : 'ok';
    if (look !== this.look) {
      this.look = look;
      this.wasDowned = p.downed;
      if (p.downed) this.sprite.setTint(0x64748b);
      else this.sprite.clearTint();
      const icon = p.downed ? '💀' : p.away ? '📡' : CLASS_BY_ID[this.hero.classId].icon;
      this.tag.setText(`${icon} ${this.hero.name}${p.away ? ' (desconectado)' : ''}`);
    }
    this.sprite.setAlpha(p.downed ? 0.35 : p.away ? 0.5 : p.state.status.has(STATUS_TAG.immune) && Math.sin(this.scene.time.now * 0.035) <= 0 ? 0.45 : 1);
    this.gear.update({ sword: sword && this.kit.showsEquippedSword() ? sword.rarity : null, shield: shield ? shield.rarity : null });
    this.kit.render(delta);

    // Nombre y vida sobre la cabeza
    const top = y - 50;
    this.tag.setPosition(x, top - 3);
    const ratio = Math.max(0, Math.min(1, run.hp / Math.max(1, statsOf(m, p).maxHp)));
    const w = 34;
    this.bar.clear();
    this.bar.fillStyle(0x0b0f19, 0.85).fillRect(x - w / 2 - 1, top, w + 2, 5);
    this.bar.fillStyle(ratio > 0.5 ? 0x22c55e : ratio > 0.25 ? 0xf59e0b : 0xef4444, 1).fillRect(x - w / 2, top + 1, w * ratio, 3);
  }

  /** Un efecto de su clase (tajo, disparo, habilidad): en su sprite, sin tocar la cámara. */
  fx(by: string, f: ClassFx): void {
    playClassFx({ scene: this.scene, sprite: this.sprite, classId: this.hero.classId, ally: true, toast: noop, sparks: (x, y, c, n) => this.deps.sparks(x, y, c, n) }, by, f);
  }

  /** Hizo un dash: unas chispas. */
  dash(): void {
    this.deps.sparks(this.sprite.x, this.sprite.y, 0xbae6fd, 8);
  }

  /** Recibió un golpe: un destello rojo. */
  hit(): void {
    this.sprite.setTint(0xff6b6b);
    this.scene.time.delayedCall(120, () => {
      if (!this.wasDowned) this.sprite.clearTint();
    });
  }

  /** v0.13.2: revivió: chispas doradas. */
  revived(): void {
    this.deps.sparks(this.sprite.x, this.sprite.y, 0xfde047, 14);
  }

  /** v0.13.5: se fue de la partida: se borra todo lo suyo. */
  destroy(): void {
    this.kit.clear();
    this.gear.destroy();
    this.tag.destroy();
    this.bar.destroy();
    this.sprite.destroy();
  }

  /** Cambio de sala: se borra lo que dibujaba su kit. */
  clear(): void {
    this.kit.clear();
  }
}
