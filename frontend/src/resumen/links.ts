import { paths } from '../app/paths';

/**
 * Where each alert and each date leads. Gestión is not in `dev` yet, so its path is spelled here from the project path
 * until its route lands in `paths.ts`.
 */
export const resumenLinks = {
  hojas: paths.project,
  cubicacion: paths.cubicacion,
  itemizado: paths.itemizado,
  propuesta: paths.propuesta,
  licitacion: paths.licitacion,
  versiones: paths.versiones,
  revision: paths.revision,
  vista3d: paths.vista3d,
  /** The 3D view on the whole building, as its «Edificio» switch writes it. */
  vista3dEdificio: (projectId: string) => `${paths.vista3d(projectId)}?vista=edificio`,
  gestion: (projectId: string) => `/projects/${projectId}/gestion`,
  cotizaciones: paths.cotizaciones,
  entregables: paths.entregables,
  flujo: paths.flujo,
  presupuesto: paths.presupuesto,
  materiales: paths.materiales,
  /** Gastos generales and Notas al presupuesto are not in `dev` yet: their paths are spelled here until their routes land in `paths.ts`. */
  gastos: (projectId: string) => `/projects/${projectId}/gastos`,
  notas: (projectId: string) => `/projects/${projectId}/notas`,
  aclaraciones: (projectId: string) => `${paths.pendientes(projectId)}?vista=aclaraciones`,
};
