import type Phaser from 'phaser';
import { ROOM_CENTER_X, ROOM_CENTER_Y, tileToWorld } from '../../game/roomGeometry';
import { gameEvents } from '../../game/gameEvents';
import { findChestTile } from '../../rules/chestPlacement';
import type { DungeonRoom } from '../../rules/dungeonGenerator';
import { CELL_COLS, CELL_ROWS, cellTileOrigin } from '../../rules/roomShape';
import { dist } from './geom';
import { labelStyle } from './labelStyle';
import { LOCAL_PLAYER, type RoomCtx, type RoomHandler } from './types';

const CHEST_GLOW = 'reward_chest_glow';
const CHEST_IMG = 'reward_chest_img';
const CHEST_LBL = 'reward_chest_lbl';

/** Sala de combate: rocas, pinchos, arbustos y enemigos; al limpiarla puede salir un cofre. */
export const CombatRoom: RoomHandler = {
  isCombat: (room) => !room.cleared,
  hasPendingReward: (room) => !room.rewardChest?.opened,

  setup(room, ctx) {
    const tpl = room.combatTemplate;
    if (!tpl) return;
    ctx.spawnTerrain({ obstacles: tpl.obstacles, hazards: tpl.hazards });

    const enemies = ctx.systems.enemies;
    enemies.setupBushes(room.bushes, room.cleared);

    if (!room.cleared) {
      for (const sp of tpl.initialEnemies) {
        const p = tileToWorld(sp.col, sp.row);
        enemies.spawnEnemy(p.x, p.y, sp.kind);
      }
      ctx.setDoorsLocked(true);
    } else {
      ctx.setDoorsLocked(false);
      if (room.rewardChest && !room.rewardChest.opened) spawnRewardChest(room, ctx);
    }
  },

  update(delta, room, ctx) {
    const enemies = ctx.systems.enemies;
    const p = ctx.playerPos(LOCAL_PLAYER);
    enemies.update(delta, p.x, p.y, (dmg, sx, sy) => ctx.damagePlayer(LOCAL_PLAYER, dmg, sx, sy));
    if (room.cleared || enemies.hasPendingThreat()) return;

    room.cleared = true;
    ctx.setDoorsLocked(false);
    gameEvents.emit('room-cleared', { roomId: room.id, kind: room.kind });
    if (room.rewardChest && !room.rewardChest.opened) {
      spawnRewardChest(room, ctx);
      ctx.showToast('✔ ¡Cuarto despejado! Apareció un cofre de recompensa [E].');
    } else {
      ctx.showToast('✔ ¡Cuarto despejado! Puertas abiertas.');
    }
  },

  onInteract(room, ctx, by) {
    if (!room.cleared || !room.rewardChest || room.rewardChest.opened) return;
    const chest = rewardChestPos(room);
    const p = ctx.playerPos(by);
    if (dist(p.x, p.y, chest.x, chest.y) >= 80) return;
    room.rewardChest.opened = true;
    ctx.spawnPixelSparks(chest.x, chest.y - 8, 0xfacc15, 10);
    const children = ctx.scene.children;
    (children.getByName(CHEST_IMG) as Phaser.GameObjects.Image | null)?.setTexture('chest_open').setScale(0.7);
    (children.getByName(CHEST_LBL) as Phaser.GameObjects.Text | null)?.setText('Cofre Abierto');
    (children.getByName(CHEST_GLOW) as Phaser.GameObjects.Image | null)?.setAlpha(0.1);
    ctx.openNormalChest('combat', room);
  },

  header(room) {
    if (!room.combatTemplate) return { title: 'Cuarto', subtitle: '' };
    return {
      title: `⚔️ ${room.combatTemplate.name} (Dist. ${room.distanceFromStart})`,
      subtitle: room.combatTemplate.description
    };
  }
};

/**
 * Posición del cofre de recompensa: el centro, o la celda libre más cercana si hay roca, pinchos o arbusto.
 * v0.8.5: en las salas XL se busca en la celda ancla (la de las puertas).
 */
function rewardChestPos(room: DungeonRoom): { x: number; y: number } {
  const tpl = room.combatTemplate;
  if (!tpl) return { x: ROOM_CENTER_X, y: ROOM_CENTER_Y };
  const o = cellTileOrigin(room, { dx: 0, dy: 0 });
  const local = [...tpl.obstacles, ...tpl.hazards, ...room.bushes]
    .map((p) => ({ col: p.col - o.col, row: p.row - o.row }))
    .filter((p) => p.col >= 0 && p.col < CELL_COLS && p.row >= 0 && p.row < CELL_ROWS);
  const tile = findChestTile(local);
  return tileToWorld(tile.col + o.col, tile.row + o.row);
}

/** Cofre de recompensa de sala de combate (aparece al limpiarla, si la semilla lo decidió). */
function spawnRewardChest(room: DungeonRoom, ctx: RoomCtx): void {
  const { scene } = ctx;
  const { x, y } = rewardChestPos(room);
  const glow = scene.add
    .image(x, y, 'light_glow_soft')
    .setTint(0xfacc15)
    .setAlpha(0.35)
    .setScale(1.2)
    .setBlendMode('ADD')
    .setDepth(3)
    .setName(CHEST_GLOW);
  const img = scene.add.image(x, y, 'chest_reward').setDepth(6).setName(CHEST_IMG);
  const lbl = scene.add
    .text(x, y + 30, '🎁 Cofre de recompensa [E]', labelStyle('#fde68a', { x: 6, y: 2 }))
    .setOrigin(0.5)
    .setDepth(7)
    .setName(CHEST_LBL);
  img.setScale(0.3);
  scene.tweens.add({ targets: img, scale: 1, duration: 260, ease: 'Back.Out' });
  ctx.addDecor(glow, img, lbl);
}
