import { Navigate, type RouteObject } from 'react-router-dom';
import { CompararScreen } from '../comparar/CompararScreen';
import { CubicacionScreen } from '../cubicacion/CubicacionScreen';
import { CotizacionesScreen } from '../cotizaciones/CotizacionesScreen';
import { FlujoScreen } from '../flujo/FlujoScreen';
import { EstructuraScreen } from '../estructura/EstructuraScreen';
import { GastosScreen } from '../gastos/GastosScreen';
import { EntregablesScreen } from '../entregables/EntregablesScreen';
import { NormaScreen } from '../norma/NormaScreen';
import { EquipoScreen } from '../equipo/EquipoScreen';
import { EmpresaScreen } from '../empresa/EmpresaScreen';
import { GestionScreen } from '../gestion/GestionScreen';
import { InmobiliariaScreen } from '../inmobiliaria/InmobiliariaScreen';
import { ItemizadoScreen } from '../itemizado/ItemizadoScreen';
import { LicitacionScreen } from '../itemizado/licitacion/LicitacionScreen';
import { TeamScreen } from '../cartera/TeamScreen';
import { EstudiosScreen } from '../estudios/EstudiosScreen';
import { PendientesScreen } from '../pendientes/PendientesScreen';
import { MaterialesScreen } from '../materiales/MaterialesScreen';
import { NotasScreen } from '../notas/NotasScreen';
import { PresupuestoScreen } from '../presupuesto/PresupuestoScreen';
import { PropuestaScreen } from '../propuesta/PropuestaScreen';
import { ProjectWithAgent } from '../assistant/viewAgent/ProjectWithAgent';
import { ProyectosLayout } from '../cartera/ProyectosLayout';
import { projectRouteHandle } from '../project/stages';
import { RevisionScreen } from '../revision/RevisionScreen';
import { ResumenScreen } from '../resumen/ResumenScreen';
import { NotFoundScreen } from '../screens/NotFoundScreen';
import { PageEditorScreen } from '../screens/PageEditorScreen';
import { RouteErrorScreen } from '../screens/RouteErrorScreen';
import { ProjectDetailScreen } from '../screens/ProjectDetailScreen';
import { ProjectsScreen } from '../screens/ProjectsScreen';
import { PreciosScreen } from '../precios/PreciosScreen';
import { SupuestosScreen } from '../supuestos/SupuestosScreen';
import { PublicosScreen } from '../publicos/PublicosScreen';
import { SubgerenteScreen } from '../subgerente/SubgerenteScreen';
import { TableroScreen } from '../tablero/TableroScreen';
import { LazyVista3DScreen } from '../vista3d/LazyVista3DScreen';
import { paths } from './paths';
import { Shell } from './Shell';

/**
 * The screens of the project, each one a tab of the head. The head shows a tab only if its route is here, and
 * puts it in its stage (project/stages.ts): a new screen adds its route and nothing else.
 */
const projectChildren: RouteObject[] = [
  { index: true, element: <ProjectDetailScreen /> },
  { path: 'resumen', element: <ResumenScreen /> },
  { path: 'gestion', element: <GestionScreen /> },
  { path: 'entregables', element: <EntregablesScreen /> },
  { path: 'norma', element: <NormaScreen /> },
  { path: 'itemizado', element: <ItemizadoScreen /> },
  { path: 'itemizado/licitacion', element: <LicitacionScreen /> },
  { path: 'presupuesto', element: <PresupuestoScreen /> },
  // The working budget of the study, valued by the backend, to Excel and to the frozen offer.
  { path: 'propuesta', element: <PropuestaScreen /> },
  // Unit prices of the tender from a CSV, into the catalog and onto the partidas.
  { path: 'precios', element: <PreciosScreen /> },
  { path: 'materiales', element: <MaterialesScreen /> },
  { path: 'estructura', element: <EstructuraScreen /> },
  { path: 'supuestos', element: <SupuestosScreen /> },
  { path: 'flujo', element: <FlujoScreen /> },
  { path: 'gastos', element: <GastosScreen /> },
  { path: 'notas', element: <NotasScreen /> },
  { path: 'cotizaciones', element: <CotizacionesScreen /> },
  { path: 'pendientes', element: <PendientesScreen /> },
  { path: 'versiones', element: <CompararScreen /> },
  { path: 'revision', element: <RevisionScreen /> },
  { path: '3d', element: <LazyVista3DScreen /> },
  // The cubicación by the agent: the latest revision, the form for a new one and a link to each revision.
  { path: 'cubicacion', element: <CubicacionScreen /> },
  { path: 'cubicacion/nueva', element: <CubicacionScreen /> },
  { path: 'cubicacion/:revisionId', element: <CubicacionScreen /> },
  { path: 'inmobiliaria', element: <InmobiliariaScreen /> },
];

export const routes: RouteObject[] = [
  {
    element: <Shell />,
    // If the Shell itself breaks there is no nav to keep: the error takes the whole page.
    errorElement: <RouteErrorScreen />,
    children: [
      {
        // A screen that breaks (or cannot load after a deploy) shows inside the Shell, keeping the top bar.
        errorElement: <RouteErrorScreen />,
        children: [
          { index: true, element: <Navigate to={paths.subgerente()} replace /> },
          { path: 'agente', element: <SubgerenteScreen /> },
          {
            // Mis proyectos, Estudios, Equipo and Proyectos públicos share one head and one row of tabs, mounted once.
            // «estudios» and «equipo» are pages of the list, not projects: static paths win over projects/:projectId.
            element: <ProyectosLayout />,
            children: [
              { path: 'projects', element: <ProjectsScreen /> },
              { path: 'projects/estudios', element: <EstudiosScreen /> },
              { path: 'projects/equipo', element: <TeamScreen /> },
              { path: 'publicos', element: <PublicosScreen /> },
            ],
          },
          { path: 'equipo', element: <EquipoScreen /> },
          { path: 'empresa', element: <EmpresaScreen /> },
          { path: 'tablero', element: <TableroScreen /> },
          {
            // The head and the tabs of the project mount once; each tab is a child route below them.
            path: 'projects/:projectId',
            element: <ProjectWithAgent />,
            // «assistant»: the top bar offers «Preguntar» on every tab; the agent of each tab registers itself.
            handle: { ...projectRouteHandle(projectChildren), assistant: true },
            children: projectChildren,
          },
          { path: 'projects/:projectId/pages/:pageId', element: <PageEditorScreen />, handle: { fullBleed: true, assistant: true } },
          { path: '*', element: <NotFoundScreen /> },
        ],
      },
    ],
  },
];
