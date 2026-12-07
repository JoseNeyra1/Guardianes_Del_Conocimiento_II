import { RARITY_LABEL } from '../../data/balanceConfig';
import { KEY_PAGE_FOR_PUZZLE } from '../../data/codexPages';
import { DEBUG_MODE } from '../../game/debugMode';
import { gameEvents } from '../../game/gameEvents';
import type { DungeonRoom } from '../../rules/dungeonGenerator';
import { LOCAL_PLAYER, type RoomCtx, type RoomHandler } from './types';

/**
 * Sala de acertijo: pilares/placas/antorchas (`room.puzzle`). La lógica vive en la partida
 * (`sim/room/puzzle.ts`); esto dibuja (PuzzleRoomSystem), abre el enunciado y avisa del premio.
 * v0.12.0: se quitaron las salas de preguntas (`room.quiz`), que no se generaban desde la v0.8.1.
 */
export const PuzzleRoom: RoomHandler = {
  setup(room, ctx) {
    const { puzzles } = ctx.systems;
    puzzles.pillarExtraHint = (r) => missingPageHintForPuzzle(r, ctx);
    puzzles.buildPuzzleRoom(room, (msg) => ctx.showToast(msg));
    ctx.spawnDecorativeCornerPots();
    ctx.setDoorsLocked(false);
  },

  update(delta, room, ctx) {
    ctx.systems.puzzles.update(room);
  },

  onInteract(room, ctx, by) {
    const puzzles = ctx.systems.puzzles;
    const use = ctx.interact(by);
    if (use?.kind === 'puzzleNote') puzzles.showNote(room);
    else if (use?.kind === 'puzzleChest') {
      gameEvents.emit('puzzle-solved', { by: LOCAL_PLAYER, kind: use.puzzleKind, mistakes: use.mistakes, quality: use.quality });
      ctx.showToast(`⚒️ Recurso de forja ${RARITY_LABEL[use.quality]} + 💰 ${use.gold} oro. Fórjalo en el campamento entre pisos.`);
      ctx.syncHud();
    }
    puzzles.afterInteract(room);
  },

  header(room) {
    return {
      title: `❓ Sala de Acertijo — ${room.puzzle?.kind ?? ''}`,
      subtitle: `4 espacios (I–IV) + Pilar del problema [E] + Cofre central${DEBUG_MODE ? ' ([T] cambiar tipo)' : ''}`
    };
  }
};

/** Aviso del Pilar si falta la hoja clave de este acertijo, y marca en el minimapa dónde está. */
function missingPageHintForPuzzle(room: DungeonRoom, ctx: RoomCtx): string | null {
  if (!room.puzzle) return null;
  return ctx.missingPageHint(KEY_PAGE_FOR_PUZZLE[room.puzzle.kind]);
}
