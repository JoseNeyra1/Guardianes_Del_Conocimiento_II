import { HIST_TOPICS, TOPIC_BY_ID, formatYear, type HistEvent } from '../data/history';

/**
 * GENERADOR DE PREGUNTAS (v0.5.0). Reglas puras, sin Phaser ni red.
 * - Preguntas base del banco (t<tema>-<n>) y preguntas propias del profesor (c<id>).
 * - Variantes generadas desde los hechos fechados: "¿En qué año…?" (y<tema>-<n>) y
 *   "Ordena en el tiempo" (o<tema>). Cada partida baraja opciones y elige hechos distintos.
 */

export type QuestionKind = 'MC' | 'VF' | 'ORDER';

/** Pregunta creada o editada por el profesor (viene de la base de datos). */
export interface CustomQuestion {
  id: string;
  topic: number;
  kind: QuestionKind;
  text: string;
  /** MC: la primera es la correcta. */
  options?: string[];
  answer?: boolean;
  /** ORDER: en el orden correcto. */
  items?: string[];
}

/** Lo que el juego sabe de la clase: temas activos, preguntas desactivadas y propias. */
export interface QuestionPool {
  topics: number[];
  disabled: string[];
  custom: CustomQuestion[];
}

export type AskedQuestion =
  | { id: string; topic: number; kind: 'MC'; text: string; options: string[]; correctIndex: number }
  | { id: string; topic: number; kind: 'VF'; text: string; answer: boolean }
  | { id: string; topic: number; kind: 'ORDER'; text: string; items: string[]; correctOrder: string[] };

export interface Rng {
  next(): number;
}

export const GUEST_POOL: QuestionPool = { topics: HIST_TOPICS.map((t) => t.id), disabled: [], custom: [] };

const ORDER_TEXT = 'Ordena estos hechos del más antiguo al más reciente.';

function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Plantilla sin barajar: lo que luego se convierte en AskedQuestion. */
type Template =
  | { id: string; topic: number; kind: 'MC'; text: string; options: string[] }
  | { id: string; topic: number; kind: 'VF'; text: string; answer: boolean }
  | { id: string; topic: number; kind: 'ORDER'; text: string; items: string[] }
  | { id: string; topic: number; kind: 'YEAR'; text: string; event: HistEvent };

/** Hechos con los que se arma una pregunta de ordenar: los del tema y, si faltan, los de su bloque. */
function orderCandidates(topicId: number): HistEvent[] {
  const topic = TOPIC_BY_ID[topicId];
  if (!topic) return [];
  const own = topic.events;
  if (own.length >= 3) return own;
  const block = HIST_TOPICS.filter((t) => t.block === topic.block && t.id !== topicId).flatMap((t) => t.events);
  return [...own, ...block];
}

function uniqueYears(events: HistEvent[]): HistEvent[] {
  const seen = new Set<number>();
  return events.filter(([, y]) => (seen.has(y) ? false : (seen.add(y), true)));
}

/** Todas las plantillas posibles de un tema (sin las desactivadas). */
export function templatesForTopic(topicId: number, pool: QuestionPool): Template[] {
  const topic = TOPIC_BY_ID[topicId];
  const off = new Set(pool.disabled);
  const out: Template[] = [];
  if (topic) {
    topic.questions.forEach((q, i) => {
      const id = `t${topicId}-${i + 1}`;
      if (q.kind === 'MC') out.push({ id, topic: topicId, kind: 'MC', text: q.text, options: q.options });
      else out.push({ id, topic: topicId, kind: 'VF', text: q.text, answer: q.answer });
    });
    topic.events.forEach((ev, i) => {
      out.push({ id: `y${topicId}-${i + 1}`, topic: topicId, kind: 'YEAR', text: `¿En qué año ocurrió: ${ev[0]}?`, event: ev });
    });
    if (uniqueYears(orderCandidates(topicId)).length >= 3) {
      out.push({ id: `o${topicId}`, topic: topicId, kind: 'ORDER', text: ORDER_TEXT, items: [] });
    }
  }
  for (const c of pool.custom) {
    if (c.topic !== topicId) continue;
    if (c.kind === 'MC' && c.options && c.options.length >= 2) {
      out.push({ id: c.id, topic: topicId, kind: 'MC', text: c.text, options: c.options });
    } else if (c.kind === 'VF' && typeof c.answer === 'boolean') {
      out.push({ id: c.id, topic: topicId, kind: 'VF', text: c.text, answer: c.answer });
    } else if (c.kind === 'ORDER' && c.items && c.items.length >= 2) {
      out.push({ id: c.id, topic: topicId, kind: 'ORDER', text: c.text, items: c.items });
    }
  }
  return out.filter((t) => !off.has(t.id));
}

/** Años distractores cercanos al correcto, distintos entre sí. */
function yearDistractors(year: number, rng: Rng): number[] {
  const span = year < 0 ? 400 : year < 1500 ? 120 : year < 1800 ? 40 : 12;
  const others = new Set<number>();
  let guard = 0;
  while (others.size < 3 && guard++ < 200) {
    const delta = Math.max(1, Math.round(rng.next() * span));
    const cand = year + (rng.next() < 0.5 ? -delta : delta);
    if (cand !== year && cand !== 0 && (year > 0 ? cand <= 2026 : true)) others.add(cand);
  }
  return [...others];
}

function materialize(t: Template, rng: Rng): AskedQuestion {
  if (t.kind === 'MC') {
    const correct = t.options[0];
    const options = shuffle(t.options, rng);
    return { id: t.id, topic: t.topic, kind: 'MC', text: t.text, options, correctIndex: options.indexOf(correct) };
  }
  if (t.kind === 'VF') return { id: t.id, topic: t.topic, kind: 'VF', text: t.text, answer: t.answer };
  if (t.kind === 'YEAR') {
    const year = t.event[1];
    const all = shuffle([year, ...yearDistractors(year, rng)], rng);
    return {
      id: t.id,
      topic: t.topic,
      kind: 'MC',
      text: t.text,
      options: all.map(formatYear),
      correctIndex: all.indexOf(year)
    };
  }
  // ORDER: propia del profesor (items fijos) o generada desde los hechos
  let correctOrder: string[];
  if (t.items.length > 0) {
    correctOrder = t.items.slice(0, 4);
  } else {
    const picked = shuffle(uniqueYears(orderCandidates(t.topic)), rng).slice(0, 4);
    picked.sort((a, b) => a[1] - b[1]);
    correctOrder = picked.map(([label]) => label);
  }
  let items = shuffle(correctOrder, rng);
  if (items.every((x, i) => x === correctOrder[i])) items = [...items.slice(1), items[0]];
  return { id: t.id, topic: t.topic, kind: 'ORDER', text: t.text, items, correctOrder };
}

/**
 * Elige `count` preguntas de los temas dados, sin repetir id, evitando las de `avoidIds`
 * (ya respondidas en la partida) mientras haya otras. Mezcla los formatos.
 */
export function pickQuestions(
  pool: QuestionPool,
  topicIds: number[],
  count: number,
  rng: Rng,
  avoidIds: readonly string[] = []
): AskedQuestion[] {
  const topics = topicIds.filter((id) => pool.topics.includes(id));
  const source = topics.length > 0 ? topics : pool.topics;
  let all = source.flatMap((id) => templatesForTopic(id, pool));
  if (all.length === 0) all = pool.topics.flatMap((id) => templatesForTopic(id, pool));
  const avoid = new Set(avoidIds);
  const fresh = shuffle(all.filter((t) => !avoid.has(t.id)), rng);
  const used = shuffle(all.filter((t) => avoid.has(t.id)), rng);

  const chosen: Template[] = [];
  const kindsUsed = new Set<string>();
  // 1ª pasada: un formato distinto cada vez; 2ª: lo que quede
  for (const pass of [0, 1]) {
    for (const t of [...fresh, ...used]) {
      if (chosen.length >= count) break;
      if (chosen.some((c) => c.id === t.id)) continue;
      if (pass === 0 && kindsUsed.has(t.kind)) continue;
      chosen.push(t);
      kindsUsed.add(t.kind);
    }
  }
  return shuffle(chosen, rng).map((t) => materialize(t, rng));
}

export function isAnswerCorrect(q: AskedQuestion, answer: number | boolean | string[]): boolean {
  if (q.kind === 'MC') return answer === q.correctIndex;
  if (q.kind === 'VF') return answer === q.answer;
  return Array.isArray(answer) && answer.length === q.correctOrder.length && answer.every((x, i) => x === q.correctOrder[i]);
}

/** Texto corto de una pregunta por id (panel del profesor: "más falladas"). */
export function describeQuestion(id: string, pool: QuestionPool): string {
  const m = /^([tyo])(\d+)(?:-(\d+))?$/.exec(id);
  if (m) {
    const topic = TOPIC_BY_ID[Number(m[2])];
    if (!topic) return id;
    if (m[1] === 't') return topic.questions[Number(m[3]) - 1]?.text ?? id;
    if (m[1] === 'y') {
      const ev = topic.events[Number(m[3]) - 1];
      return ev ? `¿En qué año ocurrió: ${ev[0]}?` : id;
    }
    return `${ORDER_TEXT} (tema ${topic.id})`;
  }
  return pool.custom.find((c) => c.id === id)?.text ?? id;
}

/**
 * Temas para las hojas nuevas de la Crónica: los activos que aún no tiene la partida,
 * primero los que el alumno ha visto menos veces y, a igualdad, en orden del temario.
 */
export function pickCronicaTopics(
  pool: { readonly topics: readonly number[] },
  owned: readonly number[],
  seenCounts: Record<number, number>,
  n: number
): number[] {
  const candidates = [...pool.topics]
    .filter((id) => TOPIC_BY_ID[id] && !owned.includes(id))
    .sort((a, b) => (seenCounts[a] ?? 0) - (seenCounts[b] ?? 0) || a - b);
  return candidates.slice(0, n);
}
