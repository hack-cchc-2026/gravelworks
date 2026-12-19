import { Navigate, type RouteObject } from 'react-router-dom';
import { ItemizadoScreen } from '../itemizado/ItemizadoScreen';
import { LicitacionScreen } from '../itemizado/licitacion/LicitacionScreen';
import { PendientesScreen } from '../pendientes/PendientesScreen';
import { NotFoundScreen } from '../screens/NotFoundScreen';
import { PageEditorScreen } from '../screens/PageEditorScreen';
import { ProjectDetailScreen } from '../screens/ProjectDetailScreen';
import { ProjectsScreen } from '../screens/ProjectsScreen';
import { LazyVista3DScreen } from '../vista3d/LazyVista3DScreen';
import { paths } from './paths';
import { Shell } from './Shell';

export const routes: RouteObject[] = [
  {
    element: <Shell />,
    children: [
      { index: true, element: <Navigate to={paths.projects()} replace /> },
      { path: 'projects', element: <ProjectsScreen /> },
      { path: 'projects/:projectId', element: <ProjectDetailScreen /> },
      { path: 'projects/:projectId/itemizado', element: <ItemizadoScreen /> },
      { path: 'projects/:projectId/itemizado/licitacion', element: <LicitacionScreen /> },
      { path: 'projects/:projectId/pendientes', element: <PendientesScreen /> },
      { path: 'projects/:projectId/3d', element: <LazyVista3DScreen /> },
      { path: 'projects/:projectId/pages/:pageId', element: <PageEditorScreen />, handle: { fullBleed: true, assistant: true } },
      { path: '*', element: <NotFoundScreen /> },
    ],
  },
];
