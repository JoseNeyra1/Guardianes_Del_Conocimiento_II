/**
 * BANCO DE HISTORIA (v0.5.0): los 78 temas del curso de Historia del Perú y el Mundo
 * (fuente: cursos/temario_cronol_gico_y_gu_a_completa_de_historia_del_per.md).
 * Lo usan el juego (salas de preguntas y hojas de la Crónica) y el panel del profesor.
 */

/** Hecho fechado para el generador de variantes. Año negativo = a. C. */
export type HistEvent = [label: string, year: number];

export type BaseQuestion =
  | { kind: 'MC'; text: string; options: [correct: string, ...wrong: string[]] }
  | { kind: 'VF'; text: string; answer: boolean };

export interface HistTopic {
  id: number;
  block: number;
  title: string;
  period: string;
  summary: string;
  events: HistEvent[];
  questions: BaseQuestion[];
}

export interface HistBlock {
  id: number;
  title: string;
  period: string;
}

export const T = (
  id: number,
  block: number,
  title: string,
  period: string,
  summary: string,
  events: HistEvent[],
  questions: BaseQuestion[]
): HistTopic => ({ id, block, title, period, summary, events, questions });

export const mc = (text: string, correct: string, ...wrong: string[]): BaseQuestion => ({
  kind: 'MC',
  text,
  options: [correct, ...wrong]
});

export const vf = (text: string, answer: boolean): BaseQuestion => ({ kind: 'VF', text, answer });
