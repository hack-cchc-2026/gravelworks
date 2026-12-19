import { UOM_LABEL } from '../../domain/quantityMatrix';
import type { ItemRow } from '../rows';
import { canonicalUnit, type TenderRow } from './columns';

/** A measured quantity of the project that a row of the licitación can point to. */
export type Candidate = {
  /** The key of the itemizado row (`priceKey(conditionId, qkey)`). */
  key: string;
  /** "Muro de hormigón e=20 cm · Largo · m": what the selector shows. */
  label: string;
  /** Text the similarity reads: the name of the partida and of the quantity. */
  text: string;
  /** The unit as the app writes it ("m²"). */
  unit: string;
};

export function candidatesOf(rows: readonly ItemRow[]): Candidate[] {
  return rows.map((row) => {
    const unit = UOM_LABEL[row.uom] ?? row.uom;
    return { key: row.key, label: `${row.name} · ${row.quantityName} · ${unit}`, text: `${row.name} ${row.quantityName}`, unit };
  });
}

/** Words that say nothing about which partida a line is. */
const STOPWORDS = new Set([
  'de', 'del', 'la', 'el', 'los', 'las', 'en', 'con', 'y', 'e', 'o', 'para', 'por', 'a', 'al', 'un', 'una', 'tipo', 'incl', 'incluye', 'segun', 'cm',
]);

/** Lower case, no accents, no plural: "Tabiques" and "tabique" are the same word. */
function stem(word: string): string {
  if (word.length > 4 && /(l|r|n|d|z)es$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s')) return word.slice(0, -1);
  return word;
}

export function tokens(text: string): string[] {
  const words = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word !== '' && !STOPWORDS.has(word))
    .map(stem);
  return [...new Set(words)];
}

/** From 0 to 1: the share of words two texts have in common (cosine of their word sets). */
export function textSimilarity(a: string, b: string): number {
  const left = tokens(a);
  const right = new Set(tokens(b));
  if (left.length === 0 || right.size === 0) return 0;
  const shared = left.filter((word) => right.has(word));
  // A match on numbers alone ("20", "10") says nothing: a word has to agree too.
  if (!shared.some((word) => /[a-z]/.test(word))) return 0;
  return shared.length / Math.sqrt(left.length * right.size);
}

/** The unit of the row against the unit of the candidate, written any way. */
export function sameUnit(tenderUnit: string, candidateUnit: string): boolean {
  return canonicalUnit(tenderUnit) === canonicalUnit(candidateUnit);
}

/** Below this, the best candidate is too far from the text to be offered. */
export const PROPOSAL_THRESHOLD = 0.3;
/** A candidate in another unit counts for half: it is offered only when the name matches very well. */
const OTHER_UNIT_WEIGHT = 0.5;

/**
 * The quantity most likely meant by a row, from the similarity of its description and of its unit, or `null` when
 * nothing is close enough. It is only a proposal: the person can always change it. A title never has one.
 */
export function proposeLink(row: Pick<TenderRow, 'description' | 'unit' | 'title'>, candidates: readonly Candidate[]): string | null {
  if (row.title) return null;
  let best: { key: string; score: number } | null = null;
  for (const candidate of candidates) {
    const similarity = textSimilarity(row.description, candidate.text);
    if (similarity === 0) continue;
    const score = similarity * (sameUnit(row.unit, candidate.unit) ? 1 : OTHER_UNIT_WEIGHT);
    if (score >= PROPOSAL_THRESHOLD && (best === null || score > best.score)) best = { key: candidate.key, score };
  }
  return best?.key ?? null;
}
