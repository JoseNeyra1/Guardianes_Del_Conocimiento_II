import type { CodexEntity } from '../../data/codexEntities';
import type { SeededRng } from '../prng';
import type { CronistaWall, MovablePedestalState, PuzzleFormatDef } from './types';

/**
 * v0.22.2: EL MURO DEL CRONISTA (inscripción con huecos). El pilar del norte tiene una frase con
 * K huecos (3 a 5) y en la sala hay M tablillas (M > K). Se carga una tablilla con [E] y se
 * encaja en el pilar: va al primer hueco libre. Si no es la que va ahí, cuenta como error y la
 * tablilla cae al suelo. Con todos los huecos llenos, el cofre se abre.
 *
 * Cómo se marcan los huecos: la frase se escribe con la palabra escondida entre llaves, por ejemplo
 * «La cultura {Paracas} tejió el {Manto Ritual}». `parseWallTemplate` separa el texto de los huecos;
 * así el profesor podrá escribir sus propias frases.
 */

export interface WallTemplateParts {
  parts: string[];
  gaps: string[];
}

/** Separa «texto {hueco} texto» en partes y huecos. Sin llaves balanceadas devuelve null. */
export function parseWallTemplate(text: string): WallTemplateParts | null {
  const parts: string[] = [];
  const gaps: string[] = [];
  let buf = '';
  let inGap = false;
  for (const ch of text) {
    if (ch === '{') {
      if (inGap) return null;
      parts.push(buf);
      buf = '';
      inGap = true;
    } else if (ch === '}') {
      if (!inGap || buf.trim() === '') return null;
      gaps.push(buf.trim());
      buf = '';
      inGap = false;
    } else buf += ch;
  }
  if (inGap) return null;
  parts.push(buf);
  return { parts, gaps };
}

/** La frase con los huecos ya llenos y `[ ___ ]` en los que faltan. */
export function renderWall(wall: CronistaWall, words: string[]): string {
  let out = wall.parts[0];
  for (let i = 0; i < wall.answers.length; i++) out += (i < wall.filled ? `«${words[i]}»` : '[ ___ ]') + wall.parts[i + 1];
  return out;
}

/** Campos de la ficha que pueden ser hueco (en el orden en que aparecen en la frase). */
type Field = 'name' | 'year' | 'period' | 'region' | 'relic';
const FIELD_ICON: Record<Field, string> = { name: '🏛️', year: '📅', period: '⏳', region: '🗺️', relic: '🏺' };

function fieldValue(e: CodexEntity, f: Field): string | undefined {
  switch (f) {
    case 'name':
      return e.shortName;
    case 'year':
      return e.yearLabel;
    case 'period':
      return e.periodName;
    case 'region':
      return e.region;
    case 'relic':
      return e.relicName;
  }
}

/** Arma la plantilla con llaves de una ficha: los campos de `gapFields` van entre llaves. */
export function entityTemplate(e: CodexEntity, gapFields: readonly Field[]): string {
  const w = (f: Field) => {
    const v = fieldValue(e, f) ?? '';
    return gapFields.includes(f) ? `{${v}}` : v;
  };
  const region = e.region ? `, en la ${w('region')}` : '';
  return `La cultura ${w('name')} nació hacia el ${w('year')}, en el periodo ${w('period')}${region}; dejó como reliquia ${w('relic')}.`;
}

/**
 * v0.25.3: la frase que escribió el profesor en la ficha («La cultura {Moche} modeló el {Huaco retrato}»).
 * Necesita de 3 a 5 huecos. Las tablillas de más salen de las otras fichas (sus huecos, nombres,
 * reliquias y años). Sin frase válida, la sala usa la plantilla de siempre.
 */
function buildFromPhrase(rng: SeededRng, e: CodexEntity, pool: readonly CodexEntity[]) {
  if (!e.wall) return null;
  const parsed = parseWallTemplate(e.wall);
  if (!parsed || parsed.gaps.length < 3 || parsed.gaps.length > 5 || new Set(parsed.gaps).size !== parsed.gaps.length) return null;
  const used = new Set(parsed.gaps);
  const candidates: string[] = [];
  for (const o of rng.shuffle(pool.filter((x) => x.id !== e.id))) {
    const words = [...(o.wall ? parseWallTemplate(o.wall)?.gaps ?? [] : []), o.shortName, o.relicName, o.yearLabel];
    for (const w of words) if (w && !used.has(w) && !candidates.includes(w)) candidates.push(w);
  }
  const extras = rng.shuffle(candidates).slice(0, rng.int(1, 2));
  if (extras.length === 0) return null;
  const tablets = rng.shuffle([...parsed.gaps.map((text, i) => ({ text, answer: i })), ...extras.map((text) => ({ text, answer: -1 }))]);
  const pedestals: MovablePedestalState[] = tablets.map((t, i) => ({
    id: `tab_${i}`,
    conceptId: `frase:${t.text}`,
    relicName: t.text,
    relicIcon: '📜',
    placedOnNode: null
  }));
  const answers = parsed.gaps.map((_, gi) => pedestals[tablets.findIndex((t) => t.answer === gi)].id);
  const wall: CronistaWall = { parts: parsed.parts, answers, filled: 0, hint: e.hint || e.hito };
  return { wall, pedestals, distractors: extras.length };
}

function buildForEntity(rng: SeededRng, e: CodexEntity, pool: readonly CodexEntity[], k: number) {
  const fields = (['name', 'year', 'period', 'region', 'relic'] as Field[]).filter((f) => fieldValue(e, f));
  if (fields.length < k) return null;
  const order: Field[] = ['name', 'year', 'period', 'region', 'relic'];
  const gapFields = rng.shuffle(fields).slice(0, k).sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const parsed = parseWallTemplate(entityTemplate(e, gapFields));
  if (!parsed || parsed.gaps.length !== k) return null;
  // Distractoras: el mismo campo de otra cultura, con otro texto
  const used = new Set(parsed.gaps);
  const extras: { field: Field; text: string }[] = [];
  const want = rng.int(1, 2);
  for (const f of rng.shuffle([...gapFields])) {
    for (const other of rng.shuffle(pool.filter((o) => o.id !== e.id))) {
      const v = fieldValue(other, f);
      if (!v || used.has(v)) continue;
      used.add(v);
      extras.push({ field: f, text: v });
      break;
    }
    if (extras.length >= want) break;
  }
  if (extras.length === 0) return null;
  const tablets = rng.shuffle([
    ...parsed.gaps.map((text, i) => ({ field: gapFields[i], text, answer: i })),
    ...extras.map((x) => ({ ...x, answer: -1 }))
  ]);
  const pedestals: MovablePedestalState[] = tablets.map((t, i) => ({
    id: `tab_${i}`,
    conceptId: `${t.field}:${t.text}`,
    relicName: t.text,
    relicIcon: FIELD_ICON[t.field],
    placedOnNode: null
  }));
  const answers = parsed.gaps.map((_, gi) => pedestals[tablets.findIndex((t) => t.answer === gi)].id);
  const wall: CronistaWall = { parts: parsed.parts, answers, filled: 0, hint: e.hint || e.hito };
  return { wall, pedestals, distractors: extras.length };
}

export const MURO: PuzzleFormatDef = {
  kind: 'MURO',
  title: 'Muro del Cronista',
  keyPageId: 'hoja_cronologia',
  distractors: true,

  build(rng, pool, n) {
    const k = Math.max(3, Math.min(5, n));
    for (const e of rng.shuffle([...pool])) {
      const built = buildFromPhrase(rng, e, pool) ?? buildForEntity(rng, e, pool, k);
      if (!built) continue;
      return {
        noteTitle: `EL MURO DEL CRONISTA (${built.wall.answers.length} huecos)`,
        noteText: `${renderWall(built.wall, [])}\n\nPista: ${built.wall.hint}.\n\nCarga las tablillas con [E] y encájalas en el pilar, en orden: cada una llena el primer hueco libre.`,
        nodes: [],
        pedestals: built.pedestals,
        wall: built.wall,
        distractors: built.distractors
      };
    }
    return null;
  },

  solvable(s) {
    const w = s.wall;
    if (!w || w.answers.length < 3 || w.parts.length !== w.answers.length + 1) return false;
    if (s.pedestals.length <= w.answers.length) return false;
    const ids = new Set(s.pedestals.map((p) => p.id));
    if (!w.answers.every((a) => ids.has(a)) || new Set(w.answers).size !== w.answers.length) return false;
    return new Set(s.pedestals.map((p) => p.relicName)).size === s.pedestals.length;
  }
};
