import { NavLink } from 'react-router-dom';
import { paths } from '../app/paths';

/**
 * The views of the Proyectos page: the projects of the team, the work of its people (only when some project
 * has a team or tasks) and the public works.
 */
export function ProjectsViewTabs({ showEquipo = false }: { showEquipo?: boolean }) {
  return (
    <nav className="gw-tabs" aria-label="Vistas de proyectos">
      <NavLink to={paths.projects()} end>
        Mis proyectos
      </NavLink>
      <NavLink to={paths.estudios()} end>
        Estudios
      </NavLink>
      {showEquipo && (
        <NavLink to={paths.equipo()} end>
          Equipo
        </NavLink>
      )}
      <NavLink to={paths.publicos()} end>
        Proyectos públicos
      </NavLink>
    </nav>
  );
}
