import { NavLink } from 'react-router-dom';
import { paths } from '../app/paths';

/** The two lists of the Proyectos page: the ones of the team and the public works. */
export function ProjectsViewTabs() {
  return (
    <nav className="gw-tabs" aria-label="Vistas de proyectos">
      <NavLink to={paths.projects()} end>
        Mis proyectos
      </NavLink>
      <NavLink to={paths.publicos()} end>
        Proyectos públicos
      </NavLink>
    </nav>
  );
}
