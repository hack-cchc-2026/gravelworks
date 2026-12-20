import { matchPath, useLocation } from 'react-router-dom';

/** Which screen is open, with its ids. Read from the URL so the top bar does not depend on the routed screen. */
export type CurrentView =
  | { name: 'projects' }
  | { name: 'subgerente' }
  | { name: 'estudios' }
  | { name: 'project'; projectId: string }
  | { name: 'gestion'; projectId: string }
  | { name: 'entregables'; projectId: string }
  | { name: 'norma'; projectId: string }
  | { name: 'revision'; projectId: string }
  | { name: 'resumen'; projectId: string }
  | { name: 'itemizado'; projectId: string }
  | { name: 'materiales'; projectId: string }
  | { name: 'flujo'; projectId: string }
  | { name: 'cotizaciones'; projectId: string }
  | { name: 'pendientes'; projectId: string }
  | { name: '3d'; projectId: string }
  | { name: 'inmobiliaria'; projectId: string }
  | { name: 'editor'; projectId: string; pageId: string }
  | { name: 'other' };

export function viewOf(pathname: string): CurrentView {
  const editor = matchPath('/projects/:projectId/pages/:pageId', pathname);
  if (editor?.params.projectId && editor.params.pageId) {
    return { name: 'editor', projectId: editor.params.projectId, pageId: editor.params.pageId };
  }
  if (matchPath('/agente', pathname)) return { name: 'subgerente' };
  // The team view is a page of the list of projects, not a project called «equipo».
  if (matchPath('/projects/equipo', pathname)) return { name: 'projects' };
  // So is the list of studies, with a help of its own.
  if (matchPath('/projects/estudios', pathname)) return { name: 'estudios' };
  const resumen = matchPath('/projects/:projectId/resumen', pathname);
  if (resumen?.params.projectId) return { name: 'resumen', projectId: resumen.params.projectId };
  const inmobiliaria = matchPath('/projects/:projectId/inmobiliaria', pathname);
  if (inmobiliaria?.params.projectId) return { name: 'inmobiliaria', projectId: inmobiliaria.params.projectId };
  const gestion = matchPath('/projects/:projectId/gestion', pathname);
  if (gestion?.params.projectId) return { name: 'gestion', projectId: gestion.params.projectId };
  const entregables = matchPath('/projects/:projectId/entregables', pathname);
  if (entregables?.params.projectId) return { name: 'entregables', projectId: entregables.params.projectId };
  const norma = matchPath('/projects/:projectId/norma', pathname);
  if (norma?.params.projectId) return { name: 'norma', projectId: norma.params.projectId };
  const itemizado = matchPath('/projects/:projectId/itemizado', pathname);
  if (itemizado?.params.projectId) return { name: 'itemizado', projectId: itemizado.params.projectId };
  const revision = matchPath('/projects/:projectId/revision', pathname);
  if (revision?.params.projectId) return { name: 'revision', projectId: revision.params.projectId };
  const materiales = matchPath('/projects/:projectId/materiales', pathname);
  if (materiales?.params.projectId) return { name: 'materiales', projectId: materiales.params.projectId };
  const flujo = matchPath('/projects/:projectId/flujo', pathname);
  if (flujo?.params.projectId) return { name: 'flujo', projectId: flujo.params.projectId };
  const cotizaciones = matchPath('/projects/:projectId/cotizaciones', pathname);
  if (cotizaciones?.params.projectId) return { name: 'cotizaciones', projectId: cotizaciones.params.projectId };
  const pendientes = matchPath('/projects/:projectId/pendientes', pathname);
  if (pendientes?.params.projectId) return { name: 'pendientes', projectId: pendientes.params.projectId };
  const vista3d = matchPath('/projects/:projectId/3d', pathname);
  if (vista3d?.params.projectId) return { name: '3d', projectId: vista3d.params.projectId };
  const project = matchPath('/projects/:projectId', pathname);
  if (project?.params.projectId) return { name: 'project', projectId: project.params.projectId };
  if (matchPath('/projects', pathname) || pathname === '/') return { name: 'projects' };
  return { name: 'other' };
}

export function useCurrentView(): CurrentView {
  return viewOf(useLocation().pathname);
}
