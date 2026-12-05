import { TOPICS_A } from './topicsA';
import { TOPICS_B } from './topicsB';
import { TOPICS_C } from './topicsC';
import type { HistBlock, HistTopic } from './types';

export * from './types';

export const HIST_BLOCKS: HistBlock[] = [
  { id: 1, title: 'Fundamentos y Prehistoria', period: 'Orígenes – 3500 a. C.' },
  { id: 2, title: 'Perú Antiguo: Culturas Preincas e Incas', period: '3500 a. C. – 1532 d. C.' },
  { id: 3, title: 'Expansión Europea, Conquista y Guerras Civiles', period: 'Siglo XV – 1572' },
  { id: 4, title: 'Virreinato del Perú y Crisis del Siglo XVIII', period: '1542 – 1799' },
  { id: 5, title: 'Emancipación e Independencia del Perú', period: '1808 – 1826' },
  { id: 6, title: 'Perú Republicano: Siglo XIX', period: '1827 – 1899' },
  { id: 7, title: 'Perú y el Mundo: Siglos XX y XXI', period: '1899 – 2026' }
];

export const HIST_TOPICS: HistTopic[] = [...TOPICS_A, ...TOPICS_B, ...TOPICS_C];

export const TOPIC_BY_ID: Record<number, HistTopic> = Object.fromEntries(HIST_TOPICS.map((t) => [t.id, t]));

export const ALL_TOPIC_IDS: number[] = HIST_TOPICS.map((t) => t.id);

/** "3500 a. C." o "1532". */
export function formatYear(year: number): string {
  return year < 0 ? `${-year} a. C.` : String(year);
}
