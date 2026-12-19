import { NavLink } from 'react-router-dom';
import { paths } from '../app/paths';

/**
 * The views of the Proyectos page: the projects of the team, the studies, the work of its people and the public works.
 * Always the same four, so the menu does not change while the user moves between them.
 */
export function ProjectsViewTabs() {
  return (
    <nav className="gw-tabs" aria-label="Vistas de proyectos">
      <NavLink to={paths.projects()} end>
        Mis proyectos
      </NavLink>
      <NavLink to={paths.estudios()} end>
        Estudios
      </NavLink>
      <NavLink to={paths.equipo()} end>
        Equipo
      </NavLink>
      <NavLink to={paths.publicos()} end>
        Proyectos públicos
      </NavLink>
    </nav>
  );
}
