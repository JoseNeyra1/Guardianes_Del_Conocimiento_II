import type Phaser from 'phaser';
import type { BossSystem } from '../../game/BossSystem';
import type { EnemySystem } from '../../game/EnemySystem';
import type { AllyView } from '../../game/allyView';
import { playClassFx } from '../../game/classes/classFxView';
import { gameEvents } from '../../game/gameEvents';
import type { PlayerCombat, PlayerConsumables, PlayerDamage, Pickups } from '../../game/player';
import { sfx } from '../../game/soundFx';
import type { DungeonMap } from '../../rules/dungeonGenerator';
import type { RunState } from '../../rules/runState';
import { removeMatchPlayer, type SimEvent, type SimMatch, type SimPlayer } from '../../sim';
import { LOCAL_PLAYER, ROOM_HANDLERS, showBossCleared, type RoomCtx } from '../rooms';
import type { CameraFx } from './CameraFx';
import type { PlayFeedback } from './PlayFeedback';
import type { RoomView } from './RoomView';

/**
 * v0.14.8: DIBUJAR LOS EVENTOS DE COMBATE de un paso de la partida (antes dentro de
 * `PlayScene.onSimEvent`): golpes, caídos, compañeros que entran o salen, XP, efectos del jefe,
 * de la sala y de las clases, recolectables, bombas y el muro secreto. La partida ya decidió todo;
 * aquí solo se muestra. Los eventos del FLUJO (campamento, salas, run nueva, final) los maneja la escena.
 */

export interface EventViewHost {
  scene: Phaser.Scene;
  match(): SimMatch;
  me(): SimPlayer;
  run(): RunState;
  floor(): number;
  dungeon(): DungeonMap;
  player(): Phaser.Physics.Arcade.Sprite;
  roomCtx(): RoomCtx;
  readonly allies: Map<string, AllyView>;
  readonly enemies: EnemySystem;
  readonly boss: BossSystem;
  readonly combat: PlayerCombat;
  readonly damage: PlayerDamage;
  readonly pickups: Pickups;
  readonly consumables: PlayerConsumables;
  readonly roomView: RoomView;
  readonly fx: CameraFx;
  readonly feedback: PlayFeedback;
  toast(msg: string): void;
  syncHud(): void;
}

export class SimEventView {
  constructor(private readonly h: EventViewHost) {}

  draw(ev: SimEvent): void {
    const h = this.h;
    const me = h.me().id;
    h.enemies.handleEvent(ev);
    switch (ev.type) {
      case 'playerDashed':
        // v0.13.1: los efectos de cada jugador van en el suyo
        if (ev.id === me) h.combat.dashEffects();
        else h.allies.get(ev.id)?.dash();
        break;
      case 'playerHit':
        if (ev.playerId === me) h.damage.onHit(ev);
        else if (ev.taken > 0) h.allies.get(ev.playerId)?.hit();
        break;
      case 'playerDowned':
        // v0.13.2: solo renaces en la sala de inicio; en grupo miras hasta la sala siguiente
        if (ev.playerId === me) {
          h.toast(
            h.allies.size === 0
              ? '💀 Caíste en combate — Renaciendo en la Cámara de Inicio con salud completa.'
              : '💀 Caíste — Mira a tu grupo: revives con media vida cuando pasen a la siguiente sala.'
          );
        } else {
          const ally = h.allies.get(ev.playerId);
          if (ally) h.toast(`💀 ${ally.hero.name} cayó — Revive al pasar a la siguiente sala.`);
        }
        break;
      case 'playerLeft': {
        // v0.13.5: un compañero se fue: su héroe sale de la copia (antes de la foto de este tick)
        const ally = h.allies.get(ev.playerId);
        if (!ally) break;
        h.allies.delete(ev.playerId);
        ally.destroy();
        const match = h.match();
        const events = match.world.events.length;
        removeMatchPlayer(match, ev.playerId);
        match.world.events.length = events;
        h.toast(`🚪 ${ally.hero.name} salió de la partida.`);
        h.syncHud();
        break;
      }
      case 'playerRevived':
        if (ev.playerId === me) {
          const p = h.player();
          h.fx.sparks(p.x, p.y, 0xfde047, 14);
          h.toast(`✨ ¡Reviviste! (${ev.hp} de vida)`);
          h.syncHud();
        } else h.allies.get(ev.playerId)?.revived();
        break;
      case 'xpGained':
        // v0.13.0: cada héroe recibe su XP; aquí solo la del jugador de este navegador
        if (ev.playerId !== me) break;
        if (ev.kind) {
          gameEvents.emit('enemy-killed', { by: LOCAL_PLAYER, kind: ev.kind, x: ev.x, y: ev.y, floor: h.floor(), level: h.run().level - ev.grant.levelsGained.length });
        }
        h.feedback.showXpGain(ev.amount, ev.grant, ev.x, ev.y);
        break;
      case 'bossFx':
        if (ev.fx.k === 'sfx') sfx[ev.fx.name]();
        else if (ev.fx.k === 'toast') h.toast(ev.fx.msg);
        else if (ev.fx.k === 'shake') h.fx.shake(ev.fx.ms, ev.fx.intensity);
        else h.boss.handleFx(ev.fx);
        break;
      case 'bossDefeated':
        h.boss.onDefeated();
        break;
      case 'bossCleared':
        showBossCleared(ev, h.roomCtx(), me);
        break;
      case 'roomFx':
        if (ev.fx.k === 'sfx') sfx[ev.fx.name]();
        else if (ev.fx.k === 'toast') h.toast(ev.fx.msg);
        else h.fx.shake(ev.fx.ms, ev.fx.intensity);
        break;
      case 'pickupCollected':
        if (ev.playerId === me) h.pickups.collected(ev.kind);
        break;
      case 'consumableUsed':
        if (ev.playerId === me) h.consumables.onUsed(ev);
        break;
      case 'bombExploded':
        h.consumables.explosionFx(ev.x, ev.y, ev.r);
        break;
      case 'secretRevealed':
        h.roomView.revealSecret(ev.targetRoomId);
        break;
      case 'classFx':
        if (ev.by !== me && h.allies.has(ev.by)) {
          h.allies.get(ev.by)!.fx(ev.by, ev.fx);
          break;
        }
        playClassFx({ scene: h.scene, sprite: h.player(), toast: (m) => h.toast(m), sparks: (x, y, c, n) => h.fx.sparks(x, y, c, n) }, ev.by, ev.fx);
        break;
      case 'roomUsed': {
        if (ev.use.kind === 'trapdoor') {
          // La partida baja al campamento del piso siguiente en este paso (`campEntered`)
          sfx.puzzleSolved();
          break;
        }
        const room = h.dungeon().rooms[ev.use.roomId];
        if (room) ROOM_HANDLERS[room.kind].onUsed?.(room, h.roomCtx(), ev.use, ev.playerId);
        break;
      }
      case 'roomCleared': {
        const room = h.dungeon().rooms[ev.roomId];
        if (room) ROOM_HANDLERS[room.kind].onCleared?.(room, h.roomCtx());
        break;
      }
    }
  }
}
