import { BALANCE, RARITY_LABEL } from '../../data/balanceConfig';
import { KEY_PAGE_FOR_PUZZLE } from '../../data/codexPages';
import { DEBUG_MODE } from '../../game/debugMode';
import { reportAnswers, session } from '../../game/session';
import { sfx } from '../../game/soundFx';
import type { DungeonRoom } from '../../rules/dungeonGenerator';
import { addForgeResource, addGold, qualityFromChestTier } from '../../rules/economy';
import { SeededRng } from '../../rules/prng';
import type { ChestTier } from '../../rules/puzzleRules';
import { prepareQuiz } from '../../rules/quizRules';
import { track } from '../../rules/telemetry';
import { openQuizPanel } from '../../ui/quizPanel';
import { LOCAL_PLAYER, type PlayerId, type RoomCtx, type RoomHandler } from './types';

/**
 * Sala de acertijo: pilares/placas/antorchas (`room.puzzle`, PuzzleRoomSystem).
 * Las salas de preguntas (`room.quiz`, QuizRoomSystem) ya no se generan desde la v0.8.1,
 * pero su código sigue aquí por si se vuelven a usar.
 */
export const PuzzleRoom: RoomHandler = {
  setup(room, ctx) {
    const { puzzles, quiz } = ctx.systems;
    const sprite = ctx.playerSprite(LOCAL_PLAYER);
    if (room.quiz) {
      quiz.build(room, sprite);
    } else {
      puzzles.pillarExtraHint = (r) => missingPageHintForPuzzle(r, ctx);
      puzzles.buildPuzzleRoom(room, sprite, (msg) => ctx.showToast(msg));
    }
    ctx.spawnDecorativeCornerPots();
    ctx.setDoorsLocked(false);
  },

  update(delta, room, ctx) {
    const p = ctx.playerPos(LOCAL_PLAYER);
    ctx.systems.puzzles.update(delta, room, p.x, p.y, (m) => ctx.showToast(m));
  },

  onInteract(room, ctx, by) {
    if (room.quiz) {
      handleQuizInteract(room, ctx, by);
      return;
    }
    const p = ctx.playerPos(by);
    ctx.systems.puzzles.handleInteractKey(
      room,
      p.x,
      p.y,
      (msg) => ctx.showToast(msg),
      (tier) => applyPuzzleReward(room, ctx, tier),
      ctx.aimAngle(by)
    );
  },

  header(room) {
    if (room.quiz) {
      return {
        title: '📜 Sala de la Crónica — Preguntas de Historia',
        subtitle: 'Pilar de la Crónica [E] · 3 preguntas de tus hojas de la Crónica · cada error baja la calidad del cofre'
      };
    }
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

/**
 * Cofre de acertijo: recurso de forja (calidad según errores) + algo de oro.
 * El oro sale de una semilla por sala (antes era al azar), igual que en los cofres normales.
 */
function applyPuzzleReward(room: DungeonRoom, ctx: RoomCtx, tier: ChestTier): void {
  const { run } = ctx;
  const quality = qualityFromChestTier(tier);
  addForgeResource(run, quality, ctx.floor);
  const [gMin, gMax] = BALANCE.economy.chestGold.puzzle;
  const gold = new SeededRng(`${ctx.dungeon.seed}::F${ctx.floor}::${room.id}::puzzle`).int(gMin, gMax);
  addGold(run, gold);
  run.counters.puzzlesSolved += 1;
  const mistakes = room.puzzle?.mistakes ?? room.quiz?.mistakes ?? 0;
  run.counters.puzzleMistakes += mistakes;
  track('puzzle_solved', { kind: room.puzzle?.kind ?? 'PREGUNTAS', mistakes, quality });
  sfx.coin();
  ctx.showToast(`⚒️ Recurso de forja ${RARITY_LABEL[quality]} + 💰 ${gold} oro. Fórjalo en el campamento entre pisos.`);
  ctx.syncHud();
}

/** v0.5.0: Pilar de la Crónica (abre las preguntas) o cofre de la sala de preguntas. */
function handleQuizInteract(room: DungeonRoom, ctx: RoomCtx, by: PlayerId): void {
  const quiz = room.quiz!;
  const quizSystem = ctx.systems.quiz;
  const p = ctx.playerPos(by);
  const action = quizSystem.interactionAt(room, p.x, p.y);
  if (action === 'CHEST') {
    quizSystem.openChest(room);
    applyPuzzleReward(room, ctx, quiz.chestTier);
    return;
  }
  if (action !== 'PILLAR') return;
  prepareQuiz(quiz, session.pool, ctx.run.cronica, ctx.run.answered);
  sfx.puzzleStepOk();
  openQuizPanel(
    quiz,
    (correct) => {
      const last = quiz.results[quiz.results.length - 1];
      ctx.run.answered.push(last.questionId);
      reportAnswers([last]);
      track('question_answered', { id: last.questionId, topic: last.topic, correct });
      if (correct) sfx.puzzleStepOk();
      else sfx.puzzleFail();
      quizSystem.refresh(room);
    },
    () => {
      sfx.puzzleSolved();
      quizSystem.refresh(room);
      ctx.showToast('🔓 Respondiste el Pilar de la Crónica: el cofre se desbloqueó. Ábrelo con [E].');
    }
  );
}
