import { matchPath, useLocation } from 'react-router-dom';

/** Which screen is open, with its ids. Read from the URL so the top bar does not depend on the routed screen. */
export type CurrentView =
  | { name: 'projects' }
  | { name: 'project'; projectId: string }
  | { name: 'itemizado'; projectId: string }
  | { name: 'editor'; projectId: string; pageId: string }
  | { name: 'other' };

export function viewOf(pathname: string): CurrentView {
  const editor = matchPath('/projects/:projectId/pages/:pageId', pathname);
  if (editor?.params.projectId && editor.params.pageId) {
    return { name: 'editor', projectId: editor.params.projectId, pageId: editor.params.pageId };
  }
  const itemizado = matchPath('/projects/:projectId/itemizado', pathname);
  if (itemizado?.params.projectId) return { name: 'itemizado', projectId: itemizado.params.projectId };
  const project = matchPath('/projects/:projectId', pathname);
  if (project?.params.projectId) return { name: 'project', projectId: project.params.projectId };
  if (matchPath('/projects', pathname) || pathname === '/') return { name: 'projects' };
  return { name: 'other' };
}

export function useCurrentView(): CurrentView {
  return viewOf(useLocation().pathname);
}
