import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import { ApiError, errorMessage } from '../api';
import type {
  ActivityStatus,
  AssistantEvent,
  AssistantHistory,
  AssistantMessage,
  AssistantUndoResult,
  ConfirmationStatus,
  EventHandler,
  ReceiptSummary,
} from '../api/assistant';
import { isTerminalEvent } from '../api/assistant';
import { useApi } from '../api/context';
import { queryKeys } from '../api/queries';
import { activityText, failureText, TEXTS } from './texts';

export type Phase = 'loading' | 'idle' | 'running' | 'stopping' | 'loadFailed';

export type LiveActivity = { id: string; status: ActivityStatus; text: string };

type Live = {
  startedAt: number;
  messageId: string;
  /** Messages of the turn in progress, built from events. The server replaces them when the stream ends. */
  items: AssistantMessage[];
  activities: LiveActivity[];
  lastDeltaAt: number | null;
  usage: { spent_usd: number; cap_usd: number } | null;
  /** On re-attach the replay rebuilds this turn, so its stored messages (except the user's) are not shown twice. */
  replaceTurnId: string | null;
};

type Resolution = { status: Exclude<ConfirmationStatus, 'pending'>; result?: string | null; detail?: string | null };

export type AssistantError = { message: string; busy?: boolean; reload?: boolean };

type State = {
  phase: Phase;
  history: AssistantHistory | null;
  optimistic: AssistantMessage | null;
  live: Live | null;
  resolutions: Record<string, Resolution>;
  error: AssistantError | null;
  reconnecting: boolean;
  returnedDraft: { text: string; n: number } | null;
  undoing: string | null;
};

const initialState: State = {
  phase: 'loading',
  history: null,
  optimistic: null,
  live: null,
  resolutions: {},
  error: null,
  reconnecting: false,
  returnedDraft: null,
  undoing: null,
};

type Action =
  | { type: 'loading' }
  | { type: 'loaded'; history: AssistantHistory }
  | { type: 'loadFailed'; error: AssistantError }
  | { type: 'resumeStarted'; history: AssistantHistory; messageId: string; turnId: string; now: number }
  | { type: 'sendStarted'; message: AssistantMessage; now: number }
  | { type: 'sendFailed'; error: AssistantError; draft: string | null }
  | { type: 'event'; event: AssistantEvent; now: number }
  | { type: 'synced'; history: AssistantHistory }
  | { type: 'reconnecting' }
  | { type: 'stopping' }
  | { type: 'stopFailed'; error: AssistantError }
  | { type: 'error'; error: AssistantError | null }
  | { type: 'undoing'; turnId: string | null };

function upsertActivity(list: LiveActivity[], next: LiveActivity): LiveActivity[] {
  return list.some((a) => a.id === next.id) ? list.map((a) => (a.id === next.id ? next : a)) : [...list, next];
}

function liveMessage(live: Live, role: AssistantMessage['role'], suffix: string, content: string, payload: AssistantMessage['payload']): AssistantMessage {
  return {
    id: `live-${live.messageId}-${suffix}`,
    message_id: live.messageId,
    role,
    turn_id: '',
    content,
    payload,
    created_at: null,
  };
}

function applyEvent(state: State, event: AssistantEvent, now: number): State {
  const live = state.live;
  if (!live) return state;
  const base: State = { ...state, reconnecting: false };
  switch (event.type) {
    case 'run.started':
      return base;
    case 'agent.text.delta': {
      const last = live.items.at(-1);
      const items =
        last && last.role === 'assistant'
          ? [...live.items.slice(0, -1), { ...last, content: last.content + event.data.text }]
          : [...live.items, liveMessage(live, 'assistant', `text${live.items.length}`, event.data.text, {})];
      return { ...base, live: { ...live, items, lastDeltaAt: now } };
    }
    case 'agent.activity':
      return {
        ...base,
        live: { ...live, activities: upsertActivity(live.activities, { id: event.data.activity_id, status: event.data.status, text: activityText(event.data.display_text) }) },
      };
    case 'agent.confirmation.requested': {
      const { confirmation_id: id, label, title, quantity, affected, reversible, confirm_label } = event.data;
      if (live.items.some((m) => m.payload.confirmation_id === id)) return base;
      const card = liveMessage(live, 'confirmation', `card-${id}`, title, { confirmation_id: id, label, title, quantity, affected, reversible, confirm_label, status: 'pending' });
      return { ...base, live: { ...live, items: [...live.items, card] } };
    }
    case 'agent.confirmation.resolved':
      return {
        ...base,
        resolutions: { ...state.resolutions, [event.data.confirmation_id]: { status: event.data.status, result: event.data.result, detail: event.data.detail } },
      };
    case 'agent.receipt': {
      const receipt = liveMessage(live, 'receipt', `receipt-${event.data.receipt_id}`, '', { receipt: event.data });
      receipt.turn_id = event.data.turn_id;
      return { ...base, live: { ...live, items: [...live.items, receipt] } };
    }
    case 'agent.usage':
      return { ...base, live: { ...live, usage: { spent_usd: event.data.spent_usd, cap_usd: event.data.cap_usd } } };
    case 'operation.failed':
      return { ...base, error: { message: failureText(event.data.error) } };
    default:
      return base;
  }
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'loading':
      return { ...initialState };
    case 'loaded':
      return { ...state, phase: 'idle', history: action.history, live: null, optimistic: null, resolutions: {}, error: null, reconnecting: false, undoing: null };
    case 'synced':
      return { ...state, phase: 'idle', history: action.history, live: null, optimistic: null, resolutions: {}, reconnecting: false, undoing: null };
    case 'loadFailed':
      return { ...state, phase: 'loadFailed', error: action.error, reconnecting: false };
    case 'resumeStarted':
      return {
        ...state,
        phase: 'running',
        history: action.history,
        optimistic: null,
        resolutions: {},
        error: null,
        live: { startedAt: action.now, messageId: action.messageId, items: [], activities: [], lastDeltaAt: null, usage: null, replaceTurnId: action.turnId },
      };
    case 'sendStarted':
      return {
        ...state,
        phase: 'running',
        optimistic: action.message,
        error: null,
        returnedDraft: null,
        live: { startedAt: action.now, messageId: action.message.message_id ?? '', items: [], activities: [], lastDeltaAt: null, usage: null, replaceTurnId: null },
      };
    case 'sendFailed':
      return {
        ...state,
        phase: 'idle',
        optimistic: null,
        live: null,
        error: action.error,
        returnedDraft: action.draft === null ? state.returnedDraft : { text: action.draft, n: (state.returnedDraft?.n ?? 0) + 1 },
      };
    case 'event':
      return applyEvent(state, action.event, action.now);
    case 'reconnecting':
      return { ...state, reconnecting: true };
    case 'stopping':
      return { ...state, phase: 'stopping' };
    case 'stopFailed':
      return { ...state, phase: 'running', error: action.error };
    case 'error':
      return { ...state, error: action.error };
    case 'undoing':
      return { ...state, undoing: action.turnId };
  }
}

/** What to do with a failed request before `run.started`: show it, and offer Stop if the project is busy. */
function toError(error: unknown): AssistantError {
  const busy = error instanceof ApiError && error.code === 'project_busy' && error.details.kind === 'message';
  return { message: errorMessage(error), busy };
}

export type UseAssistantOptions = {
  /** Waits `ms` before a reconnection attempt. Injectable so tests need no real delay. */
  sleep?: (ms: number) => Promise<void>;
  /** False where there is no assistant behind the panel (the views of the project): nothing is asked of the API. */
  enabled?: boolean;
};

/** What a panel without a backend holds in place of the history: an empty conversation. */
const NO_HISTORY: AssistantHistory = {
  conversation: { id: '', spent_usd: 0, cap_usd: 0, unpriced_attempts: 0, trade_guides: [] },
  messages: [],
  operations: [],
};

const MAX_RECONNECTS = 5;
export const reconnectDelay = (attempt: number) => Math.min(1000 * 2 ** attempt, 10_000);

export function useAssistant(projectId: string, pageId: string, options: UseAssistantOptions = {}) {
  const api = useApi().assistant;
  const queryClient = useQueryClient();
  const [state, dispatch] = useReducer(reducer, initialState);
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const enabled = options.enabled !== false;

  // Latest values for async code that outlives a render.
  const latest = useRef({ state, pageId, sleep });
  useEffect(() => {
    latest.current = { state, pageId, sleep };
  });
  const streamAbort = useRef<AbortController | null>(null);
  /** Lives as long as the hook is mounted. */
  const life = useRef<AbortController | null>(null);
  const driving = useRef(false);

  const refresh = useCallback(
    (receipt: Pick<ReceiptSummary, 'pages' | 'scale_pages'> | null, extraPages: string[] = []) => {
      invalidateTakeoff(queryClient, projectId, receipt, extraPages);
    },
    [queryClient, projectId],
  );

  const receiptOfTurn = useCallback((turnId: string): ReceiptSummary | null => {
    const { state: current } = latest.current;
    const all = [...(current.history?.messages ?? []), ...(current.live?.items ?? [])];
    return all.find((m) => m.role === 'receipt' && m.payload.receipt?.turn_id === turnId)?.payload.receipt ?? null;
  }, []);

  /** Reads the stream until it closes, reconnecting if it ends early, then reloads the history. */
  const drive = useCallback(
    async (messageId: string, open: (onEvent: EventHandler, signal: AbortSignal) => Promise<void>, alreadyStarted: boolean, draft: string | null) => {
      streamAbort.current?.abort();
      const controller = new AbortController();
      streamAbort.current = controller;
      const { signal } = controller;
      driving.current = true;

      let lastSequence = 0;
      let started = alreadyStarted;
      let terminal = false;
      let gotEvent = false;
      const handle: EventHandler = (event) => {
        if (event.sequence <= lastSequence) return;
        lastSequence = event.sequence;
        gotEvent = true;
        if (event.type === 'run.started') started = true;
        if (event.type === 'agent.receipt') refresh(event.data);
        if (event.type === 'agent.undo.resolved') refresh(receiptOfTurn(event.data.turn_id));
        if (isTerminalEvent(event)) terminal = true;
        dispatch({ type: 'event', event, now: Date.now() });
      };

      const sync = async () => {
        try {
          const history = await api.getHistory(projectId);
          if (!signal.aborted) dispatch({ type: 'synced', history });
        } catch (error) {
          if (!signal.aborted) dispatch({ type: 'loadFailed', error: { message: errorMessage(error), reload: true } });
        }
      };

      try {
        let current = open;
        let attempt = 0;
        for (;;) {
          gotEvent = false;
          try {
            await current(handle, signal);
          } catch (error) {
            if (signal.aborted) return;
            if (!started) {
              dispatch({ type: 'sendFailed', error: toError(error), draft });
              return;
            }
            // A rejected re-attach (message gone, not allowed) cannot improve with retries.
            if (error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 429) {
              await sync();
              return;
            }
          }
          if (signal.aborted) return;
          if (terminal) break;
          if (!started) {
            dispatch({ type: 'sendFailed', error: { message: errorMessage(null) }, draft });
            return;
          }
          if (gotEvent) attempt = 0;
          // The stream closed without a terminal event: maybe the turn already finished.
          try {
            const history = await api.getHistory(projectId);
            if (signal.aborted) return;
            const operation = history.operations.find((o) => o.message_id === messageId);
            if (operation && operation.status !== 'active') {
              dispatch({ type: 'synced', history });
              return;
            }
          } catch {
            // Counts as a failed attempt below.
          }
          if (attempt >= MAX_RECONNECTS) {
            dispatch({ type: 'loadFailed', error: { message: TEXTS.connectionLost, reload: true } });
            return;
          }
          dispatch({ type: 'reconnecting' });
          await latest.current.sleep(reconnectDelay(attempt));
          attempt += 1;
          if (signal.aborted) return;
          current = (onEvent, s) => api.resumeStream(projectId, messageId, lastSequence, onEvent, s);
        }
        await sync();
      } finally {
        if (streamAbort.current === controller) {
          driving.current = false;
          streamAbort.current = null;
        }
      }
    },
    [api, projectId, refresh, receiptOfTurn],
  );

  const load = useCallback(
    async (signal: AbortSignal) => {
      if (!enabled) {
        dispatch({ type: 'loaded', history: NO_HISTORY });
        return;
      }
      dispatch({ type: 'loading' });
      let history: AssistantHistory;
      try {
        history = await api.getHistory(projectId);
      } catch {
        if (!signal.aborted) dispatch({ type: 'loadFailed', error: { message: TEXTS.loadFailed, reload: true } });
        return;
      }
      if (signal.aborted) return;
      const active = history.operations.findLast((o) => o.status === 'active');
      if (!active) {
        dispatch({ type: 'loaded', history });
        return;
      }
      dispatch({ type: 'resumeStarted', history, messageId: active.message_id, turnId: active.turn_id, now: Date.now() });
      void drive(active.message_id, (onEvent, s) => api.resumeStream(projectId, active.message_id, 0, onEvent, s), true, null);
    },
    [api, projectId, drive, enabled],
  );

  const reload = useCallback(() => {
    streamAbort.current?.abort();
    driving.current = false;
    void load((life.current ?? new AbortController()).signal);
  }, [load]);

  useEffect(() => {
    const controller = new AbortController();
    life.current = controller;
    void load(controller.signal);
    return () => {
      controller.abort();
      streamAbort.current?.abort();
      streamAbort.current = null;
      driving.current = false;
    };
  }, [load]);

  const submit = useCallback(
    (content: string, decision: { confirmation_id: string; decision: 'confirm' | 'cancel' } | null, draft: string | null) => {
      if (driving.current || latest.current.state.phase !== 'idle') return;
      const messageId = crypto.randomUUID();
      const message: AssistantMessage = {
        id: `pending-${messageId}`,
        message_id: messageId,
        role: 'user',
        turn_id: '',
        content,
        payload: {},
        created_at: null,
      };
      driving.current = true;
      dispatch({ type: 'sendStarted', message, now: Date.now() });
      const input = {
        message_id: messageId,
        content,
        current_page_id: latest.current.pageId || null,
        ...(decision ? { confirmation_decision: decision } : {}),
      };
      void drive(messageId, (onEvent, signal) => api.sendMessage(projectId, input, onEvent, signal), false, draft);
    },
    [api, projectId, drive],
  );

  const send = useCallback((content: string) => submit(content, null, content), [submit]);

  const decide = useCallback(
    (confirmationId: string, decision: 'confirm' | 'cancel', label: string) =>
      submit(label, { confirmation_id: confirmationId, decision }, null),
    [submit],
  );

  const activeMessageId = useCallback(async (): Promise<string | null> => {
    const live = latest.current.state.live;
    if (live?.messageId) return live.messageId;
    const history = await api.getHistory(projectId);
    return history.operations.findLast((o) => o.status === 'active')?.message_id ?? null;
  }, [api, projectId]);

  const stop = useCallback(async () => {
    const wasPhase = latest.current.state.phase;
    if (wasPhase !== 'running') return;
    dispatch({ type: 'stopping' });
    try {
      const messageId = await activeMessageId();
      if (messageId) await api.stop(projectId, messageId);
    } catch {
      dispatch({ type: 'stopFailed', error: { message: TEXTS.stopFailed } });
    }
  }, [api, projectId, activeMessageId]);

  /** The project is busy with a turn this panel did not start: stop it and reload. */
  const stopBusy = useCallback(async () => {
    try {
      const messageId = await activeMessageId();
      if (messageId) await api.stop(projectId, messageId);
      dispatch({ type: 'error', error: null });
      reload();
    } catch {
      dispatch({ type: 'error', error: { message: TEXTS.stopFailed } });
    }
  }, [api, projectId, activeMessageId, reload]);

  const reset = useCallback(async () => {
    if (latest.current.state.phase !== 'idle') return;
    try {
      await api.reset(projectId);
      dispatch({ type: 'loaded', history: await api.getHistory(projectId) });
    } catch {
      dispatch({ type: 'error', error: { message: TEXTS.resetFailed } });
    }
  }, [api, projectId]);

  const undo = useCallback(
    async (turnId: string) => {
      if (latest.current.state.phase !== 'idle') return;
      dispatch({ type: 'undoing', turnId });
      const receipt = receiptOfTurn(turnId);
      try {
        const result: AssistantUndoResult = await api.undoTurn(turnId);
        refresh(receipt, result.outcomes.map((o) => o.page_id));
        dispatch({ type: 'error', error: null });
      } catch (error) {
        const unavailable = error instanceof ApiError && (error.status === 404 || error.status === 405);
        dispatch({ type: 'error', error: { message: unavailable ? TEXTS.undoUnavailable : errorMessage(error) } });
      }
      try {
        dispatch({ type: 'synced', history: await api.getHistory(projectId) });
      } catch {
        dispatch({ type: 'undoing', turnId: null });
      }
    },
    [api, projectId, receiptOfTurn, refresh],
  );

  const dismissError = useCallback(() => dispatch({ type: 'error', error: null }), []);

  const messages = useMemo(() => buildMessages(state), [state]);

  return { state, messages, send, decide, stop, stopBusy, reset, undo, reload, dismissError };
}

/** Everything the transcript shows: stored messages, the one being sent, and the live turn, with decisions applied. */
function buildMessages(state: State): AssistantMessage[] {
  const replace = state.live?.replaceTurnId;
  const stored = (state.history?.messages ?? []).filter((m) => !(replace && m.turn_id === replace && m.role !== 'user'));
  const all = [...stored, ...(state.optimistic ? [state.optimistic] : []), ...(state.live?.items ?? [])];
  return all.map((message) => {
    const id = message.payload.confirmation_id;
    const resolution = message.role === 'confirmation' && id ? state.resolutions[id] : undefined;
    return resolution ? { ...message, payload: { ...message.payload, ...resolution } } : message;
  });
}

function invalidateTakeoff(
  queryClient: QueryClient,
  projectId: string,
  receipt: Pick<ReceiptSummary, 'pages' | 'scale_pages'> | null,
  extraPages: string[],
) {
  const pages = new Set([...(receipt?.pages ?? []), ...extraPages]);
  for (const page of pages) void queryClient.invalidateQueries({ queryKey: queryKeys.takeoff(page) });
  void queryClient.invalidateQueries({ queryKey: queryKeys.quantities(projectId) });
  void queryClient.invalidateQueries({ queryKey: queryKeys.conditions(projectId) });
  if (receipt && receipt.scale_pages.length > 0) {
    for (const page of receipt.scale_pages) void queryClient.invalidateQueries({ queryKey: queryKeys.page(page) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.pages(projectId) });
  }
}
