import type { CreateFeedbackInput, CreateRevisionInput } from './cubicacion';

/**
 * Copiloto of a cubicación revision (reference spec 012 §3 and §4). It reads the revision and proposes; it never
 * writes. A proposal is written by the browser when the person confirms it, through the routes of contract 03 with
 * `Idempotency-Key = proposal_id`.
 */

export type ProposalKind = 'feedback' | 'refine' | 'edit';
/**
 * Derived by the server on every read: confirmed if a feedback or a revision carries the proposal id as its key;
 * expired when it no longer applies (the revision changed state, or a newer proposal replaced it).
 */
export type ProposalStatus = 'pending' | 'confirmed' | 'dismissed' | 'expired';

/** The whole body of `POST /cubicaciones` for a refinement, built by the server: the browser sends it as is. */
export type CopilotoRefineInput = Extract<CreateRevisionInput, { based_on_revision_id: string }>;

export type CopilotoProposal = {
  proposal_id: string;
  kind: ProposalKind;
  status: ProposalStatus;
  /** Readable summary written by the server (partida, action, from → to). */
  summary: string;
  /** Only for `feedback`: what «Confirmar» sends to `POST /cubicaciones/{rev}/feedback`. */
  feedback: CreateFeedbackInput | null;
  /** Only for `refine`: the complete request of the child revision (`based_on_revision_id`, `feedback_ids`, sources…). */
  refine: CopilotoRefineInput | null;
  /** The feedback or revision created when it was confirmed. */
  result_id: string | null;
};

/** Answer buttons of a question: each one sends its text as the next message. */
export type CopilotoAfinar = { tema: string; opciones: string[] };

/** A sheet with the evidence; `page_id` null means the evidence has no sheet to open (a document citation). */
export type CopilotoEvidenceLink = { evidence_id: string; page_id: string | null; label: string };

export type CopilotoUsage = { cost_usd: number | null; spent_usd: number; cap_usd: number };

/** `capped`: the conversation reached its spending cap and the answer was written without the model. */
export type CopilotoTurnStatus = 'completed' | 'failed' | 'capped';

export type CopilotoTurn = {
  message_id: string;
  user_text: string;
  status: CopilotoTurnStatus;
  text: string;
  proposals: CopilotoProposal[];
  afinar: CopilotoAfinar | null;
  evidence_links: CopilotoEvidenceLink[];
  usage: CopilotoUsage;
  created_at: string;
};

export type CopilotoHistory = { conversation_id: string; turns: CopilotoTurn[] };

/** How the message was written: typed by the person, or one of the `afinar` buttons. */
export type CopilotoVia = 'texto' | 'afinar';

export type CopilotoMessageInput = { message_id: string; content: string; via?: CopilotoVia };

export interface CopilotoApi {
  /** The current conversation of the revision, oldest turn first, with the derived status of every proposal. */
  history(projectId: string, revisionId: string): Promise<CopilotoHistory>;
  /**
   * One turn, answered whole (no streaming). Idempotent by `message_id`: the same body answers the stored turn,
   * another body 409 `message_conflict`. 409 `copilot_busy` while another turn of the revision runs; 503
   * `copiloto_unavailable` when the copiloto is off.
   */
  send(projectId: string, revisionId: string, input: CopilotoMessageInput): Promise<CopilotoTurn>;
  /** Marks a proposal dismissed (idempotent). */
  dismiss(projectId: string, revisionId: string, proposalId: string): Promise<CopilotoProposal>;
  /** Starts a new conversation for the revision. */
  reset(projectId: string, revisionId: string): Promise<{ conversation_id: string }>;
}
