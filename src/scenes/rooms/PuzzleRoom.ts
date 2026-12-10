import { RARITY_LABEL } from '../../data/balanceConfig';
import { KEY_PAGE_FOR_PUZZLE } from '../../data/codexPages';
import { DEBUG_MODE } from '../../game/debugMode';
import { gameEvents } from '../../game/gameEvents';
import type { DungeonRoom } from '../../rules/dungeonGenerator';
import { PUZZLE_FORMATS } from '../../rules/puzzleRules';
import type { RoomCtx, RoomHandler } from './types';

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

  onUsed(room, ctx, use, by) {
    const puzzles = ctx.systems.puzzles;
    if (use.kind === 'puzzleNote') {
      if (ctx.isMe(by)) puzzles.showNote(room);
    }
    else if (use.kind === 'puzzleChest') {
      const pz = room.puzzle;
      gameEvents.emit('puzzle-solved', {
        by,
        kind: use.puzzleKind,
        mistakes: use.mistakes,
        quality: use.quality,
        pieces: pz?.nodes.map((n) => n.entityId) ?? [],
        distractors: pz?.distractors ?? 0,
        fallback: pz?.fallback ?? false
      });
      const times = use.resources > 1 ? ` ×${use.resources}` : '';
      ctx.showToast(`⚒️ Recurso de forja ${RARITY_LABEL[use.quality]}${times} + 💰 ${use.gold} oro. Fórjalo en el campamento entre pisos.`);
      ctx.syncHud();
    }
    puzzles.afterInteract(room);
  },

  header(room) {
    return {
      title: `❓ Sala de Acertijo — ${room.puzzle ? PUZZLE_FORMATS[room.puzzle.kind].title : ''}`,
      subtitle: `${puzzleShape(room.puzzle)} + Pilar del problema [E] + Cofre central (altar)${DEBUG_MODE ? ' ([T] cambiar formato)' : ''}`
    };
  }
};

/** Aviso del Pilar si falta la hoja clave de este acertijo, y marca en el minimapa dónde está. */
function missingPageHintForPuzzle(room: DungeonRoom, ctx: RoomCtx): string | null {
  if (!room.puzzle) return null;
  return ctx.missingPageHint(KEY_PAGE_FOR_PUZZLE[room.puzzle.kind]);
}

/** v0.22.3: «Tablero 5×5», «4 anillos» o «5 nodos» para el encabezado de la sala. */
function puzzleShape(p: DungeonRoom['puzzle']): string {
  const board = p?.board ?? p?.beam;
  if (board) return `Tablero ${board.size}×${board.size}`;
  if (p?.rings) return `${p.rings.length} anillos`;
  return `${p?.nodes.length ?? 0} nodos`;
}
