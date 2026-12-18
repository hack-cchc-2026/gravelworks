/**
 * Scripted assistant for `dev:mock` and tests. It follows the protocol of reference spec 006
 * (events, confirmations, receipts, undo) and writes through the same `ApiClient` the app uses,
 * the way the real backend writes through its own services. No model is involved.
 */
import type {
  Affected,
  AssistantApi,
  AssistantConversation,
  AssistantEvent,
  AssistantHistory,
  AssistantMessage,
  AssistantMessageInput,
  AssistantPayload,
  AssistantRole,
  AssistantUndoResult,
  EventHandler,
  OperationStatus,
  ReceiptSummary,
} from './assistant';
import type { ApiClient } from './client';
import { ApiError } from './errors';
import type { Condition, ConditionInput, Shape } from './types';

export type MockAssistantOptions = {
  /** Pause between events, in ms. 0 runs on microtasks only (tests). */
  stepMs?: number;
  uuid?: () => string;
  now?: () => Date;
};

type MockWrites = { createdConditions: string[]; reusedConditions: string[]; shapes: { pageId: string; id: string }[] };

type Listener = { onEvent: EventHandler; close: () => void };

type MockTurn = {
  id: string;
  messageId: string;
  body: string;
  status: OperationStatus;
  events: AssistantEvent[];
  listeners: Set<Listener>;
  cancelled: boolean;
  writes: MockWrites;
};

type ReceiptRecord = { turnId: string; message: AssistantMessage; writes: MockWrites; attempted: boolean };

type MockConversation = {
  id: string;
  sequence: number;
  spentUsd: number;
  messages: AssistantMessage[];
  turns: MockTurn[];
  active: MockTurn | null;
  /** Page where each pending confirmation will draw. */
  cardPages: Map<string, string>;
  receipts: ReceiptRecord[];
};

const CAP_USD = 10;
const TURN_COST_USD = 0.07;

const PROPOSED_CONDITIONS: ConditionInput[] = [
  { name: 'Muros interiores', kind: 'linear', color: '#D9480F', quantities: [{ type: 'lineLength', uom: 'LM' }] },
  { name: 'Tomacorrientes', kind: 'count', color: '#2F9E44', quantities: [{ type: 'count', uom: 'EA' }] },
];

const SHAPE_COUNT = 5;

const ANSWER_TEXT =
  'Esto es una simulación, así que respondo con un guion. En una conversación real puedo:\n\n' +
  '- Proponer **partidas** nuevas para la hoja abierta\n' +
  '- Dibujar mediciones y calcular `cantidades`\n' +
  '- Corregir lo que ya está medido\n\n' +
  'Antes de escribir algo en el proyecto te pido confirmación.';

const PROPOSAL_TEXT = 'Revisé la hoja y tengo una propuesta. Nada se escribe hasta que la confirmes.';
const APPLIED_TEXT = 'Listo, apliqué los cambios en la hoja. Si algo no te convence, puedes deshacerlo.';
const CANCELLED_TEXT = 'Entendido, no cambié nada.';
const NO_PAGE_TEXT = 'Para proponerte una cubicación necesito que abras una hoja del plano.';

function chunks(text: string, parts: number): string[] {
  const words = text.split(/(?<=\s)/);
  const size = Math.ceil(words.length / parts);
  const out: string[] = [];
  for (let i = 0; i < words.length; i += size) out.push(words.slice(i, i + size).join(''));
  return out;
}

export function createMockAssistant(client: Omit<ApiClient, 'assistant'>, options: MockAssistantOptions = {}): AssistantApi {
  const stepMs = options.stepMs ?? 0;
  const uuid = options.uuid ?? (() => crypto.randomUUID());
  const now = options.now ?? (() => new Date());
  const conversations = new Map<string, MockConversation>();

  const step = (): Promise<void> => (stepMs > 0 ? new Promise((resolve) => setTimeout(resolve, stepMs)) : Promise.resolve());

  function conversationOf(projectId: string): MockConversation {
    let conv = conversations.get(projectId);
    if (!conv) {
      conv = { id: uuid(), sequence: 0, spentUsd: 0, messages: [], turns: [], active: null, cardPages: new Map(), receipts: [] };
      conversations.set(projectId, conv);
    }
    return conv;
  }

  function addMessage(conv: MockConversation, turn: MockTurn, role: AssistantRole, content: string, payload: AssistantPayload = {}): AssistantMessage {
    const message: AssistantMessage = {
      id: uuid(),
      message_id: turn.messageId,
      role,
      turn_id: turn.id,
      content,
      payload,
      created_at: now().toISOString(),
    };
    conv.messages.push(message);
    return message;
  }

  function emit<T extends AssistantEvent['type']>(
    conv: MockConversation,
    turn: MockTurn,
    type: T,
    data: Extract<AssistantEvent, { type: T }>['data'],
  ): void {
    conv.sequence += 1;
    const event = { type, sequence: conv.sequence, data } as AssistantEvent;
    turn.events.push(event);
    for (const listener of [...turn.listeners]) {
      try {
        listener.onEvent(event);
      } catch {
        // A faulty consumer must not break the turn.
      }
    }
  }

  function closeListeners(turn: MockTurn) {
    for (const listener of [...turn.listeners]) listener.close();
    turn.listeners.clear();
  }

  /** Streams the saved events after `after` and, while the turn is active, the next ones. */
  function attach(turn: MockTurn, after: number, onEvent: EventHandler, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
      for (const event of turn.events) if (event.sequence > after) onEvent(event);
      if (turn.status !== 'active' || signal?.aborted) {
        resolve();
        return;
      }
      const listener: Listener = {
        onEvent,
        close: () => {
          signal?.removeEventListener('abort', onAbort);
          resolve();
        },
      };
      const onAbort = () => {
        turn.listeners.delete(listener);
        listener.close();
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      turn.listeners.add(listener);
    });
  }

  function finish(conv: MockConversation, turn: MockTurn, status: Exclude<OperationStatus, 'active'>, stage: string, message: string) {
    turn.status = status;
    if (conv.active === turn) conv.active = null;
    const type = status === 'completed' ? 'operation.completed' : status === 'cancelled' ? 'operation.cancelled' : 'operation.failed';
    const error =
      status === 'failed'
        ? { code: 'assistant_response_failed', message, next_step: null, work_outcome: 'nothing_applied' }
        : undefined;
    emit(conv, turn, type, { status, stage, message, ...(error ? { error } : {}) });
    closeListeners(turn);
  }

  function publishReceipt(conv: MockConversation, turn: MockTurn): void {
    const writes = turn.writes;
    if (writes.createdConditions.length === 0 && writes.shapes.length === 0) return;
    const message = addMessage(conv, turn, 'receipt', '');
    const summary: ReceiptSummary = {
      turn_id: turn.id,
      receipt_id: message.id,
      status: 'applied',
      pages: [...new Set(writes.shapes.map((s) => s.pageId))],
      conditions: [...writes.createdConditions, ...writes.reusedConditions],
      created: { conditions: writes.createdConditions.length, shapes: writes.shapes.length },
      updated: { conditions: 0, shapes: 0 },
      deleted: { shapes: 0 },
      scale_pages: [],
      undoable: true,
    };
    message.payload = { receipt: summary };
    conv.receipts.push({ turnId: turn.id, message, writes, attempted: false });
    emit(conv, turn, 'agent.receipt', summary);
  }

  async function streamText(conv: MockConversation, turn: MockTurn, text: string, parts: number): Promise<boolean> {
    for (const piece of chunks(text, parts)) {
      await step();
      if (turn.cancelled) return false;
      emit(conv, turn, 'agent.text.delta', { text: piece });
    }
    addMessage(conv, turn, 'assistant', text);
    return true;
  }

  async function activity(conv: MockConversation, turn: MockTurn, displayText: string): Promise<boolean> {
    const activityId = `activity-${turn.events.filter((e) => e.type === 'agent.activity' && e.data.status === 'running').length + 1}`;
    emit(conv, turn, 'agent.activity', { activity_id: activityId, status: 'running', display_text: displayText });
    await step();
    if (turn.cancelled) return false;
    emit(conv, turn, 'agent.activity', { activity_id: activityId, status: 'completed', display_text: displayText });
    return true;
  }

  function closeTurn(conv: MockConversation, turn: MockTurn) {
    conv.spentUsd = Math.round((conv.spentUsd + TURN_COST_USD) * 100) / 100;
    emit(conv, turn, 'agent.usage', { spent_usd: conv.spentUsd, cap_usd: CAP_USD, unpriced_attempts: 0 });
    finish(conv, turn, 'completed', 'end', 'Terminado.');
  }

  async function findOrCreateCondition(projectId: string, turn: MockTurn, input: ConditionInput): Promise<Condition> {
    const existing = (await client.listConditions(projectId)).find(
      (c) => c.kind === input.kind && c.name.toLowerCase() === input.name.toLowerCase(),
    );
    if (existing) {
      turn.writes.reusedConditions.push(existing.id);
      return existing;
    }
    const created = await client.createCondition(projectId, input);
    turn.writes.createdConditions.push(created.id);
    return created;
  }

  function proposedShapes(pageId: string, linear: Condition, count: Condition, round: number): Shape[] {
    const shift = (round % 5) * 0.03;
    const line = (n: number): Shape => ({
      id: uuid(),
      page_id: pageId,
      condition_id: linear.id,
      type: 'line',
      points: [
        { x: 0.15 + shift, y: 0.2 + n * 0.1 },
        { x: 0.55 + shift, y: 0.2 + n * 0.1 },
      ],
      meta: {},
      z_index: 0,
    });
    const item = (n: number): Shape => ({
      id: uuid(),
      page_id: pageId,
      condition_id: count.id,
      type: 'countItem',
      points: [{ x: 0.2 + n * 0.12 + shift, y: 0.7 }],
      meta: {},
      z_index: 0,
    });
    return [line(0), line(1), item(0), item(1), item(2)];
  }

  async function applyProposal(conv: MockConversation, turn: MockTurn, projectId: string, pageId: string): Promise<void> {
    const conditions: Condition[] = [];
    for (const input of PROPOSED_CONDITIONS) {
      if (turn.cancelled) return;
      conditions.push(await findOrCreateCondition(projectId, turn, input));
    }
    if (turn.cancelled) return;
    const round = conv.receipts.length;
    const shapes = proposedShapes(pageId, conditions[0], conditions[1], round);
    await client.shapesBatch(pageId, { upserts: shapes, deletes: [] });
    turn.writes.shapes.push(...shapes.map((s) => ({ pageId, id: s.id })));
  }

  async function runConfirmed(conv: MockConversation, projectId: string, turn: MockTurn, confirmationId: string) {
    const card = conv.messages.find((m) => m.payload.confirmation_id === confirmationId);
    const pageId = conv.cardPages.get(confirmationId);
    if (card) card.payload = { ...card.payload, status: 'confirmed' };
    emit(conv, turn, 'agent.confirmation.resolved', { confirmation_id: confirmationId, status: 'confirmed' });
    if (!(await activity(conv, turn, 'Drawing and adjusting geometry'))) return;
    if (!pageId) throw new ApiError(409, 'not_pending', 'La hoja de la propuesta ya no está disponible.');
    await applyProposal(conv, turn, projectId, pageId);
    if (turn.cancelled) return;
    if (!(await streamText(conv, turn, APPLIED_TEXT, 3))) return;
    publishReceipt(conv, turn);
    closeTurn(conv, turn);
  }

  function cancelCard(conv: MockConversation, turn: MockTurn, confirmationId: string) {
    const card = conv.messages.find((m) => m.payload.confirmation_id === confirmationId);
    if (card) card.payload = { ...card.payload, status: 'cancelled' };
    emit(conv, turn, 'agent.confirmation.resolved', { confirmation_id: confirmationId, status: 'cancelled' });
  }

  async function propose(conv: MockConversation, turn: MockTurn, pageId: string) {
    if (!(await activity(conv, turn, 'Reviewing the plan'))) return;
    if (!(await streamText(conv, turn, PROPOSAL_TEXT, 3))) return;
    const page = await client.getPage(pageId).catch(() => null);
    const confirmationId = uuid();
    const affected: Affected[] = [
      { kind: 'condition', count: PROPOSED_CONDITIONS.length },
      { kind: 'measurement', count: SHAPE_COUNT },
    ];
    const request = {
      message_id: turn.messageId,
      confirmation_id: confirmationId,
      label: 'Aplicar cambios',
      title: `¿Crear ${PROPOSED_CONDITIONS.length} partidas y dibujar ${SHAPE_COUNT} mediciones en ${page?.name ?? 'esta hoja'}?`,
      quantity: null,
      affected,
      reversible: true,
      confirm_label: 'Aplicar',
    };
    conv.cardPages.set(confirmationId, pageId);
    addMessage(conv, turn, 'confirmation', request.title, {
      confirmation_id: confirmationId,
      label: request.label,
      title: request.title,
      quantity: null,
      affected,
      reversible: true,
      confirm_label: request.confirm_label,
      status: 'pending',
    });
    emit(conv, turn, 'agent.confirmation.requested', request);
    closeTurn(conv, turn);
  }

  async function run(conv: MockConversation, projectId: string, turn: MockTurn, input: AssistantMessageInput) {
    try {
      await step();
      if (turn.cancelled) return;
      const decision = input.confirmation_decision;
      if (decision) {
        if (decision.decision === 'cancel') {
          cancelCard(conv, turn, decision.confirmation_id);
          if (await streamText(conv, turn, CANCELLED_TEXT, 1)) closeTurn(conv, turn);
        } else {
          await runConfirmed(conv, projectId, turn, decision.confirmation_id);
        }
      } else if (input.content.includes('?')) {
        if (!(await activity(conv, turn, 'Reviewing the plan'))) return;
        if (await streamText(conv, turn, ANSWER_TEXT, 4)) closeTurn(conv, turn);
      } else if (!input.current_page_id) {
        if (await streamText(conv, turn, NO_PAGE_TEXT, 2)) closeTurn(conv, turn);
      } else {
        await propose(conv, turn, input.current_page_id);
      }
    } catch (error) {
      if (turn.cancelled || turn.status !== 'active') return;
      const message = error instanceof Error ? error.message : 'El asistente no pudo completar la solicitud.';
      publishReceipt(conv, turn);
      finish(conv, turn, 'failed', 'run', message);
    }
  }

  function startTurn(conv: MockConversation, messageId: string, body: string): MockTurn {
    const turn: MockTurn = {
      id: uuid(),
      messageId,
      body,
      status: 'active',
      events: [],
      listeners: new Set(),
      cancelled: false,
      writes: { createdConditions: [], reusedConditions: [], shapes: [] },
    };
    conv.turns.push(turn);
    conv.active = turn;
    return turn;
  }

  /** Stops the active turn: what was already written is kept and gets its receipt. */
  function cancelTurn(conv: MockConversation, turn: MockTurn, stage: string) {
    if (turn.status !== 'active') return;
    turn.cancelled = true;
    publishReceipt(conv, turn);
    finish(conv, turn, 'cancelled', stage, 'Detenido. Lo que ya se había hecho queda guardado.');
  }

  function expirePending(conv: MockConversation, turn: MockTurn) {
    for (const message of conv.messages) {
      if (message.role === 'confirmation' && message.payload.status === 'pending') {
        message.payload = { ...message.payload, status: 'expired' };
        emit(conv, turn, 'agent.confirmation.resolved', { confirmation_id: message.payload.confirmation_id ?? '', status: 'expired' });
      }
    }
  }

  return {
    async getHistory(projectId): Promise<AssistantHistory> {
      await client.getProject(projectId);
      const conv = conversationOf(projectId);
      const conversation: AssistantConversation = {
        id: conv.id,
        spent_usd: conv.spentUsd,
        cap_usd: CAP_USD,
        unpriced_attempts: 0,
        trade_guides: [],
      };
      return structuredClone({
        conversation,
        messages: conv.messages,
        operations: conv.turns.map((t) => ({ message_id: t.messageId, turn_id: t.id, status: t.status })),
      });
    },

    async sendMessage(projectId, input, onEvent, signal) {
      const conv = conversationOf(projectId);
      const body = JSON.stringify(input);
      const existing = conv.turns.find((t) => t.messageId === input.message_id);
      if (existing) {
        if (existing.body !== body) {
          throw new ApiError(409, 'message_conflict', 'This request conflicts with the saved chat.', { message_id: input.message_id });
        }
        return attach(existing, 0, onEvent, signal);
      }
      const decision = input.confirmation_decision;
      if (decision) {
        const card = conv.messages.find((m) => m.payload.confirmation_id === decision.confirmation_id);
        if (!card || card.payload.status !== 'pending') {
          throw new ApiError(409, 'not_pending', 'This change is no longer waiting for a decision.', {
            confirmation_id: decision.confirmation_id,
          });
        }
      }
      if (conv.active) {
        throw new ApiError(409, 'project_busy', 'Another request is already running on this project.', {
          kind: 'message',
          active_operation_id: conv.active.id,
          retry_after_seconds: 1,
        });
      }

      // Everything up to `run.started` is synchronous, so the claim on the project is atomic.
      const turn = startTurn(conv, input.message_id, body);
      addMessage(conv, turn, 'user', input.content);
      emit(conv, turn, 'run.started', { message_id: input.message_id, conversation_id: conv.id, turn_id: turn.id, status: 'active' });
      if (!decision) expirePending(conv, turn);
      const stream = attach(turn, 0, onEvent, signal);
      void run(conv, projectId, turn, input);
      return stream;
    },

    async resumeStream(projectId, messageId, afterSequence, onEvent, signal) {
      const turn = conversationOf(projectId).turns.find((t) => t.messageId === messageId);
      if (!turn) throw new ApiError(404, 'not_found', 'El mensaje no existe.');
      return attach(turn, afterSequence, onEvent, signal);
    },

    async stop(projectId, messageId) {
      const conv = conversationOf(projectId);
      const turn = conv.turns.find((t) => t.messageId === messageId);
      if (!turn) throw new ApiError(404, 'not_found', 'El mensaje no existe.');
      cancelTurn(conv, turn, 'stop');
      return { status: turn.status };
    },

    async reset(projectId) {
      const conv = conversationOf(projectId);
      if (conv.active) cancelTurn(conv, conv.active, 'reset');
      conversations.delete(projectId);
    },

    async undoTurn(turnId): Promise<AssistantUndoResult> {
      const conv = [...conversations.values()].find((c) => c.turns.some((t) => t.id === turnId));
      if (!conv) throw new ApiError(404, 'not_found', 'El mensaje no existe.');
      const record = conv.receipts.find((r) => r.turnId === turnId);
      if (!record) throw new ApiError(409, 'UNDO_UNSUPPORTED', 'This message has no changes to undo.');
      if (record.attempted) throw new ApiError(409, 'UNDO_ATTEMPTED', 'Undo was already attempted for this message.');
      if (conv.receipts.at(-1) !== record) throw new ApiError(409, 'UNDO_NOT_LATEST', 'Only the latest takeoff-changing message can be undone.');
      if (conv.active) throw new ApiError(409, 'project_busy', 'Another request is already running on this project.', { kind: 'mutation' });

      const { writes } = record;
      const mine = new Set(writes.shapes.map((s) => s.id));
      const pageIds = [...new Set(writes.shapes.map((s) => s.pageId))];
      // A condition created by this turn can only be deleted if nobody else drew on it since.
      if (writes.createdConditions.length > 0) {
        const projectId = [...conversations.entries()].find(([, c]) => c === conv)![0];
        for (const page of await client.listPages(projectId)) {
          const { shapes } = await client.getTakeoff(page.id);
          if (shapes.some((s) => writes.createdConditions.includes(s.condition_id) && !mine.has(s.id))) {
            throw new ApiError(409, 'UNDO_CHANGED', 'The takeoff changed after this message.');
          }
        }
      }

      record.attempted = true;
      const outcomes: AssistantUndoResult['outcomes'] = [];
      const present = new Map<string, string[]>();
      for (const pageId of pageIds) {
        const { shapes } = await client.getTakeoff(pageId);
        present.set(pageId, shapes.filter((s) => mine.has(s.id)).map((s) => s.id));
      }
      for (const [pageId, ids] of present) {
        if (ids.length > 0) await client.shapesBatch(pageId, { upserts: [], deletes: ids });
        outcomes.push({ page_id: pageId, removed: ids, restored: [] });
      }
      for (const conditionId of writes.createdConditions) await client.deleteCondition(conditionId).catch(() => undefined);

      const changed = outcomes.some((o) => o.removed.length > 0) || writes.createdConditions.length > 0;
      const result: AssistantUndoResult = {
        status: changed ? 'completed' : 'noop',
        result: changed ? 'Se deshicieron los cambios de este mensaje.' : 'No había nada que deshacer.',
        outcomes,
        measurements: [],
      };
      record.message.payload = { ...record.message.payload, undo_result: { status: result.status, result: result.result } };
      return structuredClone(result);
    },
  };
}
