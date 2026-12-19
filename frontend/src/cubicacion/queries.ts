import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useApi } from '../api/context';
import { ApiError } from '../api/errors';
import { isRunning, type CreateFeedbackInput, type CreateRevisionInput, type Revision, type RevisionSummary } from '../api/cubicacion';
import { queryKeys } from '../api/queries';

export const POLL_MIN_MS = 1000;
export const POLL_MAX_MS = 10_000;

/**
 * How long to wait before asking again for a revision that is still running: a quarter of the time it has run,
 * between one and ten seconds. It grows by itself and survives leaving and coming back to the view.
 */
export function pollDelay(createdAt: string, now = Date.now()): number {
  const elapsed = Math.max(0, now - Date.parse(createdAt));
  return Math.min(POLL_MAX_MS, Math.max(POLL_MIN_MS, Math.round(elapsed / 4)));
}

export function useCubicacionSources(projectId: string) {
  const api = useApi();
  return useQuery({ queryKey: queryKeys.cubicacionSources(projectId), queryFn: () => api.cubicacion.listSources(projectId) });
}

/** The history. It keeps asking while a revision is pending or running, and stops when none is (or on leaving). */
export function useCubicaciones(projectId: string) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.cubicaciones(projectId),
    queryFn: () => api.cubicacion.listRevisions(projectId),
    refetchInterval: (query) => {
      const running = (query.state.data ?? []).filter((revision) => isRunning(revision.status));
      return running.length === 0 ? false : Math.min(...running.map((revision) => pollDelay(revision.created_at)));
    },
  });
}

/** One revision. It keeps asking while it runs; when it ends, the history is asked again. */
export function useCubicacion(projectId: string, revisionId: string | undefined) {
  const api = useApi();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: queryKeys.cubicacion(projectId, revisionId ?? ''),
    queryFn: () => api.cubicacion.getRevision(projectId, revisionId!),
    enabled: Boolean(revisionId),
    refetchInterval: (q) => (q.state.data && isRunning(q.state.data.status) ? pollDelay(q.state.data.created_at) : false),
  });
  const status = query.data?.status;
  const wasRunning = useRef(false);
  useEffect(() => {
    if (status === undefined) return;
    if (isRunning(status)) wasRunning.current = true;
    else if (wasRunning.current) {
      wasRunning.current = false;
      void queryClient.invalidateQueries({ queryKey: queryKeys.cubicaciones(projectId), exact: true });
    }
  }, [status, projectId, queryClient]);
  return query;
}

export function useCubicacionFeedback(projectId: string, revisionId: string | undefined) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.cubicacionFeedback(projectId, revisionId ?? ''),
    queryFn: () => api.cubicacion.listFeedback(projectId, revisionId!),
    enabled: Boolean(revisionId),
  });
}

/**
 * One key per intent: a retry after a failure sends the same key, so the server does not create twice. A success
 * starts a new intent.
 */
function useIdempotencyKey() {
  const key = useRef<string | null>(null);
  return {
    current: () => (key.current ??= crypto.randomUUID()),
    renew: () => {
      key.current = null;
    },
    /** A refusal (4xx) was answered: the next try is a new intent. A network or server failure keeps the key. */
    afterError: (error: unknown) => {
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) key.current = null;
    },
  };
}

export function useCreateCubicacion(projectId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  const key = useIdempotencyKey();
  return useMutation({
    mutationFn: (input: CreateRevisionInput): Promise<RevisionSummary> => api.cubicacion.createRevision(projectId, input, key.current()),
    onSuccess: () => {
      key.renew();
      return queryClient.invalidateQueries({ queryKey: queryKeys.cubicaciones(projectId), exact: true });
    },
    onError: key.afterError,
  });
}

export function useCreateFeedback(projectId: string, revisionId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  const key = useIdempotencyKey();
  return useMutation({
    mutationFn: (input: CreateFeedbackInput) => api.cubicacion.createFeedback(projectId, revisionId, input, key.current()),
    onSuccess: () => {
      key.renew();
      return queryClient.invalidateQueries({ queryKey: queryKeys.cubicacionFeedback(projectId, revisionId) });
    },
    onError: key.afterError,
  });
}

/** «Editar»: a manual child in draft of a completed revision (contract 03 §3). One key per intent, like creating. */
export function useEditCubicacion(projectId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  const key = useIdempotencyKey();
  return useMutation({
    mutationFn: (revisionId: string): Promise<RevisionSummary> => api.cubicacion.editRevision(projectId, revisionId, key.current()),
    onSuccess: () => {
      key.renew();
      return queryClient.invalidateQueries({ queryKey: queryKeys.cubicaciones(projectId), exact: true });
    },
    onError: key.afterError,
  });
}

/**
 * «Cerrar revisión»: the draft is recalculated without the model and comes back completed. The query client is
 * passed in because the editor of planos works on its own, scoped one.
 */
export function useCloseCubicacion(projectId: string, revisionId: string, outer?: QueryClient) {
  const api = useApi();
  const local = useQueryClient();
  const queryClient = outer ?? local;
  return useMutation({
    mutationFn: (): Promise<Revision> => api.cubicacion.closeRevision(projectId, revisionId),
    onSuccess: (revision) => {
      queryClient.setQueryData(queryKeys.cubicacion(projectId, revisionId), revision);
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.cubicaciones(projectId), exact: true }),
        queryClient.invalidateQueries({ queryKey: queryKeys.cubicacionFeedback(projectId, revisionId) }),
      ]);
    },
  });
}
