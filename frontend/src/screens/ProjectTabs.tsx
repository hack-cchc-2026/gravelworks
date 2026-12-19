import { NavLink } from 'react-router-dom';
import { paths } from '../app/paths';
import './screens.css';

/**
 * Sections of one project. Each new section (materials, pending questions,
 * versions, 3D) adds one entry here and its route, without touching the screens.
 */
function projectSections(projectId: string) {
  return [
    // The summary comes first, before the sheets.
    { label: 'Resumen', to: paths.resumen(projectId), end: true },
    { label: 'Hojas', to: paths.project(projectId), end: true },
    // Not exact: the licitación, a page inside the itemizado, keeps this tab active.
    { label: 'Itemizado', to: paths.itemizado(projectId), end: false },
    { label: 'Presupuesto', to: paths.presupuesto(projectId), end: true },
    { label: 'Materiales', to: paths.materiales(projectId), end: true },
    { label: 'Cotizaciones', to: paths.cotizaciones(projectId), end: true },
    { label: 'Pendientes', to: paths.pendientes(projectId), end: true },
    { label: 'Versiones', to: paths.versiones(projectId), end: true },
    { label: '3D', to: paths.vista3d(projectId), end: true },
  ];
}

/** Tabs under the project head. NavLink marks the current one with aria-current="page". */
export function ProjectTabs({ projectId }: { projectId: string }) {
  return (
    <nav className="gw-tabs gw-project-tabs" aria-label="Secciones del proyecto">
      {projectSections(projectId).map((section) => (
        <NavLink key={section.to} to={section.to} end={section.end}>
          {section.label}
        </NavLink>
      ))}
    </nav>
  );
}
