import { type QueryClient, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useApi } from '../api/context';
import { ApiError } from '../api/errors';
import { isRunning, type CreateFeedbackInput, type CreateRevisionInput, type Revision, type RevisionSummary } from '../api/cubicacion';
import { queryKeys } from '../api/queries';
import type { ItemDecision, ItemOut, ProposalAdoption, PublicationOut } from '../api/estudio';
import { planPackage, type PackagePlan } from './packagePlan';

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

const PACKAGE_REFRESH_MS = 3000;

/**
 * A backend without the study routes (Takeoff before the package integration) answers 404: that reads as a project
 * with no package, so plans uploaded on their own keep working.
 */
const orNone = async <T,>(call: Promise<T>, none: T): Promise<T> => {
  try {
    return await call;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return none;
    throw error;
  }
};

/**
 * The packages of the project, their partidas and the cubicación sources, joined into the plan of what goes to the
 * agent (`planPackage`). All of it comes from the backend, so it survives a reload. While something is still being
 * prepared it asks again every 3 s.
 */
export function usePackagePlan(projectId: string) {
  const api = useApi();
  const archives = useQuery({
    queryKey: queryKeys.expedienteArchives(projectId),
    queryFn: () => orNone(api.expediente.listArchives(projectId), []),
  });
  const items = useQuery({
    queryKey: queryKeys.expedienteItems(projectId),
    queryFn: () => orNone(api.expediente.countItems(projectId), 0),
  });
  const sources = useQuery({
    queryKey: queryKeys.cubicacionSources(projectId),
    queryFn: () => api.cubicacion.listSources(projectId),
    refetchInterval: (query) => (query.state.data?.some((source) => source.status === 'processing') ? PACKAGE_REFRESH_MS : false),
  });
  const plan: PackagePlan | undefined = archives.data && sources.data ? planPackage(archives.data, sources.data) : undefined;
  // A member linked to a plan the sources do not list yet reads as processing too: ask again until it shows.
  const waiting = Boolean(plan && plan.processing > 0);
  const refetchSources = sources.refetch;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => void refetchSources(), PACKAGE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [waiting, refetchSources]);
  return {
    plan,
    archives: archives.data,
    itemCount: items.data ?? 0,
    isPending: archives.isPending || sources.isPending,
    error: archives.error ?? sources.error,
    refetch: () => Promise.all([archives.refetch(), sources.refetch(), items.refetch()]),
  };
}

export const MANIFEST_REFRESH_MS = 3000;

/**
 * The live manifest of the study's antecedents (contract 03 v1.2). It is asked again every 3 s while something is
 * queued or preparing. `null` = a backend before 1.2 (404): the client-side plan of CUB-01 stays in charge.
 */
export function useManifest(projectId: string) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.cubicacionManifest(projectId),
    queryFn: () => orNone(api.cubicacion.getManifest(projectId), null),
    refetchInterval: (query) => (query.state.data?.state === 'preparing' ? MANIFEST_REFRESH_MS : false),
  });
}

/** «Reintentar» on a failed document: it goes back to the queue, and the manifest is asked again (and keeps polling). */
export function useRetryDocument(projectId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (documentId: string) => api.cubicacion.retryDocument(projectId, documentId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.cubicacionManifest(projectId) }),
  });
}

/** Codes of `POST /cubicaciones` that mean the manifest the person saw is no longer the live one. */
export const MANIFEST_CODES = new Set(['manifest_preparing', 'partial_scope_required', 'manifest_stale', 'invalid_scope', 'manifest_empty']);

/** Uploads a ZIP and prepares it; the packages, partidas, sources and sheets are asked again afterwards. */
export function usePrepareArchive(projectId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => api.expediente.prepareArchive(projectId, file),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.expedienteArchives(projectId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.expedienteItems(projectId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.cubicacionSources(projectId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.pages(projectId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.cubicacionManifest(projectId) }),
      ]),
  });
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
/** The revisions made from this one. The list does not carry their input, so each child is read once (cached). */
export function useChildRevisions(projectId: string, revisionId: string): Revision[] {
  const api = useApi();
  const list = useCubicaciones(projectId).data ?? [];
  const children = list.filter((revision) => revision.based_on_revision_id === revisionId);
  const results = useQueries({
    queries: children.map((child) => ({
      queryKey: queryKeys.cubicacion(projectId, child.id),
      queryFn: () => api.cubicacion.getRevision(projectId, child.id),
    })),
  });
  return results.flatMap((result) => (result.data ? [result.data] : []));
}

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
    onError: (error) => {
      key.afterError(error);
      // The antecedents moved under the person: show them as they are now before the next try.
      if (error instanceof ApiError && MANIFEST_CODES.has(error.code)) void queryClient.invalidateQueries({ queryKey: queryKeys.cubicacionManifest(projectId) });
    },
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

/** The study by partida (contract 04). A backend without the study routes answers 404: that reads as no study. */
export function useStudyItems(projectId: string) {
  const api = useApi();
  return useQuery({ queryKey: queryKeys.studyItems(projectId), queryFn: () => orNone(api.estudio.listItems(projectId), []) });
}

/**
 * A decision on a partida, on the version the person saw. A version conflict (409 `study_revision_changed`) or any
 * other failure asks the study again, so the panel shows the current version before the person retries.
 */
export function useStudyDecision(projectId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId, decision }: { itemId: string; decision: ItemDecision }) => api.estudio.decide(projectId, itemId, decision),
    onSuccess: (item) => {
      queryClient.setQueryData<ItemOut[]>(queryKeys.studyItems(projectId), (items) => items?.map((entry) => (entry.id === item.id ? item : entry)));
    },
    onError: () => queryClient.invalidateQueries({ queryKey: queryKeys.studyItems(projectId) }),
  });
}

/**
 * The publication of a revision into the study (contract 04): the newest publication of that run, in detail, or null
 * when it was not published. A backend without the routes (404) reads as not published.
 */
export function useStudyPublication(projectId: string, revisionId: string | undefined) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.studyPublication(projectId, revisionId ?? ''),
    queryFn: async (): Promise<PublicationOut | null> => {
      const list = await orNone(api.estudio.listPublications(projectId), []);
      const found = list.find((publication) => publication.revision_id === revisionId);
      return found ? api.estudio.getPublication(projectId, found.id) : null;
    },
    enabled: Boolean(revisionId),
  });
}

export function usePublishRevision(projectId: string, revisionId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.estudio.publishRevision(projectId, revisionId),
    onSuccess: (publication) => {
      queryClient.setQueryData(queryKeys.studyPublication(projectId, revisionId), publication);
      return queryClient.invalidateQueries({ queryKey: queryKeys.studyItems(projectId) });
    },
  });
}

/** Adopts a held proposal; the study and the publication (its `adopted_version`) are asked again either way. */
export function useAdoptProposal(projectId: string, revisionId: string | undefined) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ publicationId, code, input }: { publicationId: string; code: string; input: ProposalAdoption }) =>
      api.estudio.adoptProposal(projectId, publicationId, code, input),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.studyItems(projectId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.studyPublication(projectId, revisionId ?? '') }),
      ]),
  });
}
