import type { ApiClient, TakeoffScope, UploadProgress } from './client';
import { createHttpAssistant } from './assistantHttp';
import { createHttpCopiloto } from './copilotoHttp';
import { createHttpProjectCopiloto } from './copilotoProyectoHttp';
import { createHttpCubicacion } from './cubicacionHttp';
import { createHttpEstudio } from './estudioHttp';
import { createHttpPropuesta } from './propuestaHttp';
import { createHttpSupuestos } from './supuestos';
import { createHttpExpediente } from './expedienteHttp';
import { activeOrgId, ORG_HEADER } from './activeOrg';
import { emitAuthProblem } from './authEvents';
import { ApiError, isApiErrorBody, networkError } from './errors';
import { createHttpOrg } from './org';
import type { CreateUploadResponse } from './types';

/** Sends the file with progress. Injected so the client can be tested without a network. */
export type PutTransport = (args: {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: Blob;
  onProgress?: (progress: UploadProgress) => void;
  signal?: AbortSignal;
}) => Promise<{ status: number; body: string }>;

export type HttpClientOptions = {
  /** Prefix of the API on the same origin. */
  baseUrl?: string;
  /** Prefix of the CAD service (DWG to PDF) on the same origin. */
  cadBaseUrl?: string;
  fetchFn?: typeof fetch;
  putTransport?: PutTransport;
  /** The active company, sent as `x-gw-org` (spec 014). Defaults to the one chosen in the app (`activeOrg.ts`). */
  orgId?: () => string | null;
};

/**
 * Wraps the common `fetch` of every client: it adds the active company and announces the access problems that the
 * Shell handles once (`authEvents.ts`). The response goes back untouched, so each client still turns it into its error.
 */
export function withTenancy(fetchFn: typeof fetch, orgId: () => string | null): typeof fetch {
  return async (input, init) => {
    const org = orgId();
    const next = org ? { ...init, headers: withHeader(init?.headers, ORG_HEADER, org) } : init;
    const response = await fetchFn(input, next);
    if (response.status === 401) emitAuthProblem('unauthenticated');
    else if (response.status === 403) {
      const code = await response
        .clone()
        .json()
        .then((body: unknown) => (isApiErrorBody(body) ? body.code : null))
        .catch(() => null);
      if (code === 'not_a_member') emitAuthProblem('not_a_member');
    }
    return response;
  };
}

/** Same kind of headers back (a plain object stays a plain object), with one more. */
function withHeader(headers: HeadersInit | undefined, name: string, value: string): HeadersInit {
  if (headers instanceof Headers) {
    const copy = new Headers(headers);
    copy.set(name, value);
    return copy;
  }
  if (Array.isArray(headers)) return [...headers.filter(([key]) => key.toLowerCase() !== name), [name, value]];
  return { ...headers, [name]: value };
}

/** `fetch` has no upload progress, so the file goes through XMLHttpRequest. */
export const xhrPutTransport: PutTransport = ({ url, method, headers, body, onProgress, signal }) =>
  new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.({ loaded: event.loaded, total: event.total });
    };
    xhr.onload = () => resolve({ status: xhr.status, body: xhr.responseText });
    xhr.onerror = () => reject(networkError());
    xhr.onabort = () => reject(new DOMException('Upload aborted', 'AbortError'));
    if (signal) {
      if (signal.aborted) {
        reject(new DOMException('Upload aborted', 'AbortError'));
        return;
      }
      signal.addEventListener('abort', () => xhr.abort(), { once: true });
    }
    xhr.send(body);
  });

export function toApiError(status: number, text: string): ApiError {
  let parsed: unknown;
  try {
    parsed = text ? JSON.parse(text) : undefined;
  } catch {
    parsed = undefined;
  }
  if (isApiErrorBody(parsed)) return new ApiError(status, parsed.code, parsed.message, parsed.details ?? {});
  return new ApiError(status, status === 404 ? 'not_found' : 'http_error', `HTTP ${status}`);
}

export function createHttpClient(options: HttpClientOptions = {}): ApiClient {
  const baseUrl = (options.baseUrl ?? '/api').replace(/\/$/, '');
  const fetchFn = withTenancy(options.fetchFn ?? ((input, init) => fetch(input, init)), options.orgId ?? activeOrgId);
  const putTransport = options.putTransport ?? xhrPutTransport;
  const cadBaseUrl = (options.cadBaseUrl ?? '/cad').replace(/\/$/, '');

  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    let response: Response;
    try {
      response = await fetchFn(`${baseUrl}${path}`, {
        method,
        headers: body === undefined ? { Accept: 'application/json' } : { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (cause) {
      throw networkError(cause);
    }
    const text = await response.text();
    if (!response.ok) throw toApiError(response.status, text);
    return (text ? JSON.parse(text) : undefined) as T;
  }

  const id = encodeURIComponent;
  /** The scope of a takeoff route goes in the query, never in the body (contract 03 §2). */
  const scoped = (path: string, scope?: TakeoffScope) =>
    scope ? `${path}?cubicacion_revision_id=${id(scope.cubicacionRevisionId)}` : path;

  /** `upload_url` is absolute in the cloud and relative to the origin locally. */
  function resolveUploadUrl(target: CreateUploadResponse): string {
    return target.upload_url;
  }

  /** A relative URL is the backend itself, which needs the company; a signed Cloud Storage URL must stay as signed. */
  function uploadHeaders(target: CreateUploadResponse): Record<string, string> {
    const org = (options.orgId ?? activeOrgId)();
    return org && target.upload_url.startsWith('/') ? { ...target.headers, [ORG_HEADER]: org } : target.headers;
  }

  return {
    listProjects: () => request('GET', '/projects'),
    createProject: (name) => request('POST', '/projects', { name }),
    deleteProject: (projectId) => request('DELETE', `/projects/${id(projectId)}`),
    getProject: (projectId) => request('GET', `/projects/${id(projectId)}`),

    createUpload: (projectId, req) => request('POST', `/projects/${id(projectId)}/uploads`, req),
    async putFile(target, file, onProgress, signal) {
      const result = await putTransport({
        url: resolveUploadUrl(target),
        method: target.method,
        headers: uploadHeaders(target),
        body: file,
        onProgress,
        signal,
      });
      if (result.status < 200 || result.status >= 300) throw toApiError(result.status, result.body);
    },
    async convertDwg(file, signal) {
      const failure = (status: number) => new ApiError(status, 'dwg_conversion_failed', 'DWG conversion failed');
      let response: Response;
      try {
        response = await fetchFn(`${cadBaseUrl}/dwg-to-pdf`, {
          method: 'POST',
          // Header values are Latin-1 only: the service decodes the name.
          headers: { 'Content-Type': 'application/octet-stream', 'x-file-name': encodeURIComponent(file.name) },
          body: file,
          signal,
        });
      } catch (cause) {
        if (cause instanceof DOMException && cause.name === 'AbortError') throw cause;
        throw failure(0);
      }
      if (!response.ok) throw failure(response.status);
      const pdf = await response.blob();
      if (pdf.size === 0) throw failure(response.status);
      return pdf;
    },
    completeUpload: (sourceFileId) => request('POST', `/uploads/${id(sourceFileId)}/complete`),
    getUpload: (sourceFileId) => request('GET', `/uploads/${id(sourceFileId)}`),

    listPages: (projectId) => request('GET', `/projects/${id(projectId)}/pages`),
    getPage: (pageId) => request('GET', `/pages/${id(pageId)}`),
    renamePage: (pageId, name) => request('PATCH', `/pages/${id(pageId)}`, { name }),
    pageImageUrl: (page) => page.image_url,

    setPageScale: (pageId, req) => request('PUT', `/pages/${id(pageId)}/scale`, req),
    clearPageScale: (pageId) => request('DELETE', `/pages/${id(pageId)}/scale`),

    listConditions: (projectId, scope) => request('GET', scoped(`/projects/${id(projectId)}/conditions`, scope)),
    createCondition: (projectId, input, scope) => request('POST', scoped(`/projects/${id(projectId)}/conditions`, scope), input),
    updateCondition: (conditionId, patch, scope) => request('PATCH', scoped(`/conditions/${id(conditionId)}`, scope), patch),
    deleteCondition: (conditionId, scope) => request('DELETE', scoped(`/conditions/${id(conditionId)}`, scope)),

    getTakeoff: (pageId, scope) => request('GET', scoped(`/pages/${id(pageId)}/takeoff`, scope)),
    shapesBatch: (pageId, req, scope) => request('POST', scoped(`/pages/${id(pageId)}/shapes:batch`, scope), req),

    listQuantities: (projectId) => request('GET', `/projects/${id(projectId)}/quantities`),
    exportCsvUrl: (projectId) => `${baseUrl}/projects/${id(projectId)}/export.csv`,
    exportXlsxUrl: (projectId) => `${baseUrl}/projects/${id(projectId)}/export.xlsx`,
    exportPdfUrl: (pageId) => `${baseUrl}/pages/${id(pageId)}/export.pdf`,

    assistant: createHttpAssistant({ baseUrl, fetchFn }),
    cubicacion: createHttpCubicacion({ baseUrl, fetchFn }),
    copiloto: createHttpCopiloto({ baseUrl, fetchFn }),
    copilotoProyecto: createHttpProjectCopiloto({ baseUrl, fetchFn }),
    expediente: createHttpExpediente({ baseUrl, fetchFn }),
    estudio: createHttpEstudio({ baseUrl, fetchFn }),
    propuesta: createHttpPropuesta({ baseUrl, fetchFn }),
    supuestos: createHttpSupuestos({ baseUrl, fetchFn }),
    org: createHttpOrg({ baseUrl, fetchFn }),
  };
}
