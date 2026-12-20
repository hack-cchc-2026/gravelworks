import { networkError } from './errors';
import { toApiError } from './http';

/**
 * The person, their companies and the members of the active one (reference spec 014, `tenancy/router.py`):
 * - `GET /api/me` → `Me`: only asks to be signed in, so it also answers someone with no company.
 * - `GET /api/org/members` → `Member[]` (any member).
 * - `POST /api/org/members` `{email, role}` → `Member` (admin; 409 `member_exists`).
 * - `PATCH /api/org/members/{id}` `{role}` → `Member` (admin; 409 `last_owner`).
 * - `DELETE /api/org/members/{id}` → 204 (admin; 409 `last_owner`).
 * - `GET /api/org/audit?limit=` → `AuditEvent[]` (admin).
 * - `GET /api/org/ai-costs?months=` → `AiCostMonth[]` (admin).
 * Only an owner gives or takes the roles admin and owner (403 `role_required`).
 */

export type OrgRole = 'viewer' | 'editor' | 'admin' | 'owner';

export const ORG_ROLES: readonly OrgRole[] = ['viewer', 'editor', 'admin', 'owner'];

const RANK: Record<OrgRole, number> = { viewer: 0, editor: 1, admin: 2, owner: 3 };

/** True when `role` is `wanted` or above it. */
export const atLeast = (role: OrgRole, wanted: OrgRole) => RANK[role] >= RANK[wanted];

export type OrgSummary = { id: string; name: string; role: OrgRole };

export type Me = { email: string; organizations: OrgSummary[] };

export type Member = { id: string; email: string; role: OrgRole; created_by: string | null; created_at: string };

export type AuditEvent = {
  id: string;
  actor: string;
  action: string;
  target_type: string;
  target_id: string;
  detail: Record<string, unknown>;
  created_at: string;
};

export type AiCostMonth = {
  /** AAAA-MM (UTC). */
  mes: string;
  total_usd: number;
  /** asistente | copiloto | cubicacion */
  por_fuente: Record<string, number>;
  /** Attempts without a price; they do not add up. */
  sin_precio: number;
};

export interface OrgApi {
  getMe(): Promise<Me>;
  listMembers(): Promise<Member[]>;
  addMember(email: string, role: OrgRole): Promise<Member>;
  changeRole(memberId: string, role: OrgRole): Promise<Member>;
  removeMember(memberId: string): Promise<void>;
  listAudit(limit?: number): Promise<AuditEvent[]>;
  aiCosts(months?: number): Promise<AiCostMonth[]>;
}

export function createHttpOrg(options: { baseUrl?: string; fetchFn?: typeof fetch } = {}): OrgApi {
  const baseUrl = (options.baseUrl ?? '/api').replace(/\/$/, '');
  const fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));

  async function json<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
    let response: Response;
    try {
      response = await fetchFn(`${baseUrl}${path}`, {
        method,
        headers: { Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    } catch (cause) {
      throw networkError(cause);
    }
    const text = await response.text();
    if (!response.ok) throw toApiError(response.status, text);
    return (text ? JSON.parse(text) : undefined) as T;
  }

  const id = encodeURIComponent;
  return {
    getMe: () => json('/me'),
    listMembers: () => json('/org/members'),
    addMember: (email, role) => json('/org/members', 'POST', { email, role }),
    changeRole: (memberId, role) => json(`/org/members/${id(memberId)}`, 'PATCH', { role }),
    removeMember: (memberId) => json(`/org/members/${id(memberId)}`, 'DELETE'),
    listAudit: (limit = 200) => json(`/org/audit?limit=${limit}`),
    aiCosts: (months = 12) => json(`/org/ai-costs?months=${months}`),
  };
}
