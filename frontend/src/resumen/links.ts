import { paths } from '../app/paths';

/**
 * Where each alert and each date leads. Gestión is not in `dev` yet, so its path is spelled here from the project path
 * until its route lands in `paths.ts`.
 */
export const resumenLinks = {
  hojas: paths.project,
  itemizado: paths.itemizado,
  licitacion: paths.licitacion,
  versiones: paths.versiones,
  revision: paths.revision,
  vista3d: paths.vista3d,
  gestion: (projectId: string) => `/projects/${projectId}/gestion`,
  cotizaciones: paths.cotizaciones,
  entregables: paths.entregables,
  flujo: paths.flujo,
  aclaraciones: (projectId: string) => `${paths.pendientes(projectId)}?vista=aclaraciones`,
};
