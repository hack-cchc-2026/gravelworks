/**
 * The study by partida (reference contract 04, `docs/contratos/04_estudio_y_propuesta.md` and
 * `backend/app/study_schemas.py` of the Takeoff, `claude/project-thread-73e7ox`): the current professional revision of each partida,
 * its approval and its inclusion, always tied to a version of the partida. `estudioHttp.ts` talks to the backend;
 * `estudioMock.ts` implements the same interface in memory.
 *
 * Decimals (quantities, values) travel as strings and stay strings here: they are parsed to a number only to show
 * them (`decimalToNumber`), never to compute or to send back.
 *
 * Field parity with the pydantic models is checked by `estudioParity.test.ts` against `STUDY_FIELDS` below.
 */

/** A decimal of the contract (`Decimal` in pydantic, max 24 digits and 10 decimals), as the JSON string it is. */
export type Decimal = string;

export type StudyStatus = 'cubicado' | 'calculado' | 'estimado' | 'parcial' | 'pendiente';
export type StudyApproval = 'pendiente' | 'aprobado' | 'devuelto';
export type StudyInclusion = 'pendiente' | 'incluido' | 'excluido' | 'no_considerado';

/** Where a figure comes from in a document (`DocumentEvidence`). */
export type DocumentEvidence = {
  document: string;
  locator: string;
  detail: string;
  page_id?: string | null;
};

export type ItemDefinition = {
  code: string;
  description: string;
  unit: string;
  chapter?: string | null;
  origin?: 'mandante' | 'plantilla' | 'adicional';
  source?: DocumentEvidence | null;
};

export type Criterion = {
  source: 'bases_eett' | 'nch353' | 'constructora';
  rule: string;
  reference: DocumentEvidence;
};

export type LevelInstance = { level: string; evidence: DocumentEvidence };

export type GeometryInput = {
  name: string;
  page_id: string;
  condition_id: string;
  qkey: string;
  shape_ids?: string[];
  level: string;
  view: string;
  element: string;
  scope: string;
  instances?: LevelInstance[];
};

export type ValueInput = {
  name: string;
  value: Decimal;
  unit: string;
  method: 'documentado' | 'supuesto' | 'deduccion';
  evidence: DocumentEvidence;
  limitations?: string[];
};

export type Observation = {
  description: string;
  severity: 'informativa' | 'critica';
  resolution?: string | null;
  evidence?: DocumentEvidence | null;
};

/** Body of `PUT …/items/{id}/quantity`: a professional review that opens a new version. */
export type QuantityReview = {
  version: number;
  reason: string;
  reviewer: string;
  status: StudyStatus;
  scope: string;
  criterion?: Criterion | null;
  geometry?: GeometryInput[];
  inputs?: ValueInput[];
  formula?: string | null;
  formula_proposal_id?: string | null;
  quantity?: Decimal | null;
  missing?: string[];
  assumptions?: string[];
  observations?: Observation[];
};

/** Body of `POST …/items/{id}/decisions`: at least one of approval or inclusion, on the current version. */
export type ItemDecision = {
  version: number;
  reason: string;
  reviewer: string;
  approval?: StudyApproval | null;
  inclusion?: StudyInclusion | null;
};

/** One version of a partida. `propuesta` is what the 03→04 publication writes (no reviewer, decisions pending). */
export type RevisionOut = {
  version: number;
  method: 'importacion' | 'cubicacion' | 'decision' | 'propuesta';
  reason: string;
  reviewer: string | null;
  created_at: string;
  status: StudyStatus;
  /** `null` = no quantity yet: never shown as 0. */
  quantity: Decimal | null;
  scope: string | null;
  criterion: Criterion | null;
  formula: string | null;
  formula_proposal?: Record<string, unknown> | null;
  /** Free-form in the contract: the measured and documented inputs of the quantity. */
  contributions: Record<string, unknown>[];
  missing: string[];
  assumptions: string[];
  limitations: string[];
  observations: Observation[];
  approval: StudyApproval;
  inclusion: StudyInclusion;
  inclusion_reason: string | null;
  /** The run the content comes from (revision_id, number, adapter_version, result_sha256, item_ref…), on a `propuesta`. */
  origin_run?: Record<string, unknown> | null;
};

/** A partida of the study with its latest revision (`ItemOut`). `review.version` is what a decision must send. */
export type ItemOut = Required<Pick<ItemDefinition, 'code' | 'description' | 'unit'>> &
  ItemDefinition & {
    id: string;
    position: number;
    review: RevisionOut;
  };

export type FormulaVariable = {
  name: string;
  unit: string;
  meaning: string;
  method: 'medicion' | 'documentado' | 'supuesto' | 'deduccion';
  evidence_required: string;
};

export type FormulaProposalInput = {
  title: string;
  expression: string;
  scope: string;
  criterion: Criterion;
  variables: FormulaVariable[];
  author: string;
  origin: 'profesional' | 'asistente' | 'plantilla';
};

export type FormulaProposalOut = FormulaProposalInput & {
  id: string;
  item_id: string;
  version: number;
  output_unit: string;
  created_at: string;
};

// ── Publication 03 → 04 (contract 04 §«Publicación de corridas de cubicación», INI-059) ─────────────
// A completed cubicación revision is published into the study as `propuesta` revisions, in one transaction and
// idempotent per (revision, adapter version). A partida a person already reviewed is `held_human_revision`: the
// proposal is kept to be adopted on purpose.

export type PublicationStatus = 'published' | 'blocked_quality' | 'failed';
export type PublicationOutcome = 'proposed' | 'unchanged' | 'held_human_revision' | 'rejected' | 'not_delivered';
/** The rejection reasons the contract lists; anything else reads as «otro motivo». */
export type RejectionReason =
  | 'unit_mismatch'
  | 'missing_evidence'
  | 'zero_without_evidence'
  | 'unknown_code'
  | 'duplicate_code'
  | 'inconsistent_formula'
  | 'invalid_quantity'
  | 'proposed_item_list';

/** `PublicationSummary`. `counts` keys: `proposed`, `unchanged`, `held_human_revision`, `not_delivered`, `rejected_<reason>`. */
export type PublicationSummary = {
  id: string;
  project_id: string;
  revision_id: string;
  revision_number: number;
  adapter_version: string;
  status: PublicationStatus;
  trigger: 'auto' | 'manual';
  attempts: number;
  result_sha256: string | null;
  plan_sha256: string | null;
  counts: Record<string, number>;
  /** `{code, message|errors}`: the message is the server's, never shown. */
  error: Record<string, unknown> | null;
  created_at: string;
  finished_at: string | null;
};

/** One partida of a publication. `reason` is a rejection code; `detail` is server text (console only). */
export type PublicationEntryOut = {
  code: string;
  item_id: string | null;
  outcome: PublicationOutcome;
  reason: string | null;
  detail: string | null;
  source_item_ref: string | null;
  base_version: number | null;
  new_version: number | null;
  /** The proposed content, only on `held_human_revision`. */
  proposal: Record<string, unknown> | null;
  adopted_version: number | null;
  adopted_by: string | null;
  adopted_at: string | null;
};

export type PublicationRejection = { code: string; reason: string; detail?: string | null; source_item_ref?: string | null };

export type PublicationOut = PublicationSummary & {
  /** revision_id, number, adapter_version, schema_version, result_sha256, manifest_sha256. */
  origin_run: Record<string, unknown> | null;
  rejected: PublicationRejection[];
  entries: PublicationEntryOut[];
};

/** Body of `…/proposals/{code}:adopt`, on the current version of the partida. */
export type ProposalAdoption = { version: number; reason: string; reviewer: string };

export interface EstudioApi {
  /** Every partida in order, with its latest revision and decisions. */
  listItems(projectId: string): Promise<ItemOut[]>;
  /** Revisions of one partida, oldest first. */
  listItemRevisions(projectId: string, itemId: string): Promise<RevisionOut[]>;
  /**
   * Approval and/or inclusion on `version`. 409 `study_revision_changed` (with `details.current_version`) if the
   * partida moved on; 422 `invalid_study` to approve a partida with no quantity.
   */
  decide(projectId: string, itemId: string, decision: ItemDecision): Promise<ItemOut>;
  /** A professional review of the quantity: opens a new version and leaves the decisions pending. */
  reviewQuantity(projectId: string, itemId: string, review: QuantityReview): Promise<ItemOut>;

  /** Publications of the project, newest run first. */
  listPublications(projectId: string): Promise<PublicationSummary[]>;
  getPublication(projectId: string, publicationId: string): Promise<PublicationOut>;
  /**
   * Publishes (or retries a `failed`/`blocked_quality`) a completed revision: 201 now, 200 when it already was. 409
   * `revision_not_completed`, `study_not_imported`, `publication_superseded` or `study_revision_changed`.
   */
  publishRevision(projectId: string, revisionId: string): Promise<PublicationOut>;
  /**
   * Adopts a `held_human_revision` proposal: a new `cubicacion` version with decisions pending. 409
   * `study_revision_changed` or `proposal_already_adopted`; 404 if the entry is not held.
   */
  adoptProposal(projectId: string, publicationId: string, code: string, input: ProposalAdoption): Promise<ItemOut>;
}

/** Contract 03 status (agent result) → contract 04 status (study). */
export const STATUS_03_TO_04 = {
  measured: 'cubicado',
  calculated: 'calculado',
  estimated: 'estimado',
  partial: 'parcial',
  pending: 'pendiente',
} as const satisfies Record<string, StudyStatus>;

/** Normalizes what the server sent as a decimal to the string it is (a number would already have lost precision). */
export function asDecimal(value: unknown): Decimal | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

/** For display only: the decimal as a number, or null. Never used to compute or to send back. */
export function decimalToNumber(value: Decimal | null | undefined): number | null {
  if (value === null || value === undefined || value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

// ── Parity manifest (checked against `study_schemas.py` by `estudioParity.test.ts`) ──────────────────

/** Fails to compile unless `keys` lists every key of `T` (and only keys of `T`). */
export const fieldsOf =
  <T,>() =>
  <const K extends readonly (keyof T)[]>(keys: K & (Exclude<keyof T, K[number]> extends never ? unknown : never)): readonly string[] =>
    keys as readonly string[];

/**
 * Pydantic model name → the TS fields that mirror it. Each list is checked for completeness by the compiler (against
 * the TS type) and for equality by the parity test (against the pydantic class in the Takeoff reference).
 */
export const STUDY_FIELDS: Record<string, readonly string[]> = {
  DocumentEvidence: fieldsOf<DocumentEvidence>()(['document', 'locator', 'detail', 'page_id']),
  ItemDefinition: fieldsOf<ItemDefinition>()(['code', 'description', 'unit', 'chapter', 'origin', 'source']),
  Criterion: fieldsOf<Criterion>()(['source', 'rule', 'reference']),
  LevelInstance: fieldsOf<LevelInstance>()(['level', 'evidence']),
  GeometryInput: fieldsOf<GeometryInput>()(['name', 'page_id', 'condition_id', 'qkey', 'shape_ids', 'level', 'view', 'element', 'scope', 'instances']),
  ValueInput: fieldsOf<ValueInput>()(['name', 'value', 'unit', 'method', 'evidence', 'limitations']),
  Observation: fieldsOf<Observation>()(['description', 'severity', 'resolution', 'evidence']),
  QuantityReview: fieldsOf<QuantityReview>()([
    'version', 'reason', 'reviewer', 'status', 'scope', 'criterion', 'geometry', 'inputs', 'formula',
    'formula_proposal_id', 'quantity', 'missing', 'assumptions', 'observations',
  ]),
  ItemDecision: fieldsOf<ItemDecision>()(['version', 'reason', 'reviewer', 'approval', 'inclusion']),
  RevisionOut: fieldsOf<RevisionOut>()([
    'version', 'method', 'reason', 'reviewer', 'created_at', 'status', 'quantity', 'scope', 'criterion', 'formula',
    'formula_proposal', 'contributions', 'missing', 'assumptions', 'limitations', 'observations', 'approval',
    'inclusion', 'inclusion_reason', 'origin_run',
  ]),
  ItemOut: fieldsOf<ItemOut>()(['code', 'description', 'unit', 'chapter', 'origin', 'source', 'id', 'position', 'review']),
  FormulaVariable: fieldsOf<FormulaVariable>()(['name', 'unit', 'meaning', 'method', 'evidence_required']),
  FormulaProposalInput: fieldsOf<FormulaProposalInput>()(['title', 'expression', 'scope', 'criterion', 'variables', 'author', 'origin']),
  FormulaProposalOut: fieldsOf<FormulaProposalOut>()([
    'title', 'expression', 'scope', 'criterion', 'variables', 'author', 'origin', 'id', 'item_id', 'version', 'output_unit', 'created_at',
  ]),
  ProposalAdoption: fieldsOf<ProposalAdoption>()(['version', 'reason', 'reviewer']),
  PublicationSummary: fieldsOf<PublicationSummary>()([
    'id', 'project_id', 'revision_id', 'revision_number', 'adapter_version', 'status', 'trigger', 'attempts',
    'result_sha256', 'plan_sha256', 'counts', 'error', 'created_at', 'finished_at',
  ]),
  PublicationEntryOut: fieldsOf<PublicationEntryOut>()([
    'code', 'item_id', 'outcome', 'reason', 'detail', 'source_item_ref', 'base_version', 'new_version', 'proposal',
    'adopted_version', 'adopted_by', 'adopted_at',
  ]),
  PublicationOut: fieldsOf<PublicationOut>()([
    'id', 'project_id', 'revision_id', 'revision_number', 'adapter_version', 'status', 'trigger', 'attempts',
    'result_sha256', 'plan_sha256', 'counts', 'error', 'created_at', 'finished_at', 'origin_run', 'rejected', 'entries',
  ]),
};

/** The literal unions of the contract, also checked by the parity test. */
export const STUDY_LITERALS: Record<string, readonly string[]> = {
  Status: ['cubicado', 'calculado', 'estimado', 'parcial', 'pendiente'] satisfies StudyStatus[],
  Approval: ['pendiente', 'aprobado', 'devuelto'] satisfies StudyApproval[],
  Inclusion: ['pendiente', 'incluido', 'excluido', 'no_considerado'] satisfies StudyInclusion[],
  PublicationStatus: ['published', 'blocked_quality', 'failed'] satisfies PublicationStatus[],
  PublicationOutcome: ['proposed', 'unchanged', 'held_human_revision', 'rejected', 'not_delivered'] satisfies PublicationOutcome[],
};
