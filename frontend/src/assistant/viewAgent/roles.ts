/**
 * The specialist in charge of each view. The panel of a view is that specialist: its name is the title of the panel
 * and «Agente» is the small line above it. The map lives here, once, so no view repeats it.
 */
export const ROLES = [
  'Orquestador',
  'Analista documental',
  'Analista de bases',
  'Especialista en itemizados',
  'Cubicador',
  'Motor de cálculo',
  'Revisor técnico',
  'Especialista en presupuestos',
  'Gestor de consultas',
] as const;
export type Role = (typeof ROLES)[number];

/** The only name the user sees: the roles above are internal and never shown. */
export const AGENT_NAME = 'Agente';

/** The role of the view whose id is the key. A new view without an entry falls to the Orquestador. */
export const VIEW_ROLES = {
  resumen: 'Orquestador',
  gestion: 'Orquestador',
  inmobiliaria: 'Orquestador',
  revision: 'Revisor técnico',
  norma: 'Revisor técnico',
  hojas: 'Analista documental',
  versiones: 'Analista documental',
  entregables: 'Analista documental',
  licitacion: 'Analista de bases',
  itemizado: 'Especialista en itemizados',
  editor: 'Cubicador',
  vista3d: 'Cubicador',
  cubicacion: 'Cubicador',
  estructura: 'Motor de cálculo',
  presupuesto: 'Especialista en presupuestos',
  propuesta: 'Especialista en presupuestos',
  materiales: 'Especialista en presupuestos',
  cotizaciones: 'Especialista en presupuestos',
  flujo: 'Especialista en presupuestos',
  gastos: 'Especialista en presupuestos',
  notas: 'Especialista en presupuestos',
  pendientes: 'Gestor de consultas',
} as const satisfies Record<string, Role>;

export const roleOf = (viewId: string): Role => (VIEW_ROLES as Record<string, Role>)[viewId] ?? 'Orquestador';
