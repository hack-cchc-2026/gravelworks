import type { CopilotoApi } from './copiloto';
import { networkError } from './errors';
import { toApiError } from './http';

export type HttpCopilotoOptions = {
  /** Prefix of the API on the same origin. */
  baseUrl?: string;
  fetchFn?: typeof fetch;
};

/** The routes of reference spec 012 §4, under `/projects/{id}/cubicaciones/{rev}/copiloto`. */
export function createHttpCopiloto(options: HttpCopilotoOptions = {}): CopilotoApi {
  const baseUrl = (options.baseUrl ?? '/api').replace(/\/$/, '');
  const fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));
  const id = encodeURIComponent;

  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    let response: Response;
    try {
      response = await fetchFn(`${baseUrl}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    } catch (cause) {
      throw networkError(cause);
    }
    const text = await response.text();
    if (!response.ok) throw toApiError(response.status, text);
    return (text ? JSON.parse(text) : undefined) as T;
  }

  const base = (projectId: string, revisionId: string) => `/projects/${id(projectId)}/cubicaciones/${id(revisionId)}/copiloto`;

  return {
    history: (projectId, revisionId) => request('GET', `${base(projectId, revisionId)}/messages`),
    send: (projectId, revisionId, input) => request('POST', `${base(projectId, revisionId)}/messages`, { message_id: input.message_id, content: input.content, ...(input.via ? { via: input.via } : {}) }),
    dismiss: (projectId, revisionId, proposalId) => request('POST', `${base(projectId, revisionId)}/proposals/${id(proposalId)}/dismiss`),
    reset: (projectId, revisionId) => request('POST', `${base(projectId, revisionId)}/reset`),
  };
}
