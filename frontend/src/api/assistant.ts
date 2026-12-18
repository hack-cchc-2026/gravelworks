/**
 * Types and interface of the assistant API (reference spec 006 §4).
 * The wire format of an event is `id: N` / `event: type` / `data: {payload}`;
 * the client assembles `{ type, sequence, data }` from it.
 */

export type AssistantRole = 'user' | 'assistant' | 'confirmation' | 'receipt';

export type ConfirmationStatus = 'pending' | 'confirmed' | 'cancelled' | 'expired' | 'stale';

export type AffectedKind = 'condition' | 'measurement' | 'scale';
export type Affected = { kind: AffectedKind; count: number };

export type ReceiptSummary = {
  turn_id: string;
  receipt_id: string;
  status: string;
  pages: string[];
  conditions: string[];
  created: { conditions: number; shapes: number };
  updated: { conditions: number; shapes: number };
  deleted: { shapes: number };
  scale_pages: string[];
  undoable: boolean;
};

export type AssistantUndoResult = {
  status: 'completed' | 'noop';
  result: string;
  outcomes: { page_id: string; removed: string[]; restored: string[] }[];
  measurements: unknown[];
};

export type AssistantErrorInfo = { code: string; message: string; next_step?: string | null; work_outcome?: string | null };

/** Public fields of a stored message (reference spec 006 §4.2). Every field is optional. */
export type AssistantPayload = {
  confirmation_id?: string;
  label?: string;
  title?: string;
  quantity?: string | null;
  affected?: Affected[];
  reversible?: boolean;
  confirm_label?: string;
  status?: ConfirmationStatus;
  result?: string | null;
  detail?: string | null;
  receipt?: ReceiptSummary;
  undo_result?: AssistantUndoResult | { status: string; result: string } | null;
  usage_limit_blocked?: boolean;
  error?: { code: string; message: string } | null;
};

export type AssistantMessage = {
  id: string;
  message_id: string | null;
  role: AssistantRole;
  turn_id: string;
  content: string;
  payload: AssistantPayload;
  created_at: string | null;
};

export type OperationStatus = 'active' | 'completed' | 'cancelled' | 'failed' | 'interrupted';
export type AssistantOperation = { message_id: string; turn_id: string; status: OperationStatus };

export type AssistantConversation = {
  id: string;
  spent_usd: number;
  cap_usd: number;
  unpriced_attempts: number;
  trade_guides: string[];
};

export type AssistantHistory = {
  conversation: AssistantConversation;
  messages: AssistantMessage[];
  operations: AssistantOperation[];
};

export type ConfirmationDecision = { confirmation_id: string; decision: 'confirm' | 'cancel' };

/** The backend rejects unknown keys, so only these are ever sent. */
export type AssistantMessageInput = {
  message_id: string;
  content: string;
  current_page_id?: string | null;
  confirmation_decision?: ConfirmationDecision;
};

export type ActivityStatus = 'queued' | 'running' | 'completed' | 'failed' | 'interrupted' | 'held';

export type ConfirmationRequest = {
  message_id: string;
  confirmation_id: string;
  label: string;
  title: string;
  quantity: string | null;
  affected: Affected[];
  reversible: boolean;
  confirm_label: string;
};

export type TerminalData = { status: string; stage?: string; message?: string; error?: AssistantErrorInfo };

type EventBase<Type extends string, Data> = { type: Type; sequence: number; data: Data };

export type AssistantEvent =
  | EventBase<'run.started', { message_id: string; conversation_id: string; turn_id: string; status: string }>
  | EventBase<'agent.text.delta', { text: string }>
  | EventBase<'agent.activity', { activity_id: string; status: ActivityStatus; display_text: string }>
  | EventBase<'agent.confirmation.requested', ConfirmationRequest>
  | EventBase<
      'agent.confirmation.resolved',
      { confirmation_id: string; status: Exclude<ConfirmationStatus, 'pending'>; result?: string | null; detail?: string | null }
    >
  | EventBase<'agent.receipt', ReceiptSummary>
  | EventBase<'agent.undo.resolved', { turn_id: string; status: 'completed' | 'noop'; result: string }>
  | EventBase<'agent.usage', { spent_usd: number; cap_usd: number; unpriced_attempts: number }>
  | EventBase<'operation.completed', TerminalData>
  | EventBase<'operation.cancelled', TerminalData>
  | EventBase<'operation.failed', TerminalData>;

export type AssistantEventType = AssistantEvent['type'];

export const TERMINAL_EVENT_TYPES: readonly AssistantEventType[] = ['operation.completed', 'operation.cancelled', 'operation.failed'];

export function isTerminalEvent(event: AssistantEvent): boolean {
  return TERMINAL_EVENT_TYPES.includes(event.type);
}

const KNOWN_EVENT_TYPES: readonly string[] = [
  'run.started',
  'agent.text.delta',
  'agent.activity',
  'agent.confirmation.requested',
  'agent.confirmation.resolved',
  'agent.receipt',
  'agent.undo.resolved',
  'agent.usage',
  ...TERMINAL_EVENT_TYPES,
];

export function isKnownEventType(type: string): type is AssistantEventType {
  return KNOWN_EVENT_TYPES.includes(type);
}

export type EventHandler = (event: AssistantEvent) => void;

export interface AssistantApi {
  /** Never starts work. */
  getHistory(projectId: string): Promise<AssistantHistory>;
  /** Sends a message and resolves when the stream closes. Rejects if the request itself fails. */
  sendMessage(projectId: string, input: AssistantMessageInput, onEvent: EventHandler, signal?: AbortSignal): Promise<void>;
  /** Re-attaches to the stream of a message, from the event after `afterSequence`. */
  resumeStream(projectId: string, messageId: string, afterSequence: number, onEvent: EventHandler, signal?: AbortSignal): Promise<void>;
  stop(projectId: string, messageId: string): Promise<{ status: string }>;
  /** New and empty conversation. Whatever was written stays. */
  reset(projectId: string): Promise<void>;
  /** Reverts the changes of the latest turn that wrote. */
  undoTurn(turnId: string): Promise<AssistantUndoResult>;
}
