import { NavLink } from 'react-router-dom';
import { paths } from '../app/paths';

/** Proyectos and Equipo, under the title of the list. Equipo shows only when some project has a team and tasks. */
export function CarteraTabs({ showEquipo }: { showEquipo: boolean }) {
  if (!showEquipo) return null;
  return (
    <nav className="gw-tabs" aria-label="Vistas de proyectos">
      <NavLink to={paths.projects()} end>
        Proyectos
      </NavLink>
      <NavLink to={paths.equipo()} end>
        Equipo
      </NavLink>
    </nav>
  );
}
