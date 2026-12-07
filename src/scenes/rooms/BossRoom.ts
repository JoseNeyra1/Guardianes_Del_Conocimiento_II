import { KEY_PAGE_FINAL, KEY_PAGE_SEALS } from '../../data/codexPages';
import { DEBUG_MODE } from '../../game/debugMode';
import { ROOM_CENTER_X, ROOM_CENTER_Y } from '../../game/roomGeometry';
import { reportFloor } from '../../game/session';
import { globalCodexPct } from '../../rules/codexBook';
import { FINAL_FLOOR, type DungeonRoom } from '../../rules/dungeonGenerator';
import { xpForBoss } from '../../rules/progression';
import { track } from '../../rules/telemetry';
import { openVictoryPanel } from '../../ui/runScreens';
import { dist } from './geom';
import { labelStyle } from './labelStyle';
import { LOCAL_PLAYER, type RoomCtx, type RoomHandler } from './types';

const TRAP_X = ROOM_CENTER_X;
const TRAP_Y = ROOM_CENTER_Y + 34;

/** Sala del jefe: arena, jefe con sus sellos y, al vencerlo, la trampilla al siguiente piso. */
export const BossRoom: RoomHandler = {
  isCombat: (room) => !room.cleared,

  setup(room, ctx) {
    const sealPage = ctx.floor >= FINAL_FLOOR ? KEY_PAGE_FINAL : KEY_PAGE_SEALS;
    const hint = ctx.missingPageHint(sealPage);
    if (hint && !room.cleared) ctx.later(1800, () => ctx.showToast(hint));
    if (room.bossArena) ctx.spawnTerrain(room.bossArena);

    const boss = ctx.systems.boss;
    boss.spawnBoss(room.cleared, ctx.dungeon.bossProfile);
    if (boss.sprite) ctx.collideWithWalls(boss.sprite);

    if (!room.cleared) {
      ctx.setDoorsLocked(true);
      ctx.showToast(`💀 ¡${ctx.dungeon.bossProfile.name.toUpperCase()}! Arena: ${room.bossArena?.name ?? 'Santuario'}`);
    } else {
      ctx.setDoorsLocked(false);
      spawnTrapdoorAndBanner(ctx);
    }
  },

  update(delta, room, ctx) {
    const boss = ctx.systems.boss;
    const p = ctx.playerPos(LOCAL_PLAYER);
    boss.update(
      delta,
      p.x,
      p.y,
      (amt) => ctx.damagePlayer(LOCAL_PLAYER, amt, boss.sprite?.x, boss.sprite?.y),
      (msg) => ctx.showToast(msg)
    );
  },

  onInteract(room, ctx, by) {
    const p = ctx.playerPos(by);
    if (!room.cleared) {
      ctx.systems.boss.handleInteract(p.x, p.y, (m) => ctx.showToast(m));
      return;
    }
    if (dist(p.x, p.y, TRAP_X, TRAP_Y) < 84) ctx.descendToNextFloor();
  },

  header(room, ctx) {
    const boss = ctx.dungeon.bossProfile;
    return {
      title: `💀 ${boss.name} — ${room.bossArena?.name ?? 'Santuario'}`,
      subtitle: `${boss.title} · ${boss.isFinal ? '5 bloqueos (83·66·50·33·16%)' : 'Bloqueos en 75%, 50% y 25%'}`
    };
  }
};

/**
 * El jefe cayó (por espada, bomba, habilidad o debug). Abre las puertas, da XP y deja la
 * trampilla; si era el jefe final, termina la run.
 */
export function defeatBoss(room: DungeonRoom, ctx: RoomCtx): void {
  if (room.cleared) return;
  room.cleared = true;
  ctx.setDoorsLocked(false);
  const { run, floor, dungeon } = ctx;
  const isFinal = Boolean(dungeon.bossProfile.isFinal);
  track(isFinal ? 'final_boss_defeated' : 'boss_defeated', {
    floor,
    level: run.level,
    codexPct: Math.round(globalCodexPct(run) * 100)
  });
  const p = ctx.playerPos(LOCAL_PLAYER);
  ctx.giveXp(xpForBoss(floor), p.x, p.y - 30);

  if (isFinal) {
    run.finalBossDefeated = true;
    reportFloor(floor, true);
    ctx.showToast('🏆 ¡EL AMARU HA SIDO SELLADO! Fin de la run.');
    ctx.later(1200, () => openVictoryPanel(() => ctx.restartRun()));
    ctx.syncHud();
    return;
  }

  spawnTrapdoorAndBanner(ctx);
  ctx.showToast(
    `🏆 ¡${dungeon.bossProfile.name.toUpperCase()} DERROTADO! Baja por la Trampilla [E] al campamento del Piso ${floor + 1}.`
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
      `🏆 ¡${ctx.dungeon.bossProfile.name.toUpperCase()} DERROTADO!\nUsa la Trampilla [E] para bajar al siguiente piso${DEBUG_MODE ? ' o [N] para otra semilla' : ''}`,
      { ...labelStyle('#fde047', { x: 14, y: 8 }, '14px', '#140e1aee'), align: 'center' }
    )
    .setOrigin(0.5)
    .setDepth(12);

  ctx.addDecor(glow, hatch, hatchLbl, trophy);
}
