import type { CubicacionApi } from './cubicacion';
import { networkError } from './errors';
import { toApiError } from './http';

export type HttpCubicacionOptions = {
  /** Prefix of the API on the same origin. */
  baseUrl?: string;
  fetchFn?: typeof fetch;
};

/** The routes of reference contract 03 §2 (with the 1.2 manifest). Every POST that creates (revision, feedback, edit) carries an `Idempotency-Key`; close does not. */
export function createHttpCubicacion(options: HttpCubicacionOptions = {}): CubicacionApi {
  const baseUrl = (options.baseUrl ?? '/api').replace(/\/$/, '');
  const fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));
  const id = encodeURIComponent;

  async function request<T>(method: string, path: string, body?: unknown, idempotencyKey?: string): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (idempotencyKey !== undefined) headers['Idempotency-Key'] = idempotencyKey;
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

  const revisions = (projectId: string) => `/projects/${id(projectId)}/cubicaciones`;

  return {
    listSources: (projectId) => request('GET', `/projects/${id(projectId)}/cubicacion-sources`),
    listRevisions: (projectId) => request('GET', revisions(projectId)),
    createRevision: (projectId, input, key) => request('POST', revisions(projectId), input, key),
    getRevision: (projectId, revisionId) => request('GET', `${revisions(projectId)}/${id(revisionId)}`),
    listFeedback: (projectId, revisionId) => request('GET', `${revisions(projectId)}/${id(revisionId)}/feedback`),
    createFeedback: (projectId, revisionId, input, key) => request('POST', `${revisions(projectId)}/${id(revisionId)}/feedback`, input, key),
    editRevision: (projectId, revisionId, key) => request('POST', `${revisions(projectId)}/${id(revisionId)}/edit`, undefined, key),
    closeRevision: (projectId, revisionId) => request('POST', `${revisions(projectId)}/${id(revisionId)}/close`),
    getManifest: (projectId) => request('GET', `/projects/${id(projectId)}/cubicacion-manifest`),
    retryDocument: (projectId, documentId) => request('POST', `/projects/${id(projectId)}/study/documents/${id(documentId)}:retry`),
  };
}
