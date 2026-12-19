import type { Currency } from '../itemizado/money';

/** Where a public project is, from the tender to the finished work. */
export type Stage = 'licitacion' | 'adjudicado' | 'construccion' | 'terminado' | 'sin_adjudicar';

export const STAGES: readonly { id: Stage; label: string }[] = [
  { id: 'licitacion', label: 'En licitación' },
  { id: 'adjudicado', label: 'Adjudicado' },
  { id: 'construccion', label: 'En construcción' },
  { id: 'terminado', label: 'Terminado' },
  { id: 'sin_adjudicar', label: 'Cerrada sin adjudicar' },
];

export const STAGE_LABEL: Record<Stage, string> = Object.fromEntries(STAGES.map((s) => [s.id, s.label])) as Record<Stage, string>;

export function isStage(value: unknown): value is Stage {
  return STAGES.some((stage) => stage.id === value);
}

/** The stages a tender can reach by itself. «En construcción» and «Terminado» are only ever set by hand. */
export const TENDER_STAGES: readonly Stage[] = ['licitacion', 'adjudicado', 'sin_adjudicar'];

/**
 * A public work. Every field but `id`, `name` and `updatedAt` may be missing, and a missing one is not shown.
 * The state that Mercado Público reports (`tenderStage`) is kept apart from what a person set by hand
 * (`manualStage`, `progress`, `updatedAt`), so fetching the tender again never overwrites the manual part.
 */
export type PublicProject = {
  id: string;
  name: string;
  organismo?: string;
  region?: string;
  /** Tender code, as in "2405-109-LP26". */
  code?: string;
  /** Where the data comes from: the tender's public page, or another public source. */
  url?: string;
  /** Stage the tender is in at Mercado Público. */
  tenderStage?: Stage;
  /** Stage chosen by a person; wins over `tenderStage`. */
  manualStage?: Stage;
  /** Physical progress of the work, 0 to 100, written by hand. */
  progress?: number;
  /** Day (YYYY-MM-DD) the stage or the progress was last written by hand. */
  updatedAt?: string;
  /** Day (YYYY-MM-DD) the tender data was last read from Mercado Público. */
  fetchedAt?: string;
  closesAt?: string;
  awardedAt?: string;
  currency?: Currency;
  estimatedAmount?: number;
  awardedAmount?: number;
  supplier?: string;
};

/** The stage shown: the manual one if a person set it, otherwise the tender's. */
export function stageOf(project: Pick<PublicProject, 'manualStage' | 'tenderStage'>): Stage {
  return project.manualStage ?? project.tenderStage ?? 'licitacion';
}

export type StageFilter = Stage | 'todos';

export function countByStage(projects: readonly PublicProject[]): Record<Stage, number> {
  const counts: Record<Stage, number> = { licitacion: 0, adjudicado: 0, construccion: 0, terminado: 0, sin_adjudicar: 0 };
  for (const project of projects) counts[stageOf(project)] += 1;
  return counts;
}

export function filterByStage(projects: readonly PublicProject[], filter: StageFilter): readonly PublicProject[] {
  return filter === 'todos' ? projects : projects.filter((project) => stageOf(project) === filter);
}

/** Today as a calendar day in the local time zone. */
export function todayIso(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/** The public page of a tender at Mercado Público. */
export function fichaUrl(code: string): string {
  return `https://www.mercadopublico.cl/Procurement/Modules/RFB/DetailsAcquisition.aspx?idlicitacion=${encodeURIComponent(code)}`;
}

export function isProgress(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100;
}

/** What the form edits, all as text. */
export type FormValues = {
  code: string;
  name: string;
  organismo: string;
  region: string;
  stage: Stage;
  progress: string;
  estimatedAmount: string;
  awardedAmount: string;
  supplier: string;
  closesAt: string;
  awardedAt: string;
};

export const hasProgress = (stage: Stage): boolean => stage === 'construccion' || stage === 'terminado';

const clean = (text: string): string | undefined => {
  const trimmed = text.trim();
  return trimmed === '' ? undefined : trimmed;
};

function amountOf(text: string): number | undefined {
  const digits = text.trim().replace(/^\$\s*/, '').replace(/\./g, '');
  if (digits === '' || !/^\d+$/.test(digits)) return undefined;
  const value = Number(digits);
  return Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

export type FormErrors = Partial<Record<'name' | 'progress' | 'estimatedAmount' | 'awardedAmount', string>>;

export function validate(values: FormValues): FormErrors {
  const errors: FormErrors = {};
  if (values.name.trim() === '') errors.name = 'Escribe el nombre del proyecto.';
  if (hasProgress(values.stage) && values.progress.trim() !== '') {
    const number = Number(values.progress.trim());
    if (!isProgress(number)) errors.progress = 'El avance es un número entero entre 0 y 100.';
  }
  for (const field of ['estimatedAmount', 'awardedAmount'] as const) {
    const text = values[field].trim();
    if (text !== '' && amountOf(text) === undefined) errors[field] = 'Escribe solo números, por ejemplo 150000000.';
  }
  return errors;
}

export function valuesOf(project: PublicProject): FormValues {
  const stage = stageOf(project);
  return {
    code: project.code ?? '',
    name: project.name,
    organismo: project.organismo ?? '',
    region: project.region ?? '',
    stage,
    progress: project.progress === undefined ? '' : String(project.progress),
    estimatedAmount: project.estimatedAmount === undefined ? '' : String(project.estimatedAmount),
    awardedAmount: project.awardedAmount === undefined ? '' : String(project.awardedAmount),
    supplier: project.supplier ?? '',
    closesAt: project.closesAt ?? '',
    awardedAt: project.awardedAt ?? '',
  };
}

/**
 * The project a form describes. `base` is the saved project being edited, or the tender data just fetched.
 * The chosen stage is kept as manual only when it differs from the tender's, so a later fetch still moves
 * a project along while it follows the tender, and never touches one a person put in construction.
 */
export function projectFromForm(values: FormValues, base: Pick<PublicProject, 'id' | 'url' | 'tenderStage' | 'fetchedAt' | 'currency' | 'progress' | 'updatedAt' | 'manualStage'>, today: string): PublicProject {
  const code = clean(values.code)?.toUpperCase();
  const progressText = hasProgress(values.stage) ? values.progress.trim() : '';
  const progress = progressText === '' ? undefined : Number(progressText);
  const manualStage = values.stage === base.tenderStage ? undefined : values.stage;
  const changedByHand = manualStage !== base.manualStage || progress !== base.progress;
  const amounts = amountOf(values.estimatedAmount) !== undefined || amountOf(values.awardedAmount) !== undefined;
  const project: PublicProject = {
    id: base.id,
    name: values.name.trim(),
    organismo: clean(values.organismo),
    region: clean(values.region),
    code,
    url: code ? fichaUrl(code) : base.url,
    tenderStage: base.tenderStage,
    manualStage,
    progress,
    updatedAt: changedByHand ? today : base.updatedAt,
    fetchedAt: base.fetchedAt,
    closesAt: clean(values.closesAt),
    awardedAt: clean(values.awardedAt),
    currency: amounts ? (base.currency ?? 'CLP') : undefined,
    estimatedAmount: amountOf(values.estimatedAmount),
    awardedAmount: amountOf(values.awardedAmount),
    supplier: clean(values.supplier),
  };
  return dropEmpty(project);
}

/** A key with no value is not saved, so nothing downstream has to tell «missing» from «empty». */
export function dropEmpty<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined && v !== '')) as T;
}

export function newId(): string {
  const random = globalThis.crypto?.randomUUID?.();
  return random ?? `pp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export type FormBase = Pick<PublicProject, 'id' | 'url' | 'tenderStage' | 'fetchedAt' | 'currency' | 'progress' | 'updatedAt' | 'manualStage'>;

export const EMPTY_VALUES: FormValues = {
  code: '',
  name: '',
  organismo: '',
  region: '',
  stage: 'licitacion',
  progress: '',
  estimatedAmount: '',
  awardedAmount: '',
  supplier: '',
  closesAt: '',
  awardedAt: '',
};
