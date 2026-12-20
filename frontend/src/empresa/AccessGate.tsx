import { useQueryClient } from '@tanstack/react-query';
import { LogIn, ShieldAlert } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { useActiveOrgId } from '../api/activeOrg';
import { onAuthProblem, reloadPage } from '../api/authEvents';
import { ApiError } from '../api/errors';
import { EmptyState } from '../ui/EmptyState';
import { empresaKeys, useMe } from './useEmpresa';

/**
 * Stops the screens when the API says the person cannot be here:
 * - 401: the session expired. One button reloads the page and IAP signs the person in again.
 * - 403 `not_a_member`: `/api/me` is asked again. With no company left, the person is asked to request access; if
 *   the chosen company is gone (they were removed), the app falls back to the oldest one they still belong to.
 * The screens render before `/api/me` answers: without `x-gw-org` the backend uses that same oldest company.
 */
export function AccessGate({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const me = useMe();
  const [expired, setExpired] = useState(false);
  const orgId = useActiveOrgId((state) => state.orgId);
  const setOrgId = useActiveOrgId((state) => state.setOrgId);

  useEffect(
    () =>
      onAuthProblem((problem) => {
        if (problem === 'unauthenticated') setExpired(true);
        else void queryClient.invalidateQueries({ queryKey: empresaKeys.me });
      }),
    [queryClient],
  );

  // A chosen company the person no longer belongs to: back to their oldest one, without its data in the cache.
  const orgs = me.data?.organizations;
  useEffect(() => {
    if (!orgs || orgId === null || orgs.some((org) => org.id === orgId)) return;
    setOrgId(orgs[0]?.id ?? null);
    void queryClient.resetQueries({ predicate: (query) => query.queryKey[0] !== empresaKeys.me[0] });
  }, [orgs, orgId, setOrgId, queryClient]);

  if (expired || (me.error instanceof ApiError && me.error.status === 401)) {
    return (
      <EmptyState
        role="status"
        icon={<LogIn aria-hidden="true" />}
        action={
          <button type="button" className="gw-btn gw-btn--primary" onClick={() => reloadPage.run()}>
            Volver a entrar
          </button>
        }
      >
        Tu sesión venció. Vuelve a entrar con tu cuenta de Google para seguir; lo que ya guardaste no se pierde.
      </EmptyState>
    );
  }
  if (orgs && orgs.length === 0) {
    return (
      <EmptyState role="status" icon={<ShieldAlert aria-hidden="true" />}>
        Tu cuenta{me.data?.email ? ` (${me.data.email})` : ''} no pertenece a ninguna empresa en GravelWorks. Pide acceso a un
        administrador de tu empresa: te agrega con este correo y vuelves a cargar la página.
      </EmptyState>
    );
  }
  return children;
}
