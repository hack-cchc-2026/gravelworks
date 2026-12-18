import {
  isKnownEventType,
  type AssistantApi,
  type AssistantEvent,
  type AssistantHistory,
  type AssistantMessageInput,
  type AssistantUndoResult,
  type EventHandler,
} from './assistant';
import { networkError } from './errors';
import { toApiError } from './http';
import { createSseParser, type SseMessage } from './sse';

export type HttpAssistantOptions = {
  /** Prefix of the API on the same origin. */
  baseUrl?: string;
  fetchFn?: typeof fetch;
};

/** Turns one SSE block into a typed event. Unknown event names and bad JSON are skipped. */
function toEvent(message: SseMessage): AssistantEvent | null {
  if (!isKnownEventType(message.event)) return null;
  let data: unknown;
  try {
    data = JSON.parse(message.data);
  } catch {
    return null;
  }
  const sequence = message.id === null ? Number.NaN : Number(message.id);
  if (!Number.isFinite(sequence)) return null;
  return { type: message.event, sequence, data } as AssistantEvent;
}

export function createHttpAssistant(options: HttpAssistantOptions = {}): AssistantApi {
  const baseUrl = (options.baseUrl ?? '/api').replace(/\/$/, '');
  const fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));
  const id = encodeURIComponent;

  async function call(method: string, path: string, init: { body?: unknown; headers?: Record<string, string>; signal?: AbortSignal } = {}) {
    try {
      return await fetchFn(`${baseUrl}${path}`, {
        method,
        headers: {
          Accept: 'application/json',
          ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...init.headers,
        },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal: init.signal,
      });
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError') throw cause;
      throw networkError(cause);
    }
  }

  async function json<T>(response: Response): Promise<T> {
    const text = await response.text();
    if (!response.ok) throw toApiError(response.status, text);
    return (text ? JSON.parse(text) : undefined) as T;
  }

  /** Reads the body of a stream response and calls `onEvent` for each event, until the stream closes. */
  async function readStream(response: Response, onEvent: EventHandler, signal?: AbortSignal): Promise<void> {
    if (!response.ok) throw toApiError(response.status, await response.text());
    if (!response.body) return;
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const parser = createSseParser();
    const deliver = (text: string) => {
      for (const message of parser.push(text)) {
        const event = toEvent(message);
        if (event) onEvent(event);
      }
    };
    try {
      for (;;) {
        if (signal?.aborted) return;
        let chunk: ReadableStreamReadResult<Uint8Array>;
        try {
          chunk = await reader.read();
        } catch (cause) {
          if (signal?.aborted) return;
          throw networkError(cause);
        }
        if (chunk.done) break;
        deliver(decoder.decode(chunk.value, { stream: true }));
      }
      deliver(decoder.decode());
    } finally {
      reader.releaseLock();
    }
  }

  return {
    async getHistory(projectId) {
      return json<AssistantHistory>(await call('GET', `/projects/${id(projectId)}/assistant/messages`));
    },

    async sendMessage(projectId, input: AssistantMessageInput, onEvent, signal) {
      const response = await call('POST', `/projects/${id(projectId)}/assistant/messages`, {
        body: input,
        headers: { Accept: 'text/event-stream' },
        signal,
      });
      await readStream(response, onEvent, signal);
    },

    async resumeStream(projectId, messageId, afterSequence, onEvent, signal) {
      const response = await call(
        'GET',
        `/projects/${id(projectId)}/assistant/messages?stream=true&message_id=${id(messageId)}`,
        { headers: { Accept: 'text/event-stream', 'Last-Event-ID': String(afterSequence) }, signal },
      );
      await readStream(response, onEvent, signal);
    },

    async stop(projectId, messageId) {
      return json<{ status: string }>(await call('POST', `/projects/${id(projectId)}/assistant/messages/${id(messageId)}/stop`));
    },

    async reset(projectId) {
      await json<void>(await call('POST', `/projects/${id(projectId)}/assistant/reset`));
    },

    async undoTurn(turnId) {
      return json<AssistantUndoResult>(await call('POST', `/assistant/turns/${id(turnId)}:undo`));
    },
  };
}
