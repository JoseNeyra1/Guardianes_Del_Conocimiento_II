import { KEY_PAGE_FINAL, KEY_PAGE_SEALS } from '../../data/codexPages';
import { DEBUG_MODE } from '../../game/debugMode';
import { ROOM_CENTER_X, ROOM_CENTER_Y } from '../../game/roomGeometry';
import { gameEvents } from '../../game/gameEvents';
import { globalCodexPct } from '../../rules/codexBook';
import { FINAL_FLOOR } from '../../rules/dungeonGenerator';
import { TRAPDOOR } from '../../sim/room/rooms';
import { labelStyle } from './labelStyle';
import type { SimEvent } from '../../sim/events';
import { LOCAL_PLAYER, type RoomCtx, type RoomHandler } from './types';

const TRAP_X = TRAPDOOR.x;
const TRAP_Y = TRAPDOOR.y;

/** Sala del jefe: arena, jefe con sus sellos y, al vencerlo, la trampilla al siguiente piso. */
export const BossRoom: RoomHandler = {
  isCombat: (room) => !room.cleared,

  setup(room, ctx) {
    const sealPage = ctx.floor >= FINAL_FLOOR ? KEY_PAGE_FINAL : KEY_PAGE_SEALS;
    const hint = ctx.missingPageHint(sealPage);
    if (hint && !room.cleared) ctx.later(1800, () => ctx.showToast(hint));
    if (room.bossArena) ctx.spawnTerrain(room.bossArena);

    // v0.12.0: la partida ya puso al jefe (`enterMatchRoom`); aquí su dibujo
    if (!room.cleared) ctx.systems.boss.attachBoss(ctx.dungeon.bossProfile);

    if (!room.cleared) {
      ctx.setDoorsLocked(true);
      ctx.showToast(`💀 ¡${ctx.dungeon.bossProfile.name.toUpperCase()}! Arena: ${room.bossArena?.name ?? 'Santuario'}`);
    } else {
      ctx.setDoorsLocked(false);
      spawnTrapdoorAndBanner(ctx);
    }
  },

  update(delta, room, ctx) {
    // v0.11.5: el jefe da sus pasos en la simulación; aquí su dibujo (sus balas las dibuja EnemySystem)
    ctx.systems.boss.render(ctx.simAlpha());
  },

  header(room, ctx) {
    const boss = ctx.dungeon.bossProfile;
    return {
      title: `💀 ${boss.name} — ${room.bossArena?.name ?? 'Santuario'}`,
      subtitle: `${boss.title} · ${boss.isFinal ? 'Bloqueos en 80%, 60%, 40%, 20% y 10%' : 'Bloqueos en 75%, 50% y 25%'}`
    };
  }
};

/**
 * El jefe cayó (por espada, bomba, habilidad o debug). v0.12.5: la partida ya limpió la sala,
 * abrió las puertas y dio la XP (evento `bossCleared`); aquí los avisos y la trampilla. Si era el
 * jefe final la run termina (el panel de victoria lo abre la escena con `runOver`).
 */
export function showBossCleared(ev: Extract<SimEvent, { type: 'bossCleared' }>, ctx: RoomCtx, localId: string): void {
  const { run, floor, dungeon } = ctx;
  // v0.13.0: cada héroe subió lo suyo; aquí se muestra lo del jugador de este navegador
  const grant = ev.grants[localId] ?? { levelsGained: [], newSkillChoices: 0, ultimateUnlocked: false };
  gameEvents.emit('boss-defeated', {
    floor,
    level: run.level - grant.levelsGained.length,
    codexPct: Math.round(globalCodexPct(run) * 100),
    final: ev.final
  });
  const p = ctx.playerPos(LOCAL_PLAYER);
  ctx.showXpGain(ev.xp, grant, p.x, p.y - 30);

  if (ev.final) {
    ctx.showToast('🏆 ¡EL KUNTUR SOLAR HA CAÍDO! Fin de la run.');
    ctx.syncHud();
    return;
  }

  spawnTrapdoorAndBanner(ctx);
  ctx.showToast(
    `🏆 ¡${dungeon.bossProfile.name.toUpperCase()} HA CAÍDO! Baja por la Trampilla [E] al campamento del Piso ${floor + 1}.`
  );
  ctx.syncHud();
}

function spawnTrapdoorAndBanner(ctx: RoomCtx): void {
  if (ctx.dungeon.bossProfile.isFinal) return;
  const { scene } = ctx;

  const glow = scene.add
    .image(TRAP_X, TRAP_Y, 'light_glow_soft')
    .setTint(0xf59e0b)
    .setAlpha(0.38)
    .setScale(1.4)
    .setBlendMode('ADD')
    .setDepth(3);

  const hatch = scene.add.image(TRAP_X, TRAP_Y, 'trapdoor_open').setDepth(5);
  const hatchLbl = scene.add
    .text(TRAP_X, TRAP_Y + 46, `🪜 Descender al Piso ${ctx.floor + 1} [E]`, labelStyle('#fef08a', { x: 8, y: 3 }, '13px'))
    .setOrigin(0.5)
    .setDepth(8);

  const trophy = scene.add
    .text(
      ROOM_CENTER_X,
      ROOM_CENTER_Y - 52,
      `🏆 ¡${ctx.dungeon.bossProfile.name.toUpperCase()} HA CAÍDO!\nUsa la Trampilla [E] para bajar al siguiente piso${DEBUG_MODE ? ' o [N] para otra semilla' : ''}`,
      { ...labelStyle('#fde047', { x: 14, y: 8 }, '14px', '#140e1aee'), align: 'center' }
    )
    .setOrigin(0.5)
    .setDepth(12);

  ctx.addDecor(glow, hatch, hatchLbl, trophy);
}
