import type Phaser from 'phaser';
import { ROOM_CENTER_X, ROOM_CENTER_Y, ROOM_INNER_Y } from '../../game/roomGeometry';
import { DEBUG_MODE } from '../../game/debugMode';
import { gameEvents } from '../../game/gameEvents';
import { sfx } from '../../game/soundFx';
import { PAGE_BY_ID } from '../../data/codexPages';
import { addPage } from '../../rules/codexBook';
import { pathFromStart } from '../../rules/dungeonGenerator';
import { toggleCodex } from '../../ui/codexModal';
import { angleBetween, dist } from './geom';
import { roomInteractionAt } from '../../sim/room/rooms';
import { labelStyle } from './labelStyle';
import type { RoomCtx, RoomHandler } from './types';

/** Sala de inicio: alfombra, atril del Códice y, en el piso 1, flechas hacia el jefe. */
export const StartRoom: RoomHandler = {
  setup(_room, ctx) {
    const { scene } = ctx;
    const rug = scene.add.image(ROOM_CENTER_X, ROOM_CENTER_Y - 2, 'rug_ceremonial').setDepth(1);
    const dais = scene.add.image(ROOM_CENTER_X, ROOM_CENTER_Y - 4, 'dais_stone').setDepth(2);
    const warmGlow = scene.add
      .image(ROOM_CENTER_X, ROOM_CENTER_Y - 8, 'light_glow_soft')
      .setTint(0xfbbf24)
      .setAlpha(0.32)
      .setScale(1.7)
      .setBlendMode('ADD')
      .setDepth(3);

    const homeTxt = scene.add
      .text(
        ROOM_CENTER_X,
        ROOM_CENTER_Y - 68,
        `🏠 ${ctx.dungeon.biome.name.toUpperCase()}`,
        labelStyle('#86efac', { x: 8, y: 2 }, '13px', '#110c15dd')
      )
      .setOrigin(0.5)
      .setDepth(6);

    const stand = scene.add.image(ROOM_CENTER_X, ROOM_CENTER_Y - 12, 'codex_stand').setDepth(5);
    const standLbl = scene.add
      .text(
        ROOM_CENTER_X,
        ROOM_CENTER_Y + 34,
        DEBUG_MODE ? '📖 Códice [E / TAB]  ·  🗺️ Mapa [M]  ·  🎲 Semilla [G]' : '📖 Códice [E / TAB]  ·  🗺️ Mapa [M]',
        labelStyle('#fef08a', { x: 8, y: 3 })
      )
      .setOrigin(0.5)
      .setDepth(6);

    ctx.spawnDecorativeCornerPots();
    ctx.addDecor(rug, dais, warmGlow, homeTxt, stand, standLbl);
    ctx.setDoorsLocked(false);

    if (ctx.floor === 1 && ctx.takeFloorOneGuide()) showFloorOneGuide(ctx);
  },

  onInteract(room, ctx, by) {
    const p = ctx.playerPos(by);
    if (roomInteractionAt(room, p.x, p.y) !== 'atril') return;
    // Atril: entrega las hojas clave de respaldo (último recurso de la garantía) y abre el Códice
    const fresh = ctx.dungeon.startPageIds.filter((id) => addPage(ctx.run, id));
    if (fresh.length > 0) {
      sfx.pickup();
      for (const id of fresh) gameEvents.emit('page-found', { by, pageId: id, source: 'atril' });
      ctx.showToast(`📜 El atril te entrega: ${fresh.map((id) => `«${PAGE_BY_ID[id]?.title ?? id}»`).join(', ')}`);
      ctx.clearHintFor(room.id);
      ctx.refreshStats();
    }
    toggleCodex();
  },

  header(_room, ctx) {
    return {
      title: `🏠 ${ctx.dungeon.biome.name}`,
      subtitle: `${ctx.dungeon.biome.subtitle}${DEBUG_MODE ? ' · [G] Semilla' : ''} · [M] Mapa`
    };
  }
};

/** Flechas en el suelo que apuntan a la puerta del camino más corto hacia el jefe. */
function showFloorOneGuide(ctx: RoomCtx): void {
  const { scene, dungeon } = ctx;
  const path = pathFromStart(dungeon.rooms, dungeon.startRoomId, dungeon.bossRoomId, ['SECRET']);
  const door = path.length > 1 ? ctx.doorTo(path[1].id) : undefined;
  if (!door) return;

  // Empiezan fuera de la alfombra central (≈ 120 px) y terminan antes de la puerta
  const fromX = ROOM_CENTER_X;
  const fromY = ROOM_CENTER_Y;
  const angle = angleBetween(fromX, fromY, door.x, door.y);
  const maxD = dist(fromX, fromY, door.x, door.y) - 70;
  const step = 46;
  for (let i = 0, d = 125; d < maxD; i++, d += step) {
    const x = fromX + Math.cos(angle) * d;
    const y = fromY + Math.sin(angle) * d;
    const g = scene.add.graphics().setDepth(2).setPosition(x, y).setRotation(angle);
    // Chevrón ">" a ras del suelo
    g.lineStyle(5, 0xfde68a, 1);
    g.beginPath();
    g.moveTo(-9, -12);
    g.lineTo(5, 0);
    g.lineTo(-9, 12);
    g.strokePath();
    g.setAlpha(0.25);
    scene.tweens.add({ targets: g, alpha: 0.95, duration: 420, delay: i * 140, yoyo: true, repeat: -1, repeatDelay: 600 });
    ctx.addDecor(g);
  }

  const hint = scene.add
    .text(
      ROOM_CENTER_X,
      ROOM_INNER_Y + 22,
      '➜ Sigue las flechas: ese camino lleva al Guardián. Explora las demás salas para encontrar hojas del Códice.',
      { ...labelStyle('#fde68a', { x: 8, y: 3 }), wordWrap: { width: 760 }, align: 'center' }
    )
    .setOrigin(0.5, 0)
    .setDepth(7);
  ctx.addDecor(hint);
}
