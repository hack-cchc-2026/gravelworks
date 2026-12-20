import type { CopilotoEvidenceLink, CopilotoRefineInput, CopilotoTurnStatus, CopilotoUsage, CopilotoVia, ProposalStatus } from './copiloto';
import type { CreateFeedbackInput } from './cubicacion';

/**
 * Copiloto of the project (reference spec 013): one conversation per project, in the side panel. The view that is
 * open travels as `context` and decides what the copiloto can read. It never writes: a proposal is written when the
 * person confirms it, by the browser (the cubicación proposals of spec 012, with `Idempotency-Key = proposal_id`) or
 * by the server (study and budget, `POST /copiloto/proposals/{id}/confirm` with the person's name).
 */

/** The view the panel is on. `otro` = a view of the project without copiloto tools of its own. */
export type CopilotoView = 'cubicacion' | 'estudio' | 'propuesta' | 'otro';

/** `revision_id` is required with `cubicacion` (422 without it) and ignored with the other views. */
export type CopilotoContext = { view: CopilotoView; revision_id?: string };

export type ProjectProposalKind =
  | 'feedback'
  | 'refine'
  | 'edit'
  | 'estudio_adoptar'
  | 'estudio_cantidad'
  | 'estudio_decision'
  | 'presupuesto_actualizar'
  | 'oferta_congelar';

/** What a study or budget proposal acts on (contract 05 §8). `label` is what the person reads. Null in the 012 kinds. */
export type ProposalTarget = { type: 'study_item' | 'budget' | 'offer' | 'publication_entry'; id: string; label: string };

/** One value that changes, already formatted by the server (before → after). `null` reads «—». */
export type ProposalChange = { label: string; before: string | null; after: string | null };

/** The budget before and after, computed dry by the server. Only in `presupuesto_actualizar`. */
export type BudgetPreview = {
  currency: 'CLP' | 'UF';
  total_before: string | null;
  total_after: string | null;
  /** Server text: only their count is shown. */
  blockers_after: string[];
};

export type ProjectProposal = {
  proposal_id: string;
  kind: ProjectProposalKind;
  status: ProposalStatus;
  /** Title written by the server; what is sent is read from the payload, `target`, `changes` and `budget_preview`. */
  summary: string;
  /** `browser`: the panel writes with the routes of contract 03 (012 kinds). `server`: the panel calls `/confirm`. */
  confirm_via: 'browser' | 'server';
  target: ProposalTarget | null;
  /** What is sent, from → to. Empty in the 012 kinds. */
  changes: ProposalChange[];
  budget_preview: BudgetPreview | null;
  /** Only for `feedback`. */
  feedback: CreateFeedbackInput | null;
  /** Only for `refine`: the whole request of the child revision. */
  refine: CopilotoRefineInput | null;
  /** 012: the feedback or revision created. 013: the partida, the offer or the project. */
  result_id: string | null;
  /** 013 confirmed: the response of the service (ItemOut, BudgetOut or OfferOut). Never shown as text. */
  result: Record<string, unknown> | null;
  confirmed_by: string | null;
  confirmed_at: string | null;
};

export type ProjectTurn = {
  message_id: string;
  user_text: string;
  status: CopilotoTurnStatus;
  text: string;
  proposals: ProjectProposal[];
  afinar: { tema: string; opciones: string[] } | null;
  evidence_links: CopilotoEvidenceLink[];
  usage: CopilotoUsage;
  created_at: string;
  /** The view the turn was asked from: the revision of a cubicación turn is the one its proposals belong to. */
  context: { view: CopilotoView; revision_id: string | null };
};

export type ProjectHistory = { conversation_id: string; turns: ProjectTurn[] };

export type ProjectMessageInput = { message_id: string; content: string; via: CopilotoVia; context: CopilotoContext };

export interface ProjectCopilotoApi {
  /** The conversation of the project, oldest turn first, with the derived status of every proposal. */
  history(projectId: string): Promise<ProjectHistory>;
  /** One turn. Idempotent by `message_id` (409 `message_conflict`); 409 `copilot_busy`; 503 `copiloto_unavailable`. */
  send(projectId: string, input: ProjectMessageInput): Promise<ProjectTurn>;
  dismiss(projectId: string, proposalId: string): Promise<ProjectProposal>;
  /**
   * Runs a `confirm_via = server` proposal with its stored payload, in the name of `reviewer`. Idempotent. 409
   * `stale_version` (it is then `expired`), `proposal_not_pending` (`details.reason`), `copilot_busy`,
   * `offer_incomplete`; 422 `invalid_study` (it stays `pending`).
   */
  confirm(projectId: string, proposalId: string, input: { reviewer: string }): Promise<ProjectProposal>;
  reset(projectId: string): Promise<{ conversation_id: string }>;
}
