import type {
  Contribution,
  CubicacionItem,
  CubicacionRevisionDocument,
  ItemMethod,
  QualityCheck,
  CubicacionItemStatus,
  Evidence,
  FeedbackAction,
  FeedbackOutcome,
  FormulaInput,
  ReviewFeedback,
  RevisionFailure,
  RevisionStatus,
  SourceRole,
  SourceVersion,
} from '../api/cubicacion';
import { paths } from '../app/paths';

/** What a quantity the agent could not give reads as. Never 0. */
export const PENDING_QUANTITY = 'pendiente';

/** The units of the result (spec 009 §5), as the person reads them. */
export const UNIT_LABEL: Record<string, string> = { ml: 'ml', m2: 'm²', m3: 'm³', un: 'un', gl: 'gl', mes: 'mes', kg: 'kg' };
export const UNITS = Object.keys(UNIT_LABEL);

export const unitLabel = (unit: string | null): string => (unit === null ? '' : (UNIT_LABEL[unit] ?? unit));

const number = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2 });

/** The quantity alone: «164», «1.680,5» or «pendiente». */
export function formatAmount(quantity: number | null): string {
  return quantity === null || !Number.isFinite(quantity) ? PENDING_QUANTITY : number.format(quantity);
}

/** The quantity with its unit: «164 ml», or «pendiente» without a unit. */
export function formatItemQuantity(item: Pick<CubicacionItem, 'quantity' | 'unit'>): string {
  if (item.quantity === null || !Number.isFinite(item.quantity)) return PENDING_QUANTITY;
  const unit = unitLabel(item.unit);
  return unit ? `${formatAmount(item.quantity)} ${unit}` : formatAmount(item.quantity);
}

/** The label of a partida: its mandante code when it has one, else its id. */
export const itemCode = (item: Pick<CubicacionItem, 'id' | 'source_item_id'>): string => item.source_item_id ?? item.id;

export const ITEM_STATUS_LABEL: Record<CubicacionItemStatus, string> = {
  measured: 'Medida',
  calculated: 'Calculada',
  estimated: 'Estimada',
  partial: 'Parcial',
  pending: 'Pendiente',
};

export const ITEM_STATUS_TONE: Record<CubicacionItemStatus, string> = {
  measured: 'gw-badge--success',
  calculated: 'gw-badge--info',
  estimated: 'gw-badge--warning',
  partial: 'gw-badge--warning',
  pending: 'gw-badge--outline',
};

/** `running` reads as pending: the person only needs to know it is not done. */
export const REVISION_STATUS_LABEL: Record<RevisionStatus, string> = {
  pending: 'En curso',
  running: 'En curso',
  completed: 'Completa',
  failed: 'Fallida',
  draft: 'Borrador',
};

export const REVISION_STATUS_TONE: Record<RevisionStatus, string> = {
  pending: 'gw-badge--info',
  running: 'gw-badge--info',
  completed: 'gw-badge--success',
  failed: 'gw-badge--danger',
  draft: 'gw-badge--outline',
};

/** The failure codes of reference contract 03 §3. Retrying is asking for another revision: none retries by itself. */
const FAILURE_TEXT: Record<string, string> = {
  runner_lost: 'El agente dejó de responder y la cubicación se detuvo.',
  runner_error: 'El agente tuvo un error y no pudo terminar la cubicación.',
  no_result: 'El agente terminó sin entregar la cubicación.',
  budget_exceeded: 'La cubicación superó el tope de costo o de tiempo y se detuvo.',
  invalid_result: 'El resultado del agente no pasó la validación.',
};

/** Why a revision failed, chosen by its code. The text of the server is never shown (it goes to the console). */
export function failureText(error: RevisionFailure): string {
  return Object.hasOwn(FAILURE_TEXT, error.code) ? FAILURE_TEXT[error.code] : 'La cubicación falló.';
}

export const ROLE_LABEL: Record<SourceRole, string> = {
  drawing: 'Plano',
  specification: 'Especificación',
  item_list: 'Itemizado',
  schedule: 'Programa',
  supporting_document: 'Documento de apoyo',
};

/** Why a source cannot be chosen. */
export function unavailableText(source: SourceVersion): string {
  if (source.status === 'processing') return 'Procesando';
  if (source.status === 'unsupported') return 'Formato no admitido';
  if (source.status === 'failed') return 'No se pudo procesar';
  return 'No disponible';
}

export const ACTION_LABEL: Record<FeedbackAction, string> = {
  edit_quantity: 'Corregir cantidad',
  edit_scope: 'Corregir alcance',
  accept: 'Aceptar',
  reject: 'Rechazar',
  add_note: 'Agregar nota',
  request_evidence: 'Pedir evidencia',
};

export const OUTCOME_LABEL: Record<FeedbackOutcome['status'], string> = {
  applied: 'Aplicada',
  needs_review: 'Por revisar',
  superseded: 'Reemplazada',
};

export const OUTCOME_TONE: Record<FeedbackOutcome['status'], string> = {
  applied: 'gw-badge--success',
  needs_review: 'gw-badge--warning',
  superseded: 'gw-badge--outline',
};

/** 1.1: the severity of a quality check, as the person reads it. */
export const QUALITY_SEVERITY_LABEL: Record<QualityCheck['severity'], string> = { demoted: 'Degradada', error: 'Error', aviso: 'Aviso' };
export const QUALITY_SEVERITY_TONE: Record<QualityCheck['severity'], string> = { demoted: 'gw-badge--warning', error: 'gw-badge--danger', aviso: 'gw-badge--outline' };

/** 1.1: the kind of a measure in the breakdown of an item. */
export const CONTRIBUTION_KIND_LABEL: Record<Contribution['kind'], string> = { measured: 'Medida', read: 'Leída', assumed: 'Supuesta', derived: 'Derivada' };

/** 1.1: who computed the quantity. */
export const METHOD_ENGINE_LABEL: Record<NonNullable<ItemMethod['engine']>, string> = { v7: 'Motor V7', agent: 'Agente', manual: 'A mano' };

/** 1.1: the quality checks that concern an item, directly or through one of its evidences. */
export function itemQualityChecks(doc: CubicacionRevisionDocument, item: Pick<CubicacionItem, 'id' | 'evidence_ids'>): QualityCheck[] {
  const evidence = new Set(item.evidence_ids);
  return (doc.quality?.checks ?? []).filter((check) => check.item_id === item.id || (check.evidence_id !== undefined && evidence.has(check.evidence_id)));
}

export const EVIDENCE_KIND_LABEL: Record<Evidence['kind'], string> = {
  direct_measurement: 'Medición directa',
  documented_value: 'Valor documentado',
  inference: 'Inferencia',
  assumption: 'Supuesto',
  derived: 'Derivada',
  unclassified: 'Cita',
};

/**
 * Where an evidence opens: its sheet (with the partida active when it points to the takeoff), or nowhere.
 * With the revision, a measured evidence opens that revision's shapes on the sheet (`pageMedicion`).
 */
export function evidenceHref(projectId: string, evidence: Evidence, revisionId?: string): string | null {
  if (!evidence.page_id) return null;
  if (!evidence.takeoff_ref) return paths.page(projectId, evidence.page_id);
  return revisionId
    ? paths.pageMedicion(projectId, evidence.page_id, revisionId, evidence.takeoff_ref.condition_id)
    : paths.pageEvidence(projectId, evidence.page_id, evidence.takeoff_ref.condition_id);
}

/** One line for a correction: «Corregir cantidad: 166 ml. Motivo». */
export function feedbackSummary(fb: ReviewFeedback): string {
  const head = ACTION_LABEL[fb.action];
  const detail =
    fb.action === 'edit_quantity'
      ? `: ${formatAmount(fb.corrected_quantity)} ${unitLabel(fb.corrected_unit)}`
      : fb.action === 'edit_scope'
        ? `: ${fb.corrected_scope}`
        : '';
  return fb.rationale.trim() ? `${head}${detail}. ${fb.rationale.trim()}` : `${head}${detail}`;
}

/** A decimal typed the Chilean way («1.680,5») or with a dot («166.5»). `null` when it is not a number. */
export function parseQuantity(text: string): number | null {
  const compact = text.trim().replace(/\s/g, '');
  const normalized = compact.includes(',') ? compact.replace(/\./g, '').replace(',', '.') : compact;
  if (!/^\d+(\.\d+)?$/.test(normalized)) return null;
  return Number(normalized);
}

/**
 * The text of a correction aimed at one variable of the formula. Contract 03 has no action for a variable, so it
 * travels as a note on the partida that names the variable, the corrected value and the reason; the agent reads it
 * when the person asks for a child revision (gap G08, see CUB-02).
 */
export function variableRationale(input: Pick<FormulaInput, 'name' | 'value' | 'unit'>, value: number, unit: string, reason: string): string {
  return `Variable ${input.name}: ${formatAmount(value)} ${unitLabel(unit)} (antes ${formatAmount(input.value)} ${unitLabel(input.unit)}). ${reason.trim()}`;
}
