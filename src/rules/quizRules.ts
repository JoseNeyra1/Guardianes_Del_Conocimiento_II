import { SeededRng } from './prng';
import { computeChestTier, type ChestTier } from './puzzleRules';
import { isAnswerCorrect, pickQuestions, type AskedQuestion, type QuestionPool } from './questionGen';

/**
 * SALA DE PREGUNTAS (v0.5.0): alterna con las salas de acertijo lógico.
 * Tres preguntas de los temas de la Crónica que lleva la partida; cada error baja
 * la calidad del cofre igual que en los acertijos (0 → Épico, 1 → Raro, 2+ → Común).
 */

export const QUIZ_QUESTIONS = 3;

export interface QuizResult {
  questionId: string;
  topic: number;
  correct: boolean;
}

export interface QuizRoomState {
  seed: string;
  /** Se generan al abrir el pilar por primera vez (dependen de las hojas que ya tengas). */
  questions: AskedQuestion[] | null;
  index: number;
  results: QuizResult[];
  mistakes: number;
  solved: boolean;
  chestTier: ChestTier;
}

export function createQuizRoom(seed: string): QuizRoomState {
  return { seed, questions: null, index: 0, results: [], mistakes: 0, solved: false, chestTier: 'EPICO' };
}

/**
 * Temas de los que se pregunta: las 3 hojas más recientes de la Crónica
 * (si no hay ninguna, todos los temas activos de la clase).
 */
export function quizTopics(cronica: readonly number[], pool: QuestionPool): number[] {
  return cronica.length > 0 ? cronica.slice(-3) : pool.topics;
}

export function prepareQuiz(
  quiz: QuizRoomState,
  pool: QuestionPool,
  cronica: readonly number[],
  alreadyAnswered: readonly string[]
): AskedQuestion[] {
  if (!quiz.questions) {
    quiz.questions = pickQuestions(pool, quizTopics(cronica, pool), QUIZ_QUESTIONS, new SeededRng(quiz.seed), alreadyAnswered);
  }
  return quiz.questions;
}

/** Registra la respuesta de la pregunta actual y avanza. Devuelve si fue correcta. */
export function answerQuiz(quiz: QuizRoomState, answer: number | boolean | string[]): boolean {
  const q = quiz.questions?.[quiz.index];
  if (!q || quiz.solved) return false;
  const correct = isAnswerCorrect(q, answer);
  quiz.results.push({ questionId: q.id, topic: q.topic, correct });
  if (!correct) quiz.mistakes += 1;
  quiz.index += 1;
  if (quiz.index >= quiz.questions!.length) {
    quiz.solved = true;
    quiz.chestTier = computeChestTier(quiz.mistakes);
  }
  return correct;
}
