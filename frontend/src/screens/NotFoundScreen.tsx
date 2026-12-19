import { Compass } from 'lucide-react';
import { Link } from 'react-router-dom';
import { paths } from '../app/paths';

export function NotFoundScreen() {
  return (
    <div className="gw-page gw-page--narrow">
      <div className="gw-card gw-empty">
        <Compass aria-hidden="true" />
        <div>
          <h1>No encontramos esa página</h1>
          <p className="gw-muted">Puede que el enlace esté incompleto o que el proyecto ya no exista.</p>
        </div>
        <Link to={paths.projects()} className="gw-btn gw-btn--primary">
          Ir a proyectos
        </Link>
      </div>
    </div>
  );
}
