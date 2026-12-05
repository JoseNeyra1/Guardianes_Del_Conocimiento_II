import { TOPIC_BY_ID } from '../data/history';
import type { AskedQuestion } from '../rules/questionGen';
import { answerQuiz, type QuizRoomState } from '../rules/quizRules';
import { button, closeGamePanel, h, openGamePanel, refreshGamePanel } from './gamePanel';

/**
 * PANEL DE PREGUNTAS (v0.5.0): una pregunta a la vez. Tras responder se muestra si fue correcta,
 * la respuesta buena y un repaso corto del tema (la hoja de la Crónica).
 * Se puede cerrar con ESC: lo respondido queda guardado y la sala continúa donde iba.
 */

interface PanelState {
  /** Resultado de la última respuesta, mientras se muestra la corrección. */
  feedback: { correct: boolean; question: AskedQuestion } | null;
  order: string[] | null;
}

const KIND_LABEL: Record<AskedQuestion['kind'], string> = {
  MC: 'Elige la respuesta correcta',
  VF: '¿Verdadero o falso?',
  ORDER: 'Ordena en el tiempo'
};

function correctText(q: AskedQuestion): string {
  if (q.kind === 'MC') return q.options[q.correctIndex];
  if (q.kind === 'VF') return q.answer ? 'Verdadero' : 'Falso';
  return q.correctOrder.map((x, i) => `${i + 1}. ${x}`).join('   ');
}

export function openQuizPanel(
  quiz: QuizRoomState,
  onAnswered: (correct: boolean) => void,
  onFinished: () => void
): void {
  const state: PanelState = { feedback: null, order: null };
  const total = quiz.questions?.length ?? 0;

  const submit = (answer: number | boolean | string[]) => {
    const q = quiz.questions![quiz.index];
    const correct = answerQuiz(quiz, answer);
    state.feedback = { correct, question: q };
    state.order = null;
    onAnswered(correct);
    if (quiz.solved) onFinished();
    refreshGamePanel();
  };

  openGamePanel({
    title: '📜 Pilar de la Crónica',
    closable: true,
    render: (body) => {
      // ── Corrección de la última respuesta ──
      if (state.feedback) {
        const { correct, question } = state.feedback;
        body.appendChild(h('div', correct ? 'quiz-verdict quiz-ok' : 'quiz-verdict quiz-bad', correct ? '✔ ¡Correcto!' : '✘ Incorrecto'));
        if (!correct) {
          body.appendChild(h('p', 'gp-desc', `Respuesta correcta: ${correctText(question)}`));
        }
        const topic = TOPIC_BY_ID[question.topic];
        if (topic) {
          const box = h('div', 'quiz-review');
          box.appendChild(h('div', 'quiz-review-title', `Tema ${topic.id} · ${topic.title}`));
          box.appendChild(h('p', '', topic.summary));
          body.appendChild(box);
        }
        const last = quiz.solved;
        body.appendChild(
          button(last ? 'Ver resultado' : 'Siguiente pregunta', () => {
            state.feedback = null;
            refreshGamePanel();
          }, 'gp-btn gp-btn-primary')
        );
        return;
      }

      // ── Resultado final ──
      if (quiz.solved) {
        const ok = total - quiz.mistakes;
        const tierText =
          quiz.chestTier === 'EPICO' ? 'Épico' : quiz.chestTier === 'RARO' ? 'Raro' : 'Común';
        body.appendChild(h('div', 'quiz-verdict quiz-ok', `Acertaste ${ok} de ${total}`));
        body.appendChild(
          h('p', 'gp-desc', `El cofre se desbloqueó con calidad ${tierText}: ábrelo con [E]. Cada error baja un nivel la calidad del recurso de forja.`)
        );
        body.appendChild(
          button('Cerrar', () => {
            closeGamePanel(true);
          }, 'gp-btn gp-btn-primary')
        );
        return;
      }

      // ── Pregunta actual ──
      const q = quiz.questions![quiz.index];
      const topic = TOPIC_BY_ID[q.topic];
      body.appendChild(
        h('div', 'quiz-meta', `Pregunta ${quiz.index + 1} de ${total} · ${KIND_LABEL[q.kind]}${topic ? ` · Tema ${topic.id}: ${topic.title}` : ''}`)
      );
      body.appendChild(h('div', 'quiz-question', q.text));

      if (q.kind === 'MC') {
        const grid = h('div', 'quiz-options');
        q.options.forEach((opt, i) => grid.appendChild(button(`${'ABCD'[i]}) ${opt}`, () => submit(i), 'gp-btn quiz-option')));
        body.appendChild(grid);
      } else if (q.kind === 'VF') {
        const row = h('div', 'quiz-options quiz-vf');
        row.appendChild(button('✔ Verdadero', () => submit(true), 'gp-btn quiz-option'));
        row.appendChild(button('✘ Falso', () => submit(false), 'gp-btn quiz-option'));
        body.appendChild(row);
      } else {
        if (!state.order) state.order = [...q.items];
        const order = state.order;
        const list = h('div', 'quiz-order');
        order.forEach((item, i) => {
          const row = h('div', 'quiz-order-row');
          row.appendChild(h('span', 'quiz-order-n', `${i + 1}`));
          row.appendChild(h('span', 'quiz-order-text', item));
          const move = (to: number) => {
            [order[i], order[to]] = [order[to], order[i]];
            refreshGamePanel();
          };
          row.appendChild(button('▲', () => move(i - 1), 'gp-btn gp-btn-small', i === 0));
          row.appendChild(button('▼', () => move(i + 1), 'gp-btn gp-btn-small', i === order.length - 1));
          list.appendChild(row);
        });
        body.appendChild(h('p', 'login-hint', 'Arriba el más antiguo. Usa ▲ ▼ para mover cada hecho.'));
        body.appendChild(list);
        body.appendChild(button('Comprobar orden', () => submit([...order]), 'gp-btn gp-btn-primary'));
      }
      body.appendChild(h('p', 'login-hint', 'ESC para salir: lo que respondiste queda guardado.'));
    }
  });
}
