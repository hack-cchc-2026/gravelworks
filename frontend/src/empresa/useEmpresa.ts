import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useActiveOrgId } from '../api/activeOrg';
import { useApi } from '../api/context';
import { atLeast, type OrgRole, type OrgSummary } from '../api/org';

export const empresaKeys = {
  me: ['me'] as const,
  members: (orgId: string | null) => ['org', orgId, 'members'] as const,
  audit: (orgId: string | null) => ['org', orgId, 'audit'] as const,
  aiCosts: (orgId: string | null) => ['org', orgId, 'ai-costs'] as const,
};

export const ROLE_LABEL: Record<OrgRole, string> = {
  owner: 'Dueño',
  admin: 'Administrador',
  editor: 'Editor',
  viewer: 'Solo lectura',
};

/** The person and their companies. Every screen shares this one query. */
export function useMe() {
  const api = useApi();
  return useQuery({
    queryKey: empresaKeys.me,
    queryFn: () => api.org.getMe(),
    // A client of a test may come without the company routes: then there is nothing to ask.
    enabled: Boolean(api.org),
    staleTime: 5 * 60_000,
  });
}

export type Empresa = {
  email: string | null;
  orgs: OrgSummary[];
  /** The company of the requests: the chosen one, or the oldest (what the backend picks without `x-gw-org`). */
  active: OrgSummary | null;
  /** `null` while `/api/me` has not answered: the screens do not hide anything until they know. */
  role: OrgRole | null;
  canEdit: boolean;
  canAdmin: boolean;
  isOwner: boolean;
  /** Changes company: the data of the previous one leaves the cache. */
  select: (orgId: string) => void;
};

export function useEmpresa(): Empresa {
  const me = useMe();
  const queryClient = useQueryClient();
  const orgId = useActiveOrgId((state) => state.orgId);
  const setOrgId = useActiveOrgId((state) => state.setOrgId);
  const orgs = me.data?.organizations ?? [];
  const active = orgs.find((org) => org.id === orgId) ?? orgs[0] ?? null;
  const role = active?.role ?? null;
  const select = useCallback(
    (next: string) => {
      setOrgId(next);
      // Every key (['projects'], ['unit-prices'], …) is of the previous company: start over, refetching what is on
      // screen. `/api/me` is the same in every company, so the bar keeps the selector and the role while it reloads.
      void queryClient.resetQueries({ predicate: (query) => query.queryKey[0] !== empresaKeys.me[0] });
    },
    [queryClient, setOrgId],
  );
  return {
    email: me.data?.email ?? null,
    orgs,
    active,
    role,
    canEdit: role === null || atLeast(role, 'editor'),
    canAdmin: role === null || atLeast(role, 'admin'),
    isOwner: role === 'owner',
    select,
  };
}
