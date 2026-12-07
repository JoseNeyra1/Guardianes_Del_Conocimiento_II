import { BALANCE } from '../../data/balanceConfig';
import type { Rarity } from '../../data/balanceConfig';
import { addPage } from '../../rules/codexBook';
import type { DungeonMap, DungeonRoom } from '../../rules/dungeonGenerator';
import {
  addForgeResource,
  addGold,
  applyChestLoot,
  qualityFromChestTier,
  rollChestLoot,
  type ChestKind
} from '../../rules/economy';
import { SeededRng } from '../../rules/prng';
import { grantXp, xpForBoss, type XpGrantResult } from '../../rules/progression';
import type { ChestTier } from '../../rules/puzzleRules';
import type { ItemInstance, RunState } from '../../rules/runState';
import { computePlayerStats } from '../../rules/stats';
import { emit } from '../events';
import type { SimPlayer } from '../player/playerSim';
import type { SimWorld } from '../world';
import type { PuzzleSim } from './puzzle';
import { roomInteractionAt } from './rooms';
import { setDoorsLocked } from './terrain';

/**
 * v0.12.0: lo que pasa al usar [E] en una sala (cofres, santuario, atril, cofre del acertijo,
 * trampilla). Antes lo resolvían los `RoomHandler` del navegador; ahora lo decide la
 * simulación y el navegador solo dibuja y avisa. Así el servidor (0.12.4) puede ser el que manda.
 */

/** Bendición del santuario (una por piso). */
export const SHRINE_HEAL = 45;
export const SHRINE_DAMAGE = 4;

export type RoomUse =
  /** Cofre normal: el de tesoro, el secreto o el de recompensa de una sala de combate. */
  | { kind: 'chest'; roomId: string; chest: ChestKind; gold: number; item: ItemInstance | null; pageId: string | null }
  /** Cofre del acertijo resuelto: recurso de forja (calidad según errores) y oro. */
  | { kind: 'puzzleChest'; roomId: string; gold: number; quality: Rarity; mistakes: number; puzzleKind: string }
  /** Enunciado del acertijo (la vista lo abre). */
  | { kind: 'puzzleNote'; roomId: string }
  | { kind: 'shrine'; roomId: string; heal: number; damage: number; pageId: string | null }
  /** Atril de la sala de inicio: entrega las hojas clave de respaldo (la vista abre el Códice). */
  | { kind: 'atril'; roomId: string; pages: string[] }
  /** Trampilla al siguiente piso (la partida cambia de piso). */
  | { kind: 'trapdoor'; roomId: string };

/** Lo que la sala necesita de la partida. */
export interface RoomUseCtx {
  world: SimWorld;
  run: RunState;
  dungeon: DungeonMap;
  floor: number;
  puzzle: PuzzleSim;
}

/** Semilla del botín de un cofre: por piso, sala y tipo (la misma de siempre). */
export function chestRng(dungeon: DungeonMap, floor: number, roomId: string, kind: string): SeededRng {
  return new SeededRng(`${dungeon.seed}::F${floor}::${roomId}::${kind}`);
}

/** Abre un cofre normal: tira y aplica el botín. */
export function openChest(ctx: RoomUseCtx, room: DungeonRoom, chest: ChestKind): RoomUse {
  const loot = rollChestLoot(ctx.run, chest, chestRng(ctx.dungeon, ctx.floor, room.id, chest), room.keyPageId ?? null, ctx.floor);
  const item = applyChestLoot(ctx.run, loot);
  return { kind: 'chest', roomId: room.id, chest, gold: loot.gold, item, pageId: loot.pageId };
}

/** Cofre del acertijo: recurso de forja según la calidad y oro con semilla por sala. */
export function openPuzzleChest(ctx: RoomUseCtx, room: DungeonRoom, tier: ChestTier): RoomUse {
  const run = ctx.run;
  const quality = qualityFromChestTier(tier);
  addForgeResource(run, quality, ctx.floor);
  const [gMin, gMax] = BALANCE.economy.chestGold.puzzle;
  const gold = chestRng(ctx.dungeon, ctx.floor, room.id, 'puzzle').int(gMin, gMax);
  addGold(run, gold);
  run.counters.puzzlesSolved += 1;
  const mistakes = room.puzzle?.mistakes ?? 0;
  run.counters.puzzleMistakes += mistakes;
  return { kind: 'puzzleChest', roomId: room.id, gold, quality, mistakes, puzzleKind: room.puzzle?.kind ?? '' };
}

/** Santuario: +daño de espada (capa plana), cura y su hoja clave. */
export function useShrine(ctx: RoomUseCtx, room: DungeonRoom): RoomUse {
  const run = ctx.run;
  room.sanctuaryUsed = true;
  run.blessings.damage += SHRINE_DAMAGE;
  const maxHp = computePlayerStats(run).maxHp;
  run.hp = Math.min(maxHp, run.hp + SHRINE_HEAL);
  const pid = room.keyPageId;
  const pageId = pid && addPage(run, pid) ? pid : null;
  return { kind: 'shrine', roomId: room.id, heal: SHRINE_HEAL, damage: SHRINE_DAMAGE, pageId };
}

/** Atril: las hojas clave de respaldo del piso que aún no tiene. */
export function useAtril(ctx: RoomUseCtx, room: DungeonRoom): RoomUse {
  const pages = ctx.dungeon.startPageIds.filter((id) => addPage(ctx.run, id));
  return { kind: 'atril', roomId: room.id, pages };
}

/**
 * [E] de un jugador en la sala: resuelve lo que tenga al alcance y lo emite (`roomUsed`).
 * Devuelve null si no había nada (los acertijos que solo cambian el estado del puzle también
 * devuelven null: sus efectos salen como `roomFx`).
 */
export function useRoom(ctx: RoomUseCtx, room: DungeonRoom, p: SimPlayer, facing = Math.PI / 2): RoomUse | null {
  let use: RoomUse | null = null;
  if (room.kind === 'PUZZLE') {
    if (!room.puzzle) return null;
    const res = ctx.puzzle.interact(room, p, facing);
    if (res?.kind === 'note') use = { kind: 'puzzleNote', roomId: room.id };
    else if (res?.kind === 'chest') use = openPuzzleChest(ctx, room, res.tier);
  } else {
    switch (roomInteractionAt(room, p.body.x, p.body.y)) {
      case 'rewardChest':
        if (room.rewardChest) room.rewardChest.opened = true;
        use = openChest(ctx, room, 'combat');
        break;
      case 'freeChest':
        room.chestOpened = true;
        use = openChest(ctx, room, room.kind === 'SECRET' ? 'secret' : 'treasure');
        break;
      case 'shrine':
        use = useShrine(ctx, room);
        break;
      case 'atril':
        use = useAtril(ctx, room);
        break;
      case 'trapdoor':
        use = { kind: 'trapdoor', roomId: room.id };
        break;
      default:
        use = null;
    }
  }
  if (use) emit(ctx.world.events, { type: 'roomUsed', playerId: p.id, use });
  return use;
}

export interface BossDefeat {
  xp: number;
  /** Lo que subió cada héroe (en el orden de las runs). */
  grants: XpGrantResult[];
  final: boolean;
}

/**
 * El jefe de la sala cayó: la sala queda limpia, se abren las puertas y da su XP. Si era el
 * jefe final, la run termina (`finalBossDefeated`). null si ya estaba limpia.
 */
export function defeatRoomBoss(world: SimWorld, runs: readonly RunState[], room: DungeonRoom, floor: number, final: boolean): BossDefeat | null {
  if (room.cleared) return null;
  room.cleared = true;
  setDoorsLocked(world, false);
  const xp = xpForBoss(floor);
  // v0.13.0: la XP del jefe va completa a cada héroe
  const grants = runs.map((run) => grantXp(run, xp));
  // `finalBossDefeated` es del grupo (vive en la bolsa común): marcarlo en cualquier héroe lo marca para todos
  if (final) for (const run of runs) run.finalBossDefeated = true;
  return { xp, grants, final };
}
