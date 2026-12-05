import { describe, expect, it } from 'vitest';
import { ALL_TOPIC_IDS, HIST_TOPICS } from '../data/history';
import { SeededRng } from '../rules/prng';
import {
  GUEST_POOL,
  describeQuestion,
  isAnswerCorrect,
  pickCronicaTopics,
  pickQuestions,
  templatesForTopic,
  type QuestionPool
} from '../rules/questionGen';

describe('banco de historia', () => {
  it('tiene los 78 temas del temario, con ids 1..78 y al menos 2 preguntas cada uno', () => {
    expect(HIST_TOPICS).toHaveLength(78);
    expect(ALL_TOPIC_IDS).toEqual(Array.from({ length: 78 }, (_, i) => i + 1));
    for (const t of HIST_TOPICS) {
      expect(t.questions.length).toBeGreaterThanOrEqual(2);
      for (const q of t.questions) {
        if (q.kind === 'MC') {
          expect(q.options.length).toBe(4);
          expect(new Set(q.options).size).toBe(4);
        }
      }
    }
  });
});

describe('generador de preguntas', () => {
  it('elige preguntas de los temas pedidos, sin repetir y con formatos variados', () => {
    const qs = pickQuestions(GUEST_POOL, [58], 3, new SeededRng('a'));
    expect(qs).toHaveLength(3);
    expect(new Set(qs.map((q) => q.id)).size).toBe(3);
    expect(qs.every((q) => q.topic === 58)).toBe(true);
    expect(new Set(qs.map((q) => q.id[0])).size).toBeGreaterThan(1);
  });

  it('las respuestas correctas se validan y las incorrectas no', () => {
    for (let seed = 0; seed < 30; seed++) {
      for (const q of pickQuestions(GUEST_POOL, [30, 58, 71], 3, new SeededRng(seed))) {
        if (q.kind === 'MC') {
          expect(isAnswerCorrect(q, q.correctIndex)).toBe(true);
          expect(isAnswerCorrect(q, (q.correctIndex + 1) % q.options.length)).toBe(false);
          expect(new Set(q.options).size).toBe(q.options.length);
        } else if (q.kind === 'VF') {
          expect(isAnswerCorrect(q, q.answer)).toBe(true);
          expect(isAnswerCorrect(q, !q.answer)).toBe(false);
        } else {
          expect(isAnswerCorrect(q, q.correctOrder)).toBe(true);
          expect(isAnswerCorrect(q, q.items)).toBe(false);
        }
      }
    }
  });

  it('respeta las preguntas desactivadas y añade las del profesor', () => {
    const pool: QuestionPool = {
      topics: [7],
      disabled: ['t7-1', 't7-2', 'y7-1'],
      custom: [{ id: 'c1', topic: 7, kind: 'VF', text: 'Caral está en Supe.', answer: true }]
    };
    expect(templatesForTopic(7, pool).map((t) => t.id)).toEqual(['o7', 'c1']);
    expect(describeQuestion('c1', pool)).toBe('Caral está en Supe.');
    expect(describeQuestion('t7-1', pool)).toContain('Caral');
  });

  it('evita repetir preguntas ya respondidas mientras haya otras', () => {
    const first = pickQuestions(GUEST_POOL, [58], 2, new SeededRng('x'));
    const second = pickQuestions(GUEST_POOL, [58], 2, new SeededRng('y'), first.map((q) => q.id));
    expect(second.some((q) => first.some((f) => f.id === q.id))).toBe(false);
  });

  it('las hojas de la Crónica van primero a los temas menos vistos', () => {
    const pool: QuestionPool = { topics: [7, 8, 9, 10], disabled: [], custom: [] };
    expect(pickCronicaTopics(pool, [], {}, 2)).toEqual([7, 8]);
    expect(pickCronicaTopics(pool, [8], { 7: 2 }, 2)).toEqual([9, 10]);
  });
});

describe('sala de preguntas', () => {
  it('3 preguntas de las hojas recientes; los errores bajan la calidad del cofre', async () => {
    const { createQuizRoom, prepareQuiz, answerQuiz } = await import('../rules/quizRules');
    const quiz = createQuizRoom('q1');
    const qs = prepareQuiz(quiz, GUEST_POOL, [1, 7, 8, 30], []);
    expect(qs).toHaveLength(3);
    expect(qs.every((q) => [7, 8, 30].includes(q.topic))).toBe(true);
    // la misma sala no cambia de preguntas al volver a abrirla
    expect(prepareQuiz(quiz, GUEST_POOL, [50], [])).toBe(qs);

    const right = (i: number) => {
      const q = qs[i];
      return q.kind === 'MC' ? q.correctIndex : q.kind === 'VF' ? q.answer : q.correctOrder;
    };
    const wrong = (i: number) => {
      const q = qs[i];
      return q.kind === 'MC' ? (q.correctIndex + 1) % q.options.length : q.kind === 'VF' ? !q.answer : q.items;
    };
    expect(answerQuiz(quiz, right(0))).toBe(true);
    expect(answerQuiz(quiz, wrong(1))).toBe(false);
    expect(quiz.solved).toBe(false);
    answerQuiz(quiz, right(2));
    expect(quiz.solved).toBe(true);
    expect(quiz.mistakes).toBe(1);
    expect(quiz.chestTier).toBe('RARO');
    expect(quiz.results.map((r) => r.correct)).toEqual([true, false, true]);
  });
});
