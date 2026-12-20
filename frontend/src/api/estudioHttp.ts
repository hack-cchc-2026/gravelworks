import { ApiError, networkError } from './errors';
import { asDecimal, type EstudioApi, type ItemOut, type RevisionOut } from './estudio';
import { toApiError } from './http';

export type HttpEstudioOptions = {
  /** Prefix of the API on the same origin. */
  baseUrl?: string;
  fetchFn?: typeof fetch;
};

/** Keeps every decimal a string, whatever the server serialized (pydantic sends strings; a number is tolerated). */
function revision(raw: RevisionOut): RevisionOut {
  return { ...raw, quantity: asDecimal(raw.quantity) };
}

const item = (raw: ItemOut): ItemOut => ({ ...raw, review: revision(raw.review) });

/** The publication routes (G06) do not exist yet: this is what the HTTP client answers until they do. */
const publicationMissing = () => Promise.reject(new ApiError(501, 'publication_unavailable', 'publication routes not available', {}));

/**
 * Contract 04 routes, prefix `/api/projects/{project_id}/study`:
 * - `GET  /items` → `ItemOut[]`
 * - `GET  /items/{item_id}/revisions` → `RevisionOut[]`
 * - `POST /items/{item_id}/decisions` body `ItemDecision` → `ItemOut` (409 `study_revision_changed`)
 * - `PUT  /items/{item_id}/quantity` body `QuantityReview` → `ItemOut`
 */
export function createHttpEstudio(options: HttpEstudioOptions = {}): EstudioApi {
  const baseUrl = (options.baseUrl ?? '/api').replace(/\/$/, '');
  const fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));
  const study = (projectId: string) => `${baseUrl}/projects/${encodeURIComponent(projectId)}/study`;
  const itemUrl = (projectId: string, itemId: string) => `${study(projectId)}/items/${encodeURIComponent(itemId)}`;

  async function request<T>(url: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (init.body !== undefined) headers['Content-Type'] = 'application/json';
    let response: Response;
    try {
      response = await fetchFn(url, {
        method: init.method ?? 'GET',
        headers,
        ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      });
    } catch (cause) {
      throw networkError(cause);
    }
    const text = await response.text();
    if (!response.ok) throw toApiError(response.status, text);
    return (text ? JSON.parse(text) : undefined) as T;
  }

  return {
    listItems: async (projectId) => (await request<ItemOut[]>(`${study(projectId)}/items`)).map(item),
    listItemRevisions: async (projectId, itemId) => (await request<RevisionOut[]>(`${itemUrl(projectId, itemId)}/revisions`)).map(revision),
    decide: async (projectId, itemId, decision) => item(await request<ItemOut>(`${itemUrl(projectId, itemId)}/decisions`, { method: 'POST', body: decision })),
    reviewQuantity: async (projectId, itemId, review) => item(await request<ItemOut>(`${itemUrl(projectId, itemId)}/quantity`, { method: 'PUT', body: review })),
    // TODO(CUB-02, G06): wire `POST /cubicaciones/{rev}/publish`, `GET /cubicaciones/{rev}/publication` and
    // `POST /study/items/{id}/proposals/{pub}:adopt` when the backend publishes them, and flip this flag.
    publicationAvailable: false,
    publishRevision: publicationMissing,
    getPublication: publicationMissing,
    adoptProposal: publicationMissing,
  };
}
