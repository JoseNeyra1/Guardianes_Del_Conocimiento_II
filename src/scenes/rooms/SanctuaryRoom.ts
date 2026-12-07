import type Phaser from 'phaser';
import { ROOM_CENTER_X, ROOM_CENTER_Y } from '../../game/roomGeometry';
import { gameEvents } from '../../game/gameEvents';
import { sfx } from '../../game/soundFx';
import { PAGE_BY_ID } from '../../data/codexPages';
import { addPage } from '../../rules/codexBook';
import { dist } from './geom';
import { labelStyle } from './labelStyle';
import type { RoomHandler } from './types';

const FOUNTAIN_IMG = 'sanctuary_fountain_img';
const FOUNTAIN_LBL = 'sanctuary_fountain_lbl';
const HEAL = 45;
const BLESSING_DAMAGE = 4;

/** Santuario de Restauración: una bendición por piso (+vida, +daño y su hoja clave). */
export const SanctuaryRoom: RoomHandler = {
  hasPendingReward: (room) => !room.sanctuaryUsed,

  setup(room, ctx) {
    const { scene } = ctx;
    ctx.spawnTerrain(room.specialInterior);

    const rug = scene.add.image(ROOM_CENTER_X, ROOM_CENTER_Y, 'rug_ceremonial').setDepth(1);
    const dais = scene.add.image(ROOM_CENTER_X, ROOM_CENTER_Y, 'dais_stone').setDepth(2);
    const sanctGlow = scene.add
      .image(ROOM_CENTER_X, ROOM_CENTER_Y - 8, 'light_glow_soft')
      .setTint(0x34d399)
      .setAlpha(room.sanctuaryUsed ? 0.14 : 0.45)
      .setScale(1.7)
      .setBlendMode('ADD')
      .setDepth(3);

    const fountain = scene.add
      .image(ROOM_CENTER_X, ROOM_CENTER_Y - 8, 'sanctuary_fountain')
      .setDepth(6)
      .setAlpha(room.sanctuaryUsed ? 0.55 : 1)
      .setName(FOUNTAIN_IMG);

    const lbl = scene.add
      .text(
        ROOM_CENTER_X,
        ROOM_CENTER_Y + 40,
        room.sanctuaryUsed ? 'Santuario Consumido' : `✦ Recibir Bendición Ancestral (+${HEAL} Vida y +${BLESSING_DAMAGE} Espada) [E]`,
        labelStyle('#a7f3d0', { x: 6, y: 2 })
      )
      .setOrigin(0.5)
      .setDepth(7)
      .setName(FOUNTAIN_LBL);

    ctx.addDecor(rug, dais, sanctGlow, fountain, lbl);
    ctx.setDoorsLocked(false);
  },

  onInteract(room, ctx, by) {
    if (room.sanctuaryUsed) return;
    const p = ctx.playerPos(by);
    if (dist(p.x, p.y, ROOM_CENTER_X, ROOM_CENTER_Y) >= 90) return;
    room.sanctuaryUsed = true;
    // La bendición pasa por el pipeline como capa plana (+4 daño)
    ctx.run.blessings.damage += BLESSING_DAMAGE;
    ctx.refreshStats();
    ctx.healPlayer(by, HEAL);
    let pageMsg = '';
    const pid = room.keyPageId;
    if (pid && addPage(ctx.run, pid)) {
      pageMsg = ` · 📜 Hoja «${PAGE_BY_ID[pid]?.title ?? pid}»`;
      gameEvents.emit('page-found', { by, pageId: pid, source: 'santuario' });
      ctx.clearHintFor(room.id);
    }
    sfx.puzzleSolved();
    ctx.spawnPixelSparks(ROOM_CENTER_X, ROOM_CENTER_Y - 8, 0x4ade80, 10);
    (ctx.scene.children.getByName(FOUNTAIN_IMG) as Phaser.GameObjects.Image | null)?.setAlpha(0.55);
    (ctx.scene.children.getByName(FOUNTAIN_LBL) as Phaser.GameObjects.Text | null)?.setText('Santuario Consumido');
    ctx.showToast(`✦ ¡Bendición Ancestral! +${HEAL} Vida y +${BLESSING_DAMAGE} Daño de Espada${pageMsg}`);
    ctx.syncHud();
  },

  header() {
    return {
      title: '✦ Santuario de Restauración',
      subtitle: 'Descanso previo al clímax — Cura, templa tu espada y guarda una hoja clave [E]'
    };
  }
};
