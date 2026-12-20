// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { AssistantEvent } from './assistant';
import { createHttpAssistant } from './assistantHttp';
import { ApiError } from './errors';

const encoder = new TextEncoder();

/** A response whose body arrives in the given byte chunks. */
function streamResponse(chunks: Uint8Array[], status = 200): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
  return new Response(body, { status, headers: { 'Content-Type': 'text/event-stream' } });
}

const sse = (sequence: number, type: string, data: unknown) => `id: ${sequence}\nevent: ${type}\ndata: ${JSON.stringify(data)}\n\n`;

describe('http assistant', () => {
  it('turns the stream into typed events, whatever the chunk boundaries', async () => {
    const text =
      sse(1, 'run.started', { message_id: 'm1', conversation_id: 'c1', turn_id: 't1', status: 'active' }) +
      ': heartbeat\n\n' +
      sse(2, 'agent.text.delta', { text: 'Más cañerías' }) +
      sse(3, 'operation.completed', { status: 'completed', stage: 'end', message: 'ok' });
    const bytes = encoder.encode(text);
    // Cut inside the two bytes of the first accented letter, and in a few other places.
    const accent = text.indexOf('ás') + 1;
    const cuts = [7, accent, bytes.length - 20];
    const chunks: Uint8Array[] = [];
    let from = 0;
    for (const cut of [...cuts, bytes.length]) {
      chunks.push(bytes.slice(from, cut));
      from = cut;
    }
    const fetchFn = vi.fn(async () => streamResponse(chunks));
    const api = createHttpAssistant({ fetchFn });
    const events: AssistantEvent[] = [];

    await api.sendMessage('p1', { message_id: 'm1', content: 'hola', current_page_id: null }, (e) => events.push(e));

    expect(events.map((e) => [e.sequence, e.type])).toEqual([
      [1, 'run.started'],
      [2, 'agent.text.delta'],
      [3, 'operation.completed'],
    ]);
    expect(events[1].data).toEqual({ text: 'Más cañerías' });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/projects/p1/assistant/messages');
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ message_id: 'm1', content: 'hola', current_page_id: null }));
  });

  it('turns a 409 into an ApiError with the body of the API', async () => {
    const fetchFn = vi.fn(async () =>
      new Response(JSON.stringify({ code: 'project_busy', message: 'busy', details: { kind: 'message' } }), { status: 409 }),
    );
    const api = createHttpAssistant({ fetchFn });
    const error = await api.sendMessage('p1', { message_id: 'm2', content: 'otro' }, () => {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, code: 'project_busy', details: { kind: 'message' } });
  });

  it('reports a network failure as status 0', async () => {
    const fetchFn = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    const api = createHttpAssistant({ fetchFn });
    await expect(api.getHistory('p1')).rejects.toMatchObject({ status: 0, code: 'network_error' });
  });

  it('resumes with Last-Event-ID and the message id in the query', async () => {
    const fetchFn = vi.fn(async () => streamResponse([encoder.encode(sse(5, 'agent.text.delta', { text: 'x' }))]));
    const api = createHttpAssistant({ fetchFn });
    const events: AssistantEvent[] = [];

    await api.resumeStream('p1', 'm 1', 4, (e) => events.push(e));

    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/projects/p1/assistant/messages?stream=true&message_id=m%201');
    expect(init.method).toBe('GET');
    expect((init.headers as Record<string, string>)['Last-Event-ID']).toBe('4');
    expect(events).toHaveLength(1);
  });

  it('uses the routes of stop, reset and undo', async () => {
    const fetchFn = vi.fn(async (url: string) => {
      if (url.endsWith('/reset')) return new Response(null, { status: 204 });
      if (url.includes(':undo')) return new Response(JSON.stringify({ status: 'completed', result: 'ok', outcomes: [], measurements: [] }));
      return new Response(JSON.stringify({ status: 'cancelled' }));
    });
    const api = createHttpAssistant({ fetchFn: fetchFn as unknown as typeof fetch });

    await expect(api.stop('p1', 'm1')).resolves.toEqual({ status: 'cancelled' });
    await expect(api.reset('p1')).resolves.toBeUndefined();
    await expect(api.undoTurn('t1')).resolves.toMatchObject({ status: 'completed' });
    expect(fetchFn.mock.calls.map((c) => c[0])).toEqual([
      '/api/projects/p1/assistant/messages/m1/stop',
      '/api/projects/p1/assistant/reset',
      '/api/assistant/turns/t1:undo',
    ]);
  });

  it('ignores events it does not know and keeps going', async () => {
    const fetchFn = vi.fn(async () =>
      streamResponse([encoder.encode(sse(1, 'agent.future', { x: 1 }) + sse(2, 'operation.completed', { status: 'completed' }))]),
    );
    const events: AssistantEvent[] = [];
    await createHttpAssistant({ fetchFn }).sendMessage('p1', { message_id: 'm1', content: 'x' }, (e) => events.push(e));
    expect(events.map((e) => e.type)).toEqual(['operation.completed']);
  });
});
