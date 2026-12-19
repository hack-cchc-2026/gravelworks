import type { Currency } from '../itemizado/money';
import { lineSubtotal, roundMoney, type Apu } from '../presupuesto/apu';
import { PROJECT_TYPE_LABEL, REFERENCE_UF, type BaseLine, type BasePartida, type BaseProject, type ProjectType } from './base';

/**
 * Engine of «Comparar con proyectos similares». Pure and deterministic: no clock, no network, no AI model. The same
 * project and the same base always give the same numbers, and every number lists the works it comes from.
 */

/** What is known of the project being compared. A field that is `null` is not known and does not count in the score. */
export type Target = {
  type: ProjectType | null;
  areaM2: number | null;
  floors: number | null;
  region: string | null;
};

export type EngineOptions = {
  /** Value of the UF today, in pesos. Defaults to `DEFAULT_UF_TODAY`, an example value. */
  ufToday?: number;
  /** Year "today" falls in, to measure how old a work is. Defaults to `DEFAULT_YEAR`. */
  currentYear?: number;
  /** Works scoring below this are not used. */
  minScore?: number;
};

/** Value of the UF the app starts with. It is an example value: the person edits it with the one of the day. */
export const DEFAULT_UF_TODAY = REFERENCE_UF;
export const DEFAULT_YEAR = 2026;
/** A work needs at least this score (0 to 100) to count as comparable. */
export const MIN_SCORE = 40;
/** Fewer works than this and nothing is estimated: the app never invents. */
export const MIN_COMPARABLES = 2;
export const INSUFFICIENT_LABEL = 'Sin comparables suficientes';

const settings = (options: EngineOptions | undefined) => ({
  ufToday: options?.ufToday !== undefined && options.ufToday > 0 ? options.ufToday : DEFAULT_UF_TODAY,
  currentYear: options?.currentYear ?? DEFAULT_YEAR,
  minScore: options?.minScore ?? MIN_SCORE,
});

// ----------------------------------------------------------------------------------------------- similarity

export type FactorKey = 'tipo' | 'area' | 'pisos' | 'region' | 'antiguedad';

export type Factor = {
  key: FactorKey;
  label: string;
  /** Points this factor can give, after sharing 100 among the factors that are known. 0 when it is not known. */
  max: number;
  points: number;
  /** One line that says why. */
  text: string;
};

export type SimilarProject = {
  project: BaseProject;
  /** 0 to 100: the sum of the points of the factors. */
  score: number;
  factors: Factor[];
};

/** Weights before sharing 100 among the known factors. */
const WEIGHTS: Record<FactorKey, number> = { tipo: 30, area: 25, pisos: 15, region: 15, antiguedad: 15 };
const FACTOR_LABEL: Record<FactorKey, string> = { tipo: 'Tipo', area: 'm² construidos', pisos: 'Pisos', region: 'Región', antiguedad: 'Antigüedad' };
const FACTOR_ORDER: FactorKey[] = ['tipo', 'area', 'pisos', 'region', 'antiguedad'];

/** Types that are alike without being the same: half a point for housing against housing, a quarter for the rest. */
const TYPE_AFFINITY: [ProjectType, ProjectType, number][] = [
  ['vivienda-social', 'edificio-habitacional', 0.5],
  ['edificio-habitacional', 'oficinas', 0.25],
  ['oficinas', 'colegio', 0.25],
];

function typeAffinity(a: ProjectType, b: ProjectType): number {
  if (a === b) return 1;
  const found = TYPE_AFFINITY.find(([x, y]) => (x === a && y === b) || (x === b && y === a));
  return found ? found[2] : 0;
}

const ZONES: Record<string, string[]> = {
  norte: ['Arica y Parinacota', 'Tarapacá', 'Antofagasta', 'Atacama', 'Coquimbo'],
  centro: ['Valparaíso', 'Metropolitana', "O'Higgins", 'Maule', 'Ñuble'],
  sur: ['Biobío', 'La Araucanía', 'Los Ríos', 'Los Lagos'],
  austral: ['Aysén', 'Magallanes'],
};

function zoneOf(region: string): string | null {
  return Object.keys(ZONES).find((zone) => ZONES[zone].includes(region)) ?? null;
}

const numberFormat = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 });
const fmt = (value: number) => numberFormat.format(value);

/** How close two sizes are, 1 when equal and 0 when one is four times the other or more. */
function sizeCloseness(a: number, b: number): number {
  if (a <= 0 || b <= 0) return 0;
  return Math.max(0, 1 - Math.abs(Math.log(a / b)) / Math.log(4));
}

function floorsCloseness(a: number, b: number): number {
  return Math.max(0, 1 - Math.abs(a - b) / Math.max(a, b, 1));
}

/** Shares 100 among the weights without losing a point to rounding (largest remainder). */
function shareOf100(weights: Partial<Record<FactorKey, number>>): Record<FactorKey, number> {
  const keys = FACTOR_ORDER.filter((key) => (weights[key] ?? 0) > 0);
  const total = keys.reduce((sum, key) => sum + (weights[key] ?? 0), 0);
  const result: Record<FactorKey, number> = { tipo: 0, area: 0, pisos: 0, region: 0, antiguedad: 0 };
  if (total === 0) return result;
  const raw = keys.map((key) => ({ key, exact: ((weights[key] ?? 0) / total) * 100 }));
  for (const item of raw) result[item.key] = Math.floor(item.exact);
  let left = 100 - raw.reduce((sum, item) => sum + Math.floor(item.exact), 0);
  const byRemainder = [...raw].sort((a, b) => b.exact - Math.floor(b.exact) - (a.exact - Math.floor(a.exact)));
  for (const item of byRemainder) {
    if (left <= 0) break;
    result[item.key] += 1;
    left -= 1;
  }
  return result;
}

type Closeness = { closeness: number; text: string } | null;

function closenessOf(key: FactorKey, target: Target, project: BaseProject, currentYear: number): Closeness {
  switch (key) {
    case 'tipo': {
      if (!target.type) return null;
      const closeness = typeAffinity(target.type, project.type);
      const name = PROJECT_TYPE_LABEL[project.type].toLowerCase();
      const own = PROJECT_TYPE_LABEL[target.type].toLowerCase();
      if (closeness === 1) return { closeness, text: `mismo tipo (${name})` };
      if (closeness > 0) return { closeness, text: `tipo parecido (${name} frente a ${own})` };
      return { closeness, text: `otro tipo (${name} frente a ${own})` };
    }
    case 'area': {
      if (target.areaM2 === null || target.areaM2 <= 0) return null;
      return { closeness: sizeCloseness(target.areaM2, project.areaM2), text: `${fmt(project.areaM2)} m² frente a ${fmt(target.areaM2)} m²` };
    }
    case 'pisos': {
      if (target.floors === null || target.floors <= 0) return null;
      return { closeness: floorsCloseness(target.floors, project.floors), text: `${project.floors} pisos frente a ${target.floors}` };
    }
    case 'region': {
      if (!target.region) return null;
      if (target.region === project.region) return { closeness: 1, text: `misma región (${project.region})` };
      const zone = zoneOf(project.region);
      if (zone !== null && zone === zoneOf(target.region)) return { closeness: 0.5, text: `misma zona del país (${project.region} frente a ${target.region})` };
      return { closeness: 0, text: `otra zona del país (${project.region} frente a ${target.region})` };
    }
    case 'antiguedad': {
      const age = Math.max(0, currentYear - project.closeYear);
      const years = age === 0 ? 'este año' : age === 1 ? 'hace 1 año' : `hace ${age} años`;
      return { closeness: Math.max(0, 1 - age / 6), text: `cerró en ${project.closeYear}, ${years}` };
    }
  }
}

const MISSING_TEXT: Record<FactorKey, string> = {
  tipo: 'sin tipo definido en tu proyecto: no cuenta',
  area: 'sin m² definidos en tu proyecto: no cuenta',
  pisos: 'sin pisos definidos en tu proyecto: no cuenta',
  region: 'sin región definida en tu proyecto: no cuenta',
  antiguedad: '',
};

/**
 * Every work of the base with its score from 0 to 100, best first (ties: the newest, then the code).
 * The score adds the points of five factors: tipo (30), m² construidos (25), pisos (15), región (15) and antigüedad
 * (15). A factor the project does not define is left out and its points go to the others, so the total is still 100.
 */
export function similarProjects(target: Target, base: readonly BaseProject[], options?: EngineOptions): SimilarProject[] {
  const { currentYear } = settings(options);
  const results = base.map((project) => {
    const closeness = Object.fromEntries(FACTOR_ORDER.map((key) => [key, closenessOf(key, target, project, currentYear)])) as Record<FactorKey, Closeness>;
    const weights: Partial<Record<FactorKey, number>> = {};
    for (const key of FACTOR_ORDER) if (closeness[key]) weights[key] = WEIGHTS[key];
    const max = shareOf100(weights);
    const factors: Factor[] = FACTOR_ORDER.map((key) => {
      const item = closeness[key];
      if (!item) return { key, label: FACTOR_LABEL[key], max: 0, points: 0, text: MISSING_TEXT[key] };
      return { key, label: FACTOR_LABEL[key], max: max[key], points: Math.round(max[key] * item.closeness), text: item.text };
    });
    return { project, score: factors.reduce((sum, factor) => sum + factor.points, 0), factors };
  });
  return results.sort((a, b) => b.score - a.score || b.project.closeYear - a.project.closeYear || a.project.code.localeCompare(b.project.code));
}

// --------------------------------------------------------------------------------------------- name matching

const STOPWORDS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'con', 'en', 'y', 'e', 'para', 'a', 'un', 'una', 'cm', 'mm', 'm', 'm2', 'm3', 'tipo', 'por']);

/** Words that say what a partida is made of: two partidas with different ones are not the same partida. */
const MATERIALS = new Set(['hormigon', 'albanileria', 'madera', 'acero', 'yeso', 'carton', 'aluminio', 'pvc', 'ladrillo', 'metalcon']);

function singular(word: string): string {
  if (word.length > 4 && word.endsWith('es') && /[rlnz]$/.test(word.slice(0, -2))) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

/**
 * The words of a partida name that say what it is: lower case, without tildes, without dimensions ("e=20 cm", "30×30"),
 * without small words and in the singular. "Muro de hormigón e=20 cm" gives ["muro", "hormigon"].
 */
export function normalizeName(text: string): string[] {
  const words = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 1 && !/\d/.test(word) && !STOPWORDS.has(word))
    .map(singular);
  return [...new Set(words)];
}

/** Minimum similarity of two names (0 to 1) to be the same partida. */
const MIN_NAME_SCORE = 0.4;

/**
 * How alike two partida names are, 0 to 1. They must start with the same word (the thing: "muro", "puerta") and not be
 * made of different materials; then the score is how much of the shorter name the other one covers (70 %) and the
 * share of all their words they have in common (30 %), so "Losa e=15 cm" fits "Losa de entrepiso de hormigón armado".
 */
export function nameSimilarity(a: string, b: string): number {
  const wordsA = normalizeName(a);
  const wordsB = normalizeName(b);
  if (wordsA.length === 0 || wordsB.length === 0 || wordsA[0] !== wordsB[0]) return 0;
  const materialsA = wordsA.filter((word) => MATERIALS.has(word));
  const materialsB = wordsB.filter((word) => MATERIALS.has(word));
  if (materialsA.length > 0 && materialsB.length > 0 && !materialsA.some((word) => materialsB.includes(word))) return 0;
  const common = wordsA.filter((word) => wordsB.includes(word)).length;
  return 0.7 * (common / Math.min(wordsA.length, wordsB.length)) + 0.3 * (common / new Set([...wordsA, ...wordsB]).size);
}

const sameUnit = (a: string, b: string) => a.trim().toUpperCase() === b.trim().toUpperCase();

/** The partida of a work that is the row's: same unit and a similar name. The most similar one when several fit. */
export function findPartida(row: PartidaRef, project: BaseProject): BasePartida | null {
  let best: { partida: BasePartida; score: number } | null = null;
  for (const partida of project.partidas) {
    if (!sameUnit(partida.uom, row.uom)) continue;
    const score = nameSimilarity(row.name, partida.name);
    if (score >= MIN_NAME_SCORE && (!best || score > best.score)) best = { partida, score };
  }
  return best?.partida ?? null;
}

// -------------------------------------------------------------------------------------------- unit price

/** What the engine needs of an itemizado row. */
export type PartidaRef = { name: string; uom: string };

export type PriceContribution = {
  project: BaseProject;
  partida: BasePartida;
  /** Score of the work (0 to 100): also its weight in the median. */
  score: number;
  /** Unit price in pesos of the day the budget closed. */
  priceThen: number;
  /** The same price in pesos of today: `priceThen` times today's UF over the UF of that day. */
  priceToday: number;
};

export type UnitPriceEstimate = {
  status: 'ok';
  /** Median of the prices in pesos of today, weighted by the score of each work. */
  median: number;
  min: number;
  max: number;
  /** How many works give a price. */
  n: number;
  sources: PriceContribution[];
  /** The most similar work that has the partida, with its lines readjusted to today (in pesos). */
  closest: { source: PriceContribution; lines: BaseLine[]; total: number };
  ufToday: number;
};

export type NoEstimate = { status: 'insufficient'; label: typeof INSUFFICIENT_LABEL; found: number };

/** The price in pesos of the day a budget closed, in pesos of today by the change of the UF. */
export function adjustByUf(amount: number, ufThen: number, ufToday: number): number {
  return (amount * ufToday) / ufThen;
}

/**
 * The value that leaves half of the weight at each side. When the weight splits exactly in half the value is the mean
 * of the two in the middle. `null` for an empty list or one without weight.
 */
export function weightedMedian(items: readonly { value: number; weight: number }[]): number | null {
  const sorted = items.filter((item) => item.weight > 0).sort((a, b) => a.value - b.value);
  const total = sorted.reduce((sum, item) => sum + item.weight, 0);
  if (sorted.length === 0 || total <= 0) return null;
  let cumulative = 0;
  for (let index = 0; index < sorted.length; index += 1) {
    cumulative += sorted[index].weight;
    if (Math.abs(cumulative - total / 2) < 1e-9 && index + 1 < sorted.length) return (sorted[index].value + sorted[index + 1].value) / 2;
    if (cumulative > total / 2) return sorted[index].value;
  }
  return sorted[sorted.length - 1].value;
}

const clpTotal = (lines: readonly Pick<BaseLine, 'yield' | 'price'>[]) => roundMoney(lines.reduce((sum, line) => sum + lineSubtotal(line, 'CLP'), 0), 'CLP');

/**
 * Estimates the unit price of a row from the works of the base that are similar to the target and have the same
 * partida (same unit, alike name). Each price is brought to pesos of today with the UF of its day and today's. With fewer
 * than `MIN_COMPARABLES` works it returns «Sin comparables suficientes».
 */
export function estimateUnitPrice(row: PartidaRef, target: Target, base: readonly BaseProject[], options?: EngineOptions): UnitPriceEstimate | NoEstimate {
  const { ufToday, minScore } = settings(options);
  const sources: PriceContribution[] = [];
  for (const { project, score } of similarProjects(target, base, options)) {
    if (score < minScore) continue;
    const partida = findPartida(row, project);
    if (!partida) continue;
    const priceThen = clpTotal(partida.lines);
    sources.push({ project, partida, score, priceThen, priceToday: roundMoney(adjustByUf(priceThen, project.uf, ufToday), 'CLP') });
  }
  if (sources.length < MIN_COMPARABLES) return { status: 'insufficient', label: INSUFFICIENT_LABEL, found: sources.length };

  const median = weightedMedian(sources.map((source) => ({ value: source.priceToday, weight: source.score })));
  if (median === null) return { status: 'insufficient', label: INSUFFICIENT_LABEL, found: sources.length };
  const prices = sources.map((source) => source.priceToday);
  const nearest = sources[0];
  const lines = nearest.partida.lines.map((line) => ({ ...line, price: roundMoney(adjustByUf(line.price, nearest.project.uf, ufToday), 'CLP') }));
  return {
    status: 'ok',
    median: roundMoney(median, 'CLP'),
    min: Math.min(...prices),
    max: Math.max(...prices),
    n: sources.length,
    sources,
    closest: { source: nearest, lines, total: clpTotal(lines) },
    ufToday,
  };
}

/** How far a price is from the estimate, as a percentage of the estimate (positive when it is higher). */
export function differencePercent(price: number, estimate: number): number | null {
  return estimate > 0 ? ((price - estimate) / estimate) * 100 : null;
}

export type RangeCheck = 'below' | 'inside' | 'above';

/** Where a price falls against the range of the estimate. */
export function checkRange(price: number, estimate: { min: number; max: number }): RangeCheck {
  if (price < estimate.min) return 'below';
  return price > estimate.max ? 'above' : 'inside';
}

// ------------------------------------------------------------------------------- considerations of the project

export type MetricSource = {
  project: BaseProject;
  score: number;
  /** The figure as the work had it ("14,5 %", 22 months, UF per m²). */
  raw: number;
  /** The figure after the adjustment of this metric (the same for percentages, scaled for the plazo, in pesos for cost). */
  value: number;
};

export type Metric = { value: number; min: number; max: number; n: number; sources: MetricSource[] };

export type Considerations = {
  /** Works that score enough to be used. */
  comparables: number;
  /** Each one is `null` when there are not enough works (or, for the plazo, no m²). */
  gg: Metric | null;
  utilidades: Metric | null;
  plazoMeses: Metric | null;
  /** Net cost per built m², in pesos of today. */
  costoPorM2: Metric | null;
};

function metricOf(sources: MetricSource[]): Metric | null {
  if (sources.length < MIN_COMPARABLES) return null;
  const median = weightedMedian(sources.map((source) => ({ value: source.value, weight: source.score })));
  if (median === null) return null;
  const values = sources.map((source) => source.value);
  return { value: median, min: Math.min(...values), max: Math.max(...values), n: sources.length, sources };
}

/**
 * The typical gastos generales and utilidades, the plazo and the net cost per m² of the works that are similar:
 * the median weighted by the score, with its range and the works it comes from.
 * - the plazo scales each work's months by the square root of the ratio of m² (a bigger work takes longer, but not in proportion);
 * - the cost per m² is the net total in UF over its m², in pesos of today (UF of today).
 */
export function projectConsiderations(target: Target, base: readonly BaseProject[], options?: EngineOptions): Considerations {
  const { ufToday, minScore } = settings(options);
  const comparable = similarProjects(target, base, options).filter(({ score }) => score >= minScore);
  const pick = (value: (project: BaseProject) => { raw: number; value: number }) =>
    metricOf(comparable.map(({ project, score }) => ({ project, score, ...value(project) })));
  const area = target.areaM2 !== null && target.areaM2 > 0 ? target.areaM2 : null;
  return {
    comparables: comparable.length,
    gg: pick((project) => ({ raw: project.ggPercent, value: project.ggPercent })),
    utilidades: pick((project) => ({ raw: project.utilidadesPercent, value: project.utilidadesPercent })),
    plazoMeses: area === null ? null : pick((project) => ({ raw: project.months, value: project.months * Math.sqrt(area / project.areaM2) })),
    costoPorM2: pick((project) => ({ raw: project.netoUf / project.areaM2, value: (project.netoUf / project.areaM2) * ufToday })),
  };
}

// ------------------------------------------------------------------------------------------- using an APU

const ORIGIN_PREFIX = 'Comparado con ';

/** What the person is told about where an APU came from. */
export function originText(n: number): string {
  return `${ORIGIN_PREFIX}${n} obras similares (datos de ejemplo)`;
}

/** Whether an APU says it came from the comparison with similar projects. */
export function originEsSimilar(origin: string | undefined): boolean {
  return origin !== undefined && origin.startsWith(ORIGIN_PREFIX);
}

/** An amount in pesos in the currency of the project. UF keeps four decimals so a cheap line does not round to zero. */
export function fromPesos(amount: number, currency: Currency, ufToday: number): number {
  return currency === 'CLP' ? roundMoney(amount, 'CLP') : Math.round((amount / ufToday) * 10000) / 10000;
}

/** An amount of the project in pesos: UF is multiplied by today's UF. */
export function toPesos(amount: number, currency: Currency, ufToday: number): number {
  return currency === 'CLP' ? amount : amount * ufToday;
}

/** The APU of the most similar work, readjusted, as an APU of the project in its currency. */
export function apuFromEstimate(estimate: UnitPriceEstimate, currency: Currency, makeId: () => string): Apu {
  return {
    origin: originText(estimate.n),
    lines: estimate.closest.lines.map((line) => ({ ...line, id: makeId(), price: fromPesos(line.price, currency, estimate.ufToday) })),
  };
}

/** What the person decides when the row already has a price typed by hand. */
export type PriceChoice = 'keep' | 'replace';

/**
 * What using an APU changes. The APU is always written. The price of the row is written only when it was the old APU's
 * (or there was none) or when the person asked to replace the one typed by hand; a manual price is never replaced by
 * itself. `asksAboutPrice` is true when that choice has to be offered.
 */
export function planUse(source: 'apu' | 'manual' | 'diverged' | 'unapplied' | 'none', choice: PriceChoice | null): { asksAboutPrice: boolean; writePrice: boolean } {
  const manual = source === 'manual' || source === 'diverged';
  if (!manual) return { asksAboutPrice: false, writePrice: true };
  return { asksAboutPrice: true, writePrice: choice === 'replace' };
}
