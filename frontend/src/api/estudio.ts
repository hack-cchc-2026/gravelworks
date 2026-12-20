/**
 * The study by partida (reference contract 04, `docs/contratos/04_estudio_y_propuesta.md` and
 * `backend/app/study_schemas.py` of `feat/049-integracion-v7`): the current professional revision of each partida,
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

/**
 * One version of a partida. `propuesta` is the method the 03→04 publication will add (G06, being built); the
 * contract today answers `importacion`, `cubicacion` or `decision`.
 */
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

// ── Publication 03 → 04 (G06): NOT in the contract yet ───────────────────────────────────────────────
// TODO(CUB-02, G06): the shapes below follow the design being built in the Takeoff (publication of a cubicación
// revision as `propuesta` revisions, `held_human_revision` when a person already reviewed the partida, and
// `POST …/study/items/{id}/proposals/{publication_id}:adopt`). Only the simulation implements them; the HTTP client
// reports `publicationAvailable = false` until the routes exist. Adjust here when the contract lands.

export type PublicationOutcome =
  | 'published'
  | 'unchanged'
  | 'held_human_revision'
  | 'unmatched_code'
  | 'rejected_unit'
  | 'rejected_inconsistent'
  | 'not_delivered';

export type PublicationItem = {
  code: string;
  item_id: string | null;
  outcome: PublicationOutcome;
  base_version: number | null;
  new_version: number | null;
};

export type PublicationOut = {
  id: string;
  revision_id: string;
  status: 'publishing' | 'published' | 'blocked_quality' | 'failed';
  adapter_version: string;
  counts: Partial<Record<PublicationOutcome, number>>;
  items: PublicationItem[];
  created_at: string;
};

export type AdoptProposalInput = { version: number; reviewer: string; reason: string };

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

  /** TODO(CUB-02, G06): false until the publication routes exist in the backend. */
  readonly publicationAvailable: boolean;
  /** Publishes a completed cubicación revision into the study as proposals. Idempotent. */
  publishRevision(projectId: string, revisionId: string): Promise<PublicationOut>;
  /** The publication of a revision, or null when it was not published. */
  getPublication(projectId: string, revisionId: string): Promise<PublicationOut | null>;
  /** Adopts a held proposal over a human revision: a new `cubicacion` version with decisions pending. */
  adoptProposal(projectId: string, itemId: string, publicationId: string, input: AdoptProposalInput): Promise<ItemOut>;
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
    'inclusion', 'inclusion_reason',
  ]),
  ItemOut: fieldsOf<ItemOut>()(['code', 'description', 'unit', 'chapter', 'origin', 'source', 'id', 'position', 'review']),
  FormulaVariable: fieldsOf<FormulaVariable>()(['name', 'unit', 'meaning', 'method', 'evidence_required']),
  FormulaProposalInput: fieldsOf<FormulaProposalInput>()(['title', 'expression', 'scope', 'criterion', 'variables', 'author', 'origin']),
  FormulaProposalOut: fieldsOf<FormulaProposalOut>()([
    'title', 'expression', 'scope', 'criterion', 'variables', 'author', 'origin', 'id', 'item_id', 'version', 'output_unit', 'created_at',
  ]),
};

/** The literal unions of the contract, also checked by the parity test. */
export const STUDY_LITERALS: Record<string, readonly string[]> = {
  Status: ['cubicado', 'calculado', 'estimado', 'parcial', 'pendiente'] satisfies StudyStatus[],
  Approval: ['pendiente', 'aprobado', 'devuelto'] satisfies StudyApproval[],
  Inclusion: ['pendiente', 'incluido', 'excluido', 'no_considerado'] satisfies StudyInclusion[],
};
