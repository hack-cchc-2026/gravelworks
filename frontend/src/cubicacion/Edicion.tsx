import { QueryClient, QueryClientProvider, useIsMutating, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, PencilLine } from 'lucide-react';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { errorMessage } from '../api';
import { ApiProvider } from '../api/ApiProvider';
import { useApi } from '../api/context';
import { queryKeys, usePages } from '../api/queries';
import { scopedClient } from '../api/scope';
import { paths } from '../app/paths';
import { useConditionsStore } from '../conditions/store';
import { resetScaleStore } from '../editor/scale/store';
import { useTakeoffStore, isDrawing } from '../editor/tools/takeoffStore';
import { useCloseCubicacion } from './queries';
import './cubicacion.css';

/** The query client of the app, outside the scope: what closing the revision must refresh. */
const AppQueryClient = createContext<QueryClient | null>(null);

/**
 * Mounts the editor of planos on the partidas of one draft revision (contract 03 §2, D8), without copying it: every
 * condition and shape route goes with `cubicacion_revision_id`, and the cache is its own, so the manual takeoff in
 * the cache of the app is never mixed with the revision's (and the other way around).
 */
export function RevisionScope({ revisionId, children }: { revisionId: string; children: ReactNode }) {
  const api = useApi();
  const app = useQueryClient();
  const client = useMemo(() => scopedClient(api, { cubicacionRevisionId: revisionId }), [api, revisionId]);
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: app.getDefaultOptions() }));

  // The partida armed for measuring belongs to one takeoff: none is armed on entering or leaving the edition.
  useEffect(() => {
    useConditionsStore.getState().setActiveCondition(null);
    resetScaleStore();
    return () => useConditionsStore.getState().setActiveCondition(null);
  }, [revisionId]);
  useEffect(() => () => queryClient.clear(), [queryClient]);

  return (
    <AppQueryClient.Provider value={app}>
      <ApiProvider client={client}>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </ApiProvider>
    </AppQueryClient.Provider>
  );
}

/**
 * The strip of the editor while it edits a revision: which one, that it is a draft, «Cerrar revisión» (back to the
 * table, with the comparison) and the way back without closing. `readOnly` (the revision is not a draft, or its
 * status is still loading): which revision is being looked at, the sheets and the way back, nothing to close.
 */
export function EdicionBar({ projectId, revisionId, pageId, readOnly = false }: { projectId: string; revisionId: string; pageId: string; readOnly?: boolean }) {
  const api = useApi();
  const app = useContext(AppQueryClient) ?? undefined;
  const navigate = useNavigate();
  const revision = useQuery({ queryKey: queryKeys.cubicacion(projectId, revisionId), queryFn: () => api.cubicacion.getRevision(projectId, revisionId) });
  const pages = usePages(projectId);
  const ready = pages.data?.filter((page) => page.status === 'ready') ?? [];
  const pending = useTakeoffStore((state) => state.pending > 0 || isDrawing(state));
  const mutating = useIsMutating() > 0;
  const close = useCloseCubicacion(projectId, revisionId, app);
  const number = revision.data?.revision_number;
  const isDraft = !readOnly && revision.data?.status === 'draft';
  const back = paths.cubicacionRevision(projectId, revisionId);

  async function closeRevision() {
    try {
      await close.mutateAsync();
      navigate(back);
    } catch {
      // The message stays on the strip; the revision is still a draft.
    }
  }

  return (
    <div className="gw-cub-edicion" role="region" aria-label={readOnly ? 'Cubicación en solo lectura' : 'Edición de la cubicación'}>
      {readOnly ? <Eye aria-hidden="true" /> : <PencilLine aria-hidden="true" />}
      <span className="gw-wrap">
        {revision.data ? (
          isDraft ? (
            <>
              Editando la <strong>revisión {number}</strong> <span className="gw-badge gw-badge--outline">Borrador</span> · lo que midas aquí no entra en tu takeoff
            </>
          ) : (
            <>
              Viendo la <strong>revisión {number}</strong> · solo lectura
            </>
          )
        ) : revision.error ? (
          errorMessage(revision.error)
        ) : (
          'Cargando la revisión'
        )}
      </span>
      {close.error && (
        <span className="gw-field-error" role="alert">
          {errorMessage(close.error)}
        </span>
      )}
      <span className="gw-cub-edicion__actions">
        {(isDraft || readOnly) && ready.length > 1 && (
          <label>
            <span className="gw-sr-only">Hoja de la revisión</span>
            <select
              className="gw-select"
              aria-label="Hoja de la revisión"
              value={pageId}
              disabled={pending || mutating}
              onChange={(event) =>
                navigate(readOnly ? paths.pageMedicion(projectId, event.target.value, revisionId) : paths.pageEdicion(projectId, event.target.value, revisionId))
              }
            >
              {ready.map((page) => <option key={page.id} value={page.id}>{page.name}</option>)}
            </select>
          </label>
        )}
        {/* Read-only, the back arrow of the pill already goes to the cubicación. */}
        {!readOnly && (
          <Link className="gw-btn gw-btn--sm" to={back}>
            Volver a la cubicación
          </Link>
        )}
        {isDraft && (
          <button type="button" className="gw-btn gw-btn--sm gw-btn--primary" disabled={close.isPending || pending || mutating} aria-busy={close.isPending} onClick={() => void closeRevision()}>
            Cerrar revisión
          </button>
        )}
      </span>
    </div>
  );
}
