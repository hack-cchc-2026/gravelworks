/** Paths in one place, so links never spell a route by hand. */
export const paths = {
  projects: () => '/projects',
  project: (projectId: string) => `/projects/${projectId}`,
  page: (projectId: string, pageId: string) => `/projects/${projectId}/pages/${pageId}`,
  itemizado: (projectId: string) => `/projects/${projectId}/itemizado`,
  licitacion: (projectId: string) => `/projects/${projectId}/itemizado/licitacion`,
  presupuesto: (projectId: string) => `/projects/${projectId}/presupuesto`,
  materiales: (projectId: string) => `/projects/${projectId}/materiales`,
  cotizaciones: (projectId: string) => `/projects/${projectId}/cotizaciones`,
  pendientes: (projectId: string) => `/projects/${projectId}/pendientes`,
  versiones: (projectId: string) => `/projects/${projectId}/versiones`,
  vista3d: (projectId: string) => `/projects/${projectId}/3d`,
  /** The editor of a sheet with a condition already active: the evidence of an itemizado row. */
  pageEvidence: (projectId: string, pageId: string, conditionId: string) =>
    `/projects/${projectId}/pages/${pageId}?partida=${encodeURIComponent(conditionId)}`,
};
