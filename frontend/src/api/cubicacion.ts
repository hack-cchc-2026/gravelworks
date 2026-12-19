/**
 * Cubicación by the agent (reference spec 009 §5): the sources of a project, the revisions the worker generates from
 * them, and the feedback of the estimator on a revision. `cubicacionHttp.ts` talks to the backend;
 * `cubicacionMock.ts` implements the same interface in memory with the Los Aromos fixtures.
 */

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
}

/** Where a direct measurement lives in the manual takeoff of GravelWorks. */
export type TakeoffRef = { condition_id: string; qkey: string };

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
}

export interface FeedbackOutcome {
  feedback_id: string;
  status: 'applied' | 'needs_review' | 'superseded';
  reason: string;
  item_id?: string;
}

export interface CubicacionRevisionDocument {
  schema_version: '1.0';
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

type GenerationInputs = {
  sources: [SelectedSource, ...SelectedSource[]];
  scope?: string;
};

export type CreateRevisionInput = GenerationInputs &
  ({ based_on_revision_id?: never; feedback_ids?: never } | { based_on_revision_id: string; feedback_ids: string[] });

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

/**
 * `running` reads as pending in the interface. `draft` is a manual edition still open (the edition by hand,
 * INI-047): this view lists it but does not open or close one.
 */
export type RevisionStatus = 'pending' | 'running' | 'completed' | 'failed' | 'draft';

/** Who made the revision: the worker, or a person editing by hand (INI-047). */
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

export type Revision = RevisionIdentity & { input: CreateRevisionInput } & (
    | { status: 'pending' | 'running'; result: null; error: null }
    | { status: 'failed'; result: null; error: RevisionFailure }
    | { status: 'completed'; result: CubicacionRevisionDocument; error: null }
    | { status: 'draft'; result: CubicacionRevisionDocument | null; error: null }
  );

export interface CubicacionApi {
  listSources(projectId: string): Promise<SourceVersion[]>;
  /** Newest first. */
  listRevisions(projectId: string): Promise<RevisionSummary[]>;
  /** 409 `cubicacion_busy` while another revision of the project is pending or running. Same key on a retry. */
  createRevision(projectId: string, input: CreateRevisionInput, idempotencyKey: string): Promise<RevisionSummary>;
  getRevision(projectId: string, revisionId: string): Promise<Revision>;
  listFeedback(projectId: string, revisionId: string): Promise<ReviewFeedback[]>;
  createFeedback(projectId: string, revisionId: string, input: CreateFeedbackInput, idempotencyKey: string): Promise<ReviewFeedback>;
}

/** Whether the worker is still on it: the view keeps asking. */
export const isRunning = (status: RevisionStatus): boolean => status === 'pending' || status === 'running';
