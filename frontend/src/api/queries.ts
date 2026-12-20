import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApi } from './context';

/** One place for query keys, so every feature invalidates the same cache entries. */
export const queryKeys = {
  projects: ['projects'] as const,
  project: (projectId: string) => ['projects', projectId] as const,
  pages: (projectId: string) => ['projects', projectId, 'pages'] as const,
  page: (pageId: string) => ['pages', pageId] as const,
  conditions: (projectId: string) => ['projects', projectId, 'conditions'] as const,
  quantities: (projectId: string) => ['projects', projectId, 'quantities'] as const,
  takeoff: (pageId: string) => ['pages', pageId, 'takeoff'] as const,
  upload: (sourceFileId: string) => ['uploads', sourceFileId] as const,
  expedienteArchives: (projectId: string) => ['projects', projectId, 'expediente', 'archives'] as const,
  expedienteItems: (projectId: string) => ['projects', projectId, 'expediente', 'items'] as const,
  cubicacionSources: (projectId: string) => ['projects', projectId, 'cubicacion', 'sources'] as const,
  cubicaciones: (projectId: string) => ['projects', projectId, 'cubicacion', 'revisions'] as const,
  cubicacion: (projectId: string, revisionId: string) => ['projects', projectId, 'cubicacion', 'revisions', revisionId] as const,
  cubicacionFeedback: (projectId: string, revisionId: string) => ['projects', projectId, 'cubicacion', 'revisions', revisionId, 'feedback'] as const,
  copilotoProyecto: (projectId: string) => ['projects', projectId, 'copiloto'] as const,
  /** Everything of the study and its budget: study items, publications, budget (`propuesta/queries.ts`). */
  study: (projectId: string) => ['projects', projectId, 'study'] as const,
  copiloto: (projectId: string, revisionId: string) => ['projects', projectId, 'cubicacion', 'revisions', revisionId, 'copiloto'] as const,
  studyItems: (projectId: string) => ['projects', projectId, 'study', 'items'] as const,
  cubicacionManifest: (projectId: string) => ['projects', projectId, 'cubicacion', 'manifest'] as const,
  studyPublications: (projectId: string) => ['projects', projectId, 'study', 'publications'] as const,
  studyPublication: (projectId: string, revisionId: string) => ['projects', projectId, 'study', 'publications', 'revision', revisionId] as const,
};

export function useProjects() {
  const api = useApi();
  return useQuery({ queryKey: queryKeys.projects, queryFn: () => api.listProjects() });
}

export function useProject(projectId: string) {
  const api = useApi();
  return useQuery({ queryKey: queryKeys.project(projectId), queryFn: () => api.getProject(projectId) });
}

export function usePages(projectId: string) {
  const api = useApi();
  return useQuery({ queryKey: queryKeys.pages(projectId), queryFn: () => api.listPages(projectId) });
}

export function useCreateProject() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => api.createProject(name),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.projects }),
  });
}

export function useDeleteProject() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (projectId: string) => api.deleteProject(projectId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.projects }),
  });
}
