import { Navigate, type RouteObject } from 'react-router-dom';
import { CompararScreen } from '../comparar/CompararScreen';
import { CotizacionesScreen } from '../cotizaciones/CotizacionesScreen';
import { GestionScreen } from '../gestion/GestionScreen';
import { ItemizadoScreen } from '../itemizado/ItemizadoScreen';
import { LicitacionScreen } from '../itemizado/licitacion/LicitacionScreen';
import { PresupuestoScreen } from '../presupuesto/PresupuestoScreen';
import { MaterialesScreen } from '../materiales/MaterialesScreen';
import { PendientesScreen } from '../pendientes/PendientesScreen';
import { ProjectLayout } from '../project/ProjectLayout';
import { NotFoundScreen } from '../screens/NotFoundScreen';
import { PageEditorScreen } from '../screens/PageEditorScreen';
import { ProjectDetailScreen } from '../screens/ProjectDetailScreen';
import { ProjectsScreen } from '../screens/ProjectsScreen';
import { PublicosScreen } from '../publicos/PublicosScreen';
import { LazyVista3DScreen } from '../vista3d/LazyVista3DScreen';
import { paths } from './paths';
import { Shell } from './Shell';

export const routes: RouteObject[] = [
  {
    element: <Shell />,
    children: [
      { index: true, element: <Navigate to={paths.projects()} replace /> },
      { path: 'projects', element: <ProjectsScreen /> },
      { path: 'publicos', element: <PublicosScreen /> },
      {
        // The head and the tabs of the project mount once; each tab is a child route below them.
        path: 'projects/:projectId',
        element: <ProjectLayout />,
        children: [
          { index: true, element: <ProjectDetailScreen /> },
          { path: 'gestion', element: <GestionScreen /> },
          { path: 'itemizado', element: <ItemizadoScreen /> },
          { path: 'itemizado/licitacion', element: <LicitacionScreen /> },
          { path: 'presupuesto', element: <PresupuestoScreen /> },
          { path: 'materiales', element: <MaterialesScreen /> },
          { path: 'cotizaciones', element: <CotizacionesScreen /> },
          { path: 'pendientes', element: <PendientesScreen /> },
          { path: 'versiones', element: <CompararScreen /> },
          { path: '3d', element: <LazyVista3DScreen /> },
        ],
      },
      { path: 'projects/:projectId/pages/:pageId', element: <PageEditorScreen />, handle: { fullBleed: true, assistant: true } },
      { path: '*', element: <NotFoundScreen /> },
    ],
  },
];
