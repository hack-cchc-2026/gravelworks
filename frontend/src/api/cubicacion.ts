/**
 * Cubicación by the agent (reference spec 009 §5): the sources of a project, the revisions the worker generates from
 * them, and the feedback of the estimator on a revision. `cubicacionHttp.ts` talks to the backend;
 * `cubicacionMock.ts` implements the same interface in memory with the Los Aromos fixtures.
 */

import { fieldsOf } from './estudio';

// ── Result document (reference contract `cubicacion-result.schema.json`) ─────────────────────────────

export type SourceRole = 'drawing' | 'specification' | 'item_list' | 'schedule' | 'supporting_document';

export type CubicacionItemStatus = 'measured' | 'calculated' | 'estimated' | 'partial' | 'pending';

export interface SourceCoverage {
  source_id: string;
  status: 'processed' | 'partial' | 'unprocessed';
  limitations?: string[];
  /** Project-relative source reference. */
  path: string;
  revision: string | null;
  review?: string;
  role: SourceRole;
  /** 1.1: from the ledger of reads of the run (G05-A), not from the citations. */
  document_id?: string;
  units_total?: number | null;
  units_read?: number;
  cited?: boolean;
  read_event_ids?: string[];
  read_sha256?: string[];
}

export interface CubicacionSummary {
  counts: Record<CubicacionItemStatus, number>;
  scope?: string;
  method?: string;
  limitations: string[];
}

export interface FormulaInput {
  name: string;
  value: number;
  unit: string;
  evidence_ids?: string[];
  /** 1.1: id of the V7 calculation the value comes from. */
  calculo_ref?: string;
}

/** 1.1: one measure of the breakdown of an item. */
export interface Contribution {
  name: string;
  value: number;
  unit: string;
  kind: 'measured' | 'read' | 'assumed' | 'derived';
  evidence_ids?: string[];
  fact_key?: string;
  scope?: string;
}

/** 1.1: how the quantity was obtained. */
export interface ItemMethod {
  rule?: string;
  criterion?: string;
  engine?: 'v7' | 'agent' | 'manual';
}

export interface CubicacionItem {
  /** Stable logical id: the key to compare two revisions. */
  id: string;
  /** Original mandante item code, the label the person sees. */
  source_item_id?: string;
  description: string;
  scope?: string;
  unit: string | null;
  /** `null` = pending: never shown as 0. */
  quantity: number | null;
  status: CubicacionItemStatus;
  evidence_ids: string[];
  formula?: string;
  formula_inputs?: FormulaInput[];
  dependencies?: string[];
  assumptions?: string[];
  missing_information?: string[];
  /** 1.1: arithmetic over the `name` of `formula_inputs`, recalculated by the backend within `decimals`. */
  formula_expression?: string;
  decimals?: number;
  contributions?: Contribution[];
  method?: ItemMethod;
}

/** Where a direct measurement lives in the manual takeoff of GravelWorks. */
export type TakeoffRef = { condition_id: string; qkey: string };

/** 1.1: an entity of a CAD document (handle) that gives the value. */
export type CadRef = { document_id: string; handle: string; measure?: string };

/** 1.1: the identity of the version of the document cited. */
export type DocumentVersion = { source_id: string; version_id?: string; revision?: string | null; content_sha256?: string; path?: string };

export interface Evidence {
  id: string;
  /** `null` when a legacy citation cannot be attributed to one source. */
  source_id: string | null;
  /** Page, sheet or paragraph: the citation shown when there is no sheet to open. */
  locator: string;
  description: string;
  kind: 'direct_measurement' | 'documented_value' | 'inference' | 'assumption' | 'derived' | 'unclassified';
  value?: number | string | null;
  unit?: string;
  /** GravelWorks page the evidence can be opened on. */
  page_id?: string;
  takeoff_ref?: TakeoffRef;
  /** 1.1 traceability: the CAD entity, the V7 calculation, the read (`lec-…`) and the measurement (`med-…`). */
  cad_ref?: CadRef;
  calculo_ref?: string;
  read_event_id?: string;
  measurement_id?: string;
  document_version?: DocumentVersion;
}

export interface FeedbackOutcome {
  feedback_id: string;
  status: 'applied' | 'needs_review' | 'superseded';
  reason: string;
  item_id?: string;
}

/** 1.1: a check of the quality control of the run. `demoted` = the backend lowered the status of an item. */
export interface QualityCheck {
  rule: string;
  severity: 'demoted' | 'error' | 'aviso';
  message: string;
  item_id?: string;
  evidence_id?: string;
  action?: string;
  from?: CubicacionItemStatus;
  to?: CubicacionItemStatus;
}

/** 1.1: the quality report the backend writes before completing a run (rules R1–R8 of contract 03 §5). */
export interface QualityReport {
  ledger?: Record<string, unknown>;
  source_coverage?: {
    source_id: string;
    status: SourceCoverage['status'];
    level?: string;
    units_read?: number;
    units_total?: number;
    cited?: boolean;
    limitations?: string[];
  }[];
  item_coverage?: { item_id: string; support: string; trace_ids?: string[] }[];
  summary?: Record<string, unknown>;
  inconsistencies?: string[];
  checks?: QualityCheck[];
}

/** 1.1: a reproducible V7 calculation of the run. */
export interface V7Ref {
  calculo_id?: string;
  input_sha256: string;
  method_sha256: string;
  metodo_version?: string;
}

export interface CubicacionRevisionDocument {
  /** 1.1 is additive: everything new is optional and a 1.0 document still reads. */
  schema_version: '1.0' | '1.1';
  project: { id: string; name: string };
  sources: SourceCoverage[];
  summary: CubicacionSummary;
  items: CubicacionItem[];
  evidence: Evidence[];
  checks: string[];
  open_questions: string[];
  feedback_outcomes: FeedbackOutcome[];
  diagnostics?: Record<string, unknown>;
  item_list_origin: 'provided_list' | 'proposed';
  quality?: QualityReport;
  artifacts?: { v7?: V7Ref[] };
}

// ── Browser contract (reference `frontend-contract/contract.ts`, with the changes of spec 009 §5) ─────

export type SourceVersion = {
  source_id: string;
  version_id: string;
  name: string;
  revision: string | null;
  mime: string;
  allowed_roles: SourceRole[];
  /** Only `ready` can be selected. */
  status: 'ready' | 'processing' | 'unsupported' | 'failed';
  unavailable_reason: string | null;
};

export type SelectedSource = { version_id: string; role: SourceRole };

/**
 * 1.2: in a project with antecedents, `sources` and `document_ids` are optional (the server derives them from the
 * manifest it freezes). With none of the study's antecedents, at least one source is still required.
 */
type GenerationInputs = {
  sources?: SelectedSource[];
  document_ids?: string[];
  scope?: string;
};

/** 1.2: a document the person explicitly leaves out of the scope, and why. */
export type PartialScope = { document_id: string; reason: string };

export type CreateRevisionInput = GenerationInputs &
  (
    | {
        based_on_revision_id?: never;
        feedback_ids?: never;
        /** Only when the person chose a partial scope; `decided_by` goes with it. */
        accept_partial?: PartialScope[];
        decided_by?: string;
        manifest_id?: string;
      }
    // A refinement inherits the manifest of its parent.
    | { based_on_revision_id: string; feedback_ids: string[]; accept_partial?: never; decided_by?: never; manifest_id?: never }
  );

/** 1.2: the frozen manifest a revision used (`Revision.input.manifest`). */
export type RevisionManifest = {
  id: string;
  number: number;
  sha256: string;
  partial_scope: { document_id: string; path: string; state: DocState; reason: string }[];
  decided_by: string | null;
  /** Fields of the input the server derived from the manifest (`sources`, `document_ids`). */
  derived: string[];
};

/** What the server keeps as the input of a revision: the request, plus what it added (1.1 snapshot, 1.2 manifest). */
export type RevisionInput = CreateRevisionInput & { manifest?: RevisionManifest; item_list_snapshot?: unknown };

// ── Manifest of antecedents (contract 03 v1.2 §2 «Manifiesto») ────────────────────────────────────────

export type DocState = 'queued' | 'preparing' | 'ready' | 'failed' | 'unsupported' | 'needs_review' | 'excluded';
export type ManifestState = 'empty' | 'preparing' | 'needs_scope_decision' | 'ready';

/** One antecedent of the study as the server reads it now. `reason` is free text of the server: never shown. */
export interface ManifestDocument {
  document_id: string;
  archive_id: string;
  path: string;
  format: string | null;
  category: string | null;
  discipline: string | null;
  decision: 'pendiente' | 'confirmado' | 'descartado' | 'dudoso';
  role: 'drawing' | 'supporting_document' | 'item_list' | null;
  tool: 'inspect_page' | 'leer_cad' | 'leer_documento' | null;
  size_bytes: number;
  sha256: string | null;
  version: number;
  state: DocState;
  supported: boolean;
  reason: string | null;
  source_file_id: string | null;
  pages: { total: number; ready: number; failed: number } | null;
}

export type ManifestBlocker = {
  code: 'empty' | 'preparing' | 'failed' | 'unsupported' | 'needs_review';
  document_id: string | null;
  path: string | null;
  state: DocState | null;
  reason?: string | null;
};

export type SupportedFormat = { format: string; role: string | null; tool: string | null };

/** The live manifest: read from the persisted states, so a reload gives the same. */
export interface LiveManifest {
  project_id: string;
  sha256: string;
  state: ManifestState;
  generated_at: string;
  documents: ManifestDocument[];
  counts: Record<DocState, number>;
  blockers: ManifestBlocker[];
  supported_formats: SupportedFormat[];
}

export interface FrozenManifest {
  id: string;
  project_id: string;
  number: number;
  sha256: string;
  created_at: string;
  scope_decision: { accepted: { document_id: string; path: string; state: DocState; reason: string }[]; decided_by: string | null } | null;
  content: { project_id: string; documents: ManifestDocument[]; counts: Record<DocState, number>; supported_formats: SupportedFormat[] };
}

export type FeedbackTarget = { type: 'item' | 'evidence' | 'revision'; id: string };

export type CreateFeedbackInput = { rationale: string } & (
  | { target: { type: 'item'; id: string }; action: 'edit_quantity'; corrected_quantity: number; corrected_unit: string }
  | { target: { type: 'item'; id: string }; action: 'edit_scope'; corrected_scope: string }
  | { target: { type: 'item'; id: string }; action: 'accept' | 'reject' }
  | { target: FeedbackTarget; action: 'request_evidence' | 'add_note' }
);

export type FeedbackAction = CreateFeedbackInput['action'];

export type ReviewFeedback = CreateFeedbackInput & {
  id: string;
  revision_id: string;
  actor_id: string;
  created_at: string;
};

/** `running` reads as pending in the interface. `draft` is a manual edition still open (contract 03 §3). */
export type RevisionStatus = 'pending' | 'running' | 'completed' | 'failed' | 'draft';

/** Who made the revision: the worker, or a person editing by hand («Editar», contract 03 §3). */
export type RevisionOrigin = 'agent' | 'manual';

type RevisionIdentity = {
  id: string;
  project_id: string;
  revision_number: number;
  based_on_revision_id: string | null;
  origin: RevisionOrigin;
  created_at: string;
};

export type RevisionFailure = { code: string; message: string };

export type RevisionSummary = RevisionIdentity & { status: RevisionStatus };

/** `input` is null in a manual revision: it inherits the sources of its parent. A draft shows no result until closed. */
export type Revision = RevisionIdentity & { input: RevisionInput | null } & (
    | { status: 'pending' | 'running' | 'draft'; result: null; error: null }
    | { status: 'failed'; result: null; error: RevisionFailure }
    | { status: 'completed'; result: CubicacionRevisionDocument; error: null }
  );

export interface CubicacionApi {
  listSources(projectId: string): Promise<SourceVersion[]>;
  /** Newest first. */
  listRevisions(projectId: string): Promise<RevisionSummary[]>;
  /**
   * 409 `cubicacion_busy` while another revision of the project is pending or running. Same key on a retry. With
   * antecedents (1.2): 409 `manifest_preparing`, `partial_scope_required` or `manifest_stale`, 422 `invalid_scope`.
   */
  createRevision(projectId: string, input: CreateRevisionInput, idempotencyKey: string): Promise<RevisionSummary>;
  getRevision(projectId: string, revisionId: string): Promise<Revision>;
  listFeedback(projectId: string, revisionId: string): Promise<ReviewFeedback[]>;
  /** On a completed revision, or on a draft (409 `revision_not_completed` otherwise). Same key on a retry. */
  createFeedback(projectId: string, revisionId: string, input: CreateFeedbackInput, idempotencyKey: string): Promise<ReviewFeedback>;
  /**
   * From a completed revision, a `manual` child in `draft` with a copy of its conditions and shapes. 409
   * `revision_not_completed` from anything else. Same key on a retry.
   */
  editRevision(projectId: string, revisionId: string, idempotencyKey: string): Promise<RevisionSummary>;
  /**
   * Closes a draft: the document is recalculated without the model and the revision is completed. 409
   * `revision_not_draft` if it is not a draft; 422 `invalid_result` (still a draft) if the document fails the schema.
   */
  closeRevision(projectId: string, revisionId: string): Promise<Revision>;
  /** 1.2: the live manifest of the study's antecedents. A backend before 1.2 answers 404. */
  getManifest(projectId: string): Promise<LiveManifest>;
  /** 1.2: retries a `failed` document (202, back to `queued`). 409 `document_not_failed` otherwise. */
  retryDocument(projectId: string, documentId: string): Promise<{ document_id: string; state: 'queued' }>;
}

/** Whether the worker is still on it: the view keeps asking. */
export const isRunning = (status: RevisionStatus): boolean => status === 'pending' || status === 'running';

/** The takeoff reference that measures an item directly (contract 03 §3): the item is «medido» and only the plan changes it. */
export function measuredRef(doc: CubicacionRevisionDocument, item: CubicacionItem): TakeoffRef | null {
  if (item.status !== 'measured' && item.status !== 'partial' && item.status !== 'pending') return null;
  for (const id of item.evidence_ids) {
    const evidence = doc.evidence.find((candidate) => candidate.id === id);
    if (evidence?.kind === 'direct_measurement' && evidence.takeoff_ref) return evidence.takeoff_ref;
  }
  return null;
}

// ── Parity manifest (checked by `cubicacionParity.test.ts` against the Takeoff reference) ─────────────

/** JSON schema `$defs` (and the root) of `cubicacion-result.schema.json` → the TS fields that mirror them. */
export const RESULT_FIELDS: Record<string, readonly string[]> = {
  '#root': fieldsOf<CubicacionRevisionDocument>()([
    'schema_version', 'project', 'sources', 'summary', 'items', 'evidence', 'checks', 'open_questions',
    'feedback_outcomes', 'diagnostics', 'item_list_origin', 'quality', 'artifacts',
  ]),
  SourceCoverage: fieldsOf<SourceCoverage>()([
    'source_id', 'status', 'limitations', 'path', 'revision', 'review', 'role', 'document_id', 'units_total',
    'units_read', 'cited', 'read_event_ids', 'read_sha256',
  ]),
  Item: fieldsOf<CubicacionItem>()([
    'id', 'source_item_id', 'description', 'scope', 'unit', 'quantity', 'status', 'evidence_ids', 'formula',
    'formula_inputs', 'dependencies', 'assumptions', 'missing_information', 'formula_expression', 'decimals',
    'contributions', 'method',
  ]),
  FormulaInput: fieldsOf<FormulaInput>()(['name', 'value', 'unit', 'evidence_ids', 'calculo_ref']),
  Evidence: fieldsOf<Evidence>()([
    'id', 'source_id', 'locator', 'description', 'kind', 'value', 'unit', 'page_id', 'takeoff_ref', 'cad_ref',
    'calculo_ref', 'read_event_id', 'measurement_id', 'document_version',
  ]),
  FeedbackOutcome: fieldsOf<FeedbackOutcome>()(['feedback_id', 'status', 'reason', 'item_id']),
  Summary: fieldsOf<CubicacionSummary>()(['counts', 'scope', 'method', 'limitations']),
  TakeoffRef: fieldsOf<TakeoffRef>()(['condition_id', 'qkey']),
  CadRef: fieldsOf<CadRef>()(['document_id', 'handle', 'measure']),
  DocumentVersion: fieldsOf<DocumentVersion>()(['source_id', 'version_id', 'revision', 'content_sha256', 'path']),
  Contribution: fieldsOf<Contribution>()(['name', 'value', 'unit', 'kind', 'evidence_ids', 'fact_key', 'scope']),
  V7Ref: fieldsOf<V7Ref>()(['calculo_id', 'input_sha256', 'method_sha256', 'metodo_version']),
  QualityCheck: fieldsOf<QualityCheck>()(['rule', 'severity', 'message', 'item_id', 'evidence_id', 'action', 'from', 'to']),
  QualityReport: fieldsOf<QualityReport>()(['ledger', 'source_coverage', 'item_coverage', 'summary', 'inconsistencies', 'checks']),
};

/** The TS interfaces of contract 03 §2 (manifest, in the markdown of the contract) → the fields that mirror them. */
export const MANIFEST_TS_FIELDS: Record<string, readonly string[]> = {
  ManifestDocument: fieldsOf<ManifestDocument>()([
    'document_id', 'archive_id', 'path', 'format', 'category', 'discipline', 'decision', 'role', 'tool', 'size_bytes',
    'sha256', 'version', 'state', 'supported', 'reason', 'source_file_id', 'pages',
  ]),
  LiveManifest: fieldsOf<LiveManifest>()(['project_id', 'sha256', 'state', 'generated_at', 'documents', 'counts', 'blockers', 'supported_formats']),
  FrozenManifest: fieldsOf<FrozenManifest>()(['id', 'project_id', 'number', 'sha256', 'created_at', 'scope_decision', 'content']),
};

/** Pydantic request models of the manifest and of creating a revision (`routers/manifiesto.py`, `routers/cubicacion.py`). */
export const MANIFEST_PYDANTIC_FIELDS: Record<string, readonly string[]> = {
  PartialScope: fieldsOf<PartialScope>()(['document_id', 'reason']),
  CreateRevisionIn: fieldsOf<CreateRevisionInput>()([
    'sources', 'document_ids', 'scope', 'based_on_revision_id', 'feedback_ids', 'manifest_id', 'accept_partial', 'decided_by',
  ]),
};

export const DOC_STATE_VALUES = ['queued', 'preparing', 'ready', 'failed', 'unsupported', 'needs_review', 'excluded'] as const satisfies readonly DocState[];
