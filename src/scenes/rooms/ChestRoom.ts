import type Phaser from 'phaser';
import { ROOM_CENTER_X, ROOM_CENTER_Y } from '../../game/roomGeometry';
import { sfx } from '../../game/soundFx';
import { dist } from './geom';
import { labelStyle } from './labelStyle';
import type { RoomHandler } from './types';

const CHEST_IMG = 'free_chest_img';
const CHEST_LBL = 'free_chest_lbl';

/** Cámara del Tesoro (CHEST) y Sala Secreta (SECRET): un cofre libre en el centro. */
function makeChestRoom(isSecret: boolean): RoomHandler {
  return {
    setup(room, ctx) {
      const { scene } = ctx;
      ctx.spawnTerrain(room.specialInterior);
      ctx.spawnDecorativeCornerPots();

      const rug = scene.add.image(ROOM_CENTER_X, ROOM_CENTER_Y, 'rug_ceremonial').setDepth(1);
      const dais = scene.add.image(ROOM_CENTER_X, ROOM_CENTER_Y, 'dais_stone').setDepth(2);
      const chestGlow = scene.add
        .image(ROOM_CENTER_X, ROOM_CENTER_Y - 4, 'light_glow_soft')
        .setTint(isSecret ? 0xc084fc : 0xfacc15)
        .setAlpha(room.chestOpened ? 0.16 : 0.42)
        .setScale(1.6)
        .setBlendMode('ADD')
        .setDepth(3);

      const chestImg = scene.add
        .image(ROOM_CENTER_X, ROOM_CENTER_Y - 6, room.chestOpened ? 'chest_open' : 'chest_unlocked')
        .setDepth(6)
        .setName(CHEST_IMG);

      const labelStr = room.chestOpened
        ? 'Cofre Abierto'
        : isSecret
          ? `🕯️ Abrir Cofre Secreto (${room.chestRewardTier}) [E]`
          : `🎁 Abrir Cofre ${room.chestRewardTier} [E]`;

      const chestLbl = scene.add
        .text(ROOM_CENTER_X, ROOM_CENTER_Y + 40, labelStr, labelStyle(isSecret ? '#f5d0fe' : '#fde68a', { x: 6, y: 2 }))
        .setOrigin(0.5)
        .setDepth(7)
        .setName(CHEST_LBL);

      ctx.addDecor(rug, dais, chestGlow, chestImg, chestLbl);
      ctx.setDoorsLocked(false);
    },

    onInteract(room, ctx, by) {
      if (room.chestOpened) return;
      const p = ctx.playerPos(by);
      if (dist(p.x, p.y, ROOM_CENTER_X, ROOM_CENTER_Y) >= 88) return;
      room.chestOpened = true;
      sfx.puzzleSolved();
      ctx.spawnPixelSparks(ROOM_CENTER_X, ROOM_CENTER_Y - 8, 0xfacc15, 10);
      (ctx.scene.children.getByName(CHEST_IMG) as Phaser.GameObjects.Image | null)?.setTexture('chest_open');
      (ctx.scene.children.getByName(CHEST_LBL) as Phaser.GameObjects.Text | null)?.setText('Cofre Abierto');
      ctx.openNormalChest(isSecret ? 'secret' : 'treasure', room);
    },

    header(room) {
      return isSecret
        ? {
            title: '🕯️ Sala Secreta Ancestral',
            subtitle: 'Cámara oculta tras muros agrietados entre salas adyacentes — Cofre con mejor botín'
          }
        : {
            title: `🎁 Cámara del Tesoro (${room.chestRewardTier})`,
            subtitle: 'Callejón dorado estilo Isaac — Abre el cofre [E]: oro, equipo y una hoja del Códice'
          };
    }
  };
}

export const ChestRoom = makeChestRoom(false);
export const SecretRoom = makeChestRoom(true);
