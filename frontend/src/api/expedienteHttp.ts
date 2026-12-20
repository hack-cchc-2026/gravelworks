import { networkError } from './errors';
import { type ExpedienteApi, type PackageArchive, type PreparedArchive, toUnavailable } from './expediente';
import { toApiError } from './http';

export type HttpExpedienteOptions = {
  /** Prefix of the API on the same origin. */
  baseUrl?: string;
  fetchFn?: typeof fetch;
};

/** Raw body of `POST …/study/archives:prepare`: `unavailable[].code` is stable, `reason` is free text for the console. */
type RawPrepared = Omit<PreparedArchive, 'unavailable'> & { unavailable?: { path: string; code?: unknown; reason?: unknown }[] };

/**
 * The study routes of the Takeoff prototype, through the same-origin gateway (which forwards all of `/api`):
 * - `POST /api/projects/{id}/study/archives:prepare` (multipart, field `file`) → `PreparedArchive`
 * - `GET  /api/projects/{id}/study/archives` → `PackageArchive[]`
 * - `GET  /api/projects/{id}/study/items` → partidas (only counted here)
 */
export function createHttpExpediente(options: HttpExpedienteOptions = {}): ExpedienteApi {
  const baseUrl = (options.baseUrl ?? '/api').replace(/\/$/, '');
  const fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));
  const study = (projectId: string) => `${baseUrl}/projects/${encodeURIComponent(projectId)}/study`;

  async function request<T>(url: string, init: RequestInit = {}): Promise<T> {
    let response: Response;
    try {
      response = await fetchFn(url, { ...init, headers: { Accept: 'application/json' } });
    } catch (cause) {
      throw networkError(cause);
    }
    const text = await response.text();
    if (!response.ok) throw toApiError(response.status, text);
    return (text ? JSON.parse(text) : undefined) as T;
  }

  return {
    async prepareArchive(projectId, file) {
      const form = new FormData();
      form.append('file', file, file.name);
      const raw = await request<RawPrepared>(`${study(projectId)}/archives:prepare`, { method: 'POST', body: form });
      return { ...raw, unavailable: (raw.unavailable ?? []).map(toUnavailable) };
    },
    listArchives: (projectId) => request<PackageArchive[]>(`${study(projectId)}/archives`),
    countItems: async (projectId) => (await request<unknown[]>(`${study(projectId)}/items`)).length,
  };
}
