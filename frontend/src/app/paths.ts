/** Paths in one place, so links never spell a route by hand. */
export const paths = {
  projects: () => '/projects',
  /** The summary of the project: the first view when it opens. */
  project: (projectId: string) => `/projects/${projectId}`,
  /** The sheets of the project. */
  hojas: (projectId: string) => `/projects/${projectId}/hojas`,
  /** The team of every project (tasks by person). */
  equipo: () => '/projects/equipo',
  page: (projectId: string, pageId: string) => `/projects/${projectId}/pages/${pageId}`,
  itemizado: (projectId: string) => `/projects/${projectId}/itemizado`,
  licitacion: (projectId: string) => `/projects/${projectId}/itemizado/licitacion`,
  pendientes: (projectId: string) => `/projects/${projectId}/pendientes`,
  versiones: (projectId: string) => `/projects/${projectId}/versiones`,
  vista3d: (projectId: string) => `/projects/${projectId}/3d`,
  /** The editor of a sheet with a condition already active: the evidence of an itemizado row. */
  pageEvidence: (projectId: string, pageId: string, conditionId: string) =>
    `/projects/${projectId}/pages/${pageId}?partida=${encodeURIComponent(conditionId)}`,
};
