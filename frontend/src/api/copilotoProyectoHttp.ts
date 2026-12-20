import type { ProjectCopilotoApi } from './copilotoProyecto';
import { networkError } from './errors';
import { toApiError } from './http';

export type HttpProjectCopilotoOptions = {
  /** Prefix of the API on the same origin. */
  baseUrl?: string;
  fetchFn?: typeof fetch;
};

/** The routes of reference spec 013, under `/projects/{id}/copiloto`. */
export function createHttpProjectCopiloto(options: HttpProjectCopilotoOptions = {}): ProjectCopilotoApi {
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

  const base = (projectId: string) => `/projects/${id(projectId)}/copiloto`;

  return {
    history: (projectId) => request('GET', `${base(projectId)}/messages`),
    send: (projectId, input) =>
      request('POST', `${base(projectId)}/messages`, {
        message_id: input.message_id,
        content: input.content,
        via: input.via,
        context: input.context.revision_id ? { view: input.context.view, revision_id: input.context.revision_id } : { view: input.context.view },
      }),
    dismiss: (projectId, proposalId) => request('POST', `${base(projectId)}/proposals/${id(proposalId)}/dismiss`),
    confirm: (projectId, proposalId, input) => request('POST', `${base(projectId)}/proposals/${id(proposalId)}/confirm`, { reviewer: input.reviewer }),
    reset: (projectId) => request('POST', `${base(projectId)}/reset`),
  };
}
