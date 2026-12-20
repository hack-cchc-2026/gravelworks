/** Paths in one place, so links never spell a route by hand. */
export const paths = {
  projects: () => '/projects',
  publicos: () => '/publicos',
  /** The front page: what the sub-manager proposes today. With a project, the same list filtered to it. */
  subgerente: (projectId?: string) => (projectId ? `/agente?proyecto=${encodeURIComponent(projectId)}` : '/agente'),
  /** The board of every project: the tasks that are due and a calendar of dates. */
  tablero: () => '/tablero',
  /** The sheets of the project: its index route. */
  project: (projectId: string) => `/projects/${projectId}`,
  /** The summary of the project: progress, dates, alerts, plans and 3D. */
  resumen: (projectId: string) => `/projects/${projectId}/resumen`,
  /** The studies of the team: type, state, cierre and progress of every project. */
  estudios: () => '/projects/estudios',
  /** The team of every project (tasks by person). */
  equipo: () => '/projects/equipo',
  /** The directory of the company: staff and contractors, whatever the project. */
  directorio: () => '/equipo',
  /** The active company: its members and roles, the audit and the AI cost by month (spec 014). */
  empresa: () => '/empresa',
  page: (projectId: string, pageId: string) => `/projects/${projectId}/pages/${pageId}`,
  gestion: (projectId: string) => `/projects/${projectId}/gestion`,
  /** Gestión with one task brought into view. */
  gestionTarea: (projectId: string, tareaId: string) => `/projects/${projectId}/gestion?tarea=${encodeURIComponent(tareaId)}`,
  /** What the bases ask to deliver in each envelope, and who prepares it. */
  entregables: (projectId: string) => `/projects/${projectId}/entregables`,
  /** The OGUC rules against a sheet: which the plan meets, which it does not, which it cannot say. */
  norma: (projectId: string) => `/projects/${projectId}/norma`,
  itemizado: (projectId: string) => `/projects/${projectId}/itemizado`,
  licitacion: (projectId: string) => `/projects/${projectId}/itemizado/licitacion`,
  presupuesto: (projectId: string) => `/projects/${projectId}/presupuesto`,
  /** The working budget of the study (backend): unit prices, Excel, the mandante template and the offer. */
  propuesta: (projectId: string) => `/projects/${projectId}/propuesta`,
  precios: (projectId: string) => `/projects/${projectId}/precios`,
  materiales: (projectId: string) => `/projects/${projectId}/materiales`,
  estructura: (projectId: string) => `/projects/${projectId}/estructura`,
  /** The supuestos de cubicación of the project and their effect on the plazo. */
  supuestos: (projectId: string) => `/projects/${projectId}/supuestos`,
  /** The detail of the gastos generales of the offer. */
  gastos: (projectId: string) => `/projects/${projectId}/gastos`,
  /** The general and technical notes of the budget. */
  notas: (projectId: string) => `/projects/${projectId}/notas`,
  /** The cash flow of the offer: what comes in each month. */
  flujo: (projectId: string) => `/projects/${projectId}/flujo`,
  cotizaciones: (projectId: string) => `/projects/${projectId}/cotizaciones`,
  pendientes: (projectId: string) => `/projects/${projectId}/pendientes`,
  /** The history of aclaraciones of the project, with one of them in focus. */
  aclaracion: (projectId: string, aclaracionId: string) =>
    `/projects/${projectId}/pendientes?vista=aclaraciones&aclaracion=${encodeURIComponent(aclaracionId)}`,
  /** The review: what does not add up and what is assumed, with a question for each assumption. */
  revision: (projectId: string) => `/projects/${projectId}/revision`,
  /** The value chain of the developer, from the award to the after-sale; with a view (cadena, pagos, ventas, postventa). */
  inmobiliaria: (projectId: string, vista?: string) => (vista ? `/projects/${projectId}/inmobiliaria?vista=${vista}` : `/projects/${projectId}/inmobiliaria`),
  /** The cubicación by the agent: the latest revision, or the empty state when there is none. */
  cubicacion: (projectId: string) => `/projects/${projectId}/cubicacion`,
  /** The form to ask for a new cubicación. */
  cubicacionNueva: (projectId: string) => `/projects/${projectId}/cubicacion/nueva`,
  /** One revision of the cubicación, linkable. */
  cubicacionRevision: (projectId: string, revisionId: string) => `/projects/${projectId}/cubicacion/${encodeURIComponent(revisionId)}`,
  /** The editor of a sheet working on a draft cubicación revision (its own partidas, not the manual takeoff). */
  pageEdicion: (projectId: string, pageId: string, revisionId: string) =>
    `/projects/${projectId}/pages/${pageId}?cubicacion=${encodeURIComponent(revisionId)}`,
  /** A sheet showing what a cubicación revision measured, read-only unless the revision is a draft. */
  pageMedicion: (projectId: string, pageId: string, revisionId: string, conditionId?: string) =>
    `/projects/${projectId}/pages/${pageId}?cubicacion=${encodeURIComponent(revisionId)}` +
    (conditionId ? `&partida=${encodeURIComponent(conditionId)}` : ''),
  versiones: (projectId: string) => `/projects/${projectId}/versiones`,
  /** The 3D view; with a sheet, it opens on that sheet (the button «Ver en 3D» of the editor). */
  vista3d: (projectId: string, pageId?: string) =>
    pageId ? `/projects/${projectId}/3d?hoja=${encodeURIComponent(pageId)}` : `/projects/${projectId}/3d`,
  /** The editor of a sheet with a condition already active: the evidence of an itemizado row. */
  pageEvidence: (projectId: string, pageId: string, conditionId: string) =>
    `/projects/${projectId}/pages/${pageId}?partida=${encodeURIComponent(conditionId)}`,
};
