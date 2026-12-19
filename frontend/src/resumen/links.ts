import { paths } from '../app/paths';

/**
 * Where each alert and each date leads. The tabs that are still in other branches (Gestión, Cotizaciones, Pendientes
 * with the aclaraciones) are spelled here from the project path until their routes land in `paths.ts`.
 */
export const resumenLinks = {
  hojas: paths.project,
  itemizado: paths.itemizado,
  licitacion: paths.licitacion,
  versiones: paths.versiones,
  vista3d: paths.vista3d,
  gestion: (projectId: string) => `/projects/${projectId}/gestion`,
  cotizaciones: (projectId: string) => `/projects/${projectId}/cotizaciones`,
  aclaraciones: (projectId: string) => `${paths.pendientes(projectId)}?vista=aclaraciones`,
};
