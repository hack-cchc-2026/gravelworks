import { Link } from 'react-router-dom';
import { paths } from '../app/paths';

/** "Itemizado" button of the project screen: the less prominent neighbour of Exportar and Subir planos. */
export function ItemizadoLink({ projectId }: { projectId: string }) {
  return (
    <Link to={paths.itemizado(projectId)} className="gw-btn gw-btn--text">
      Itemizado
    </Link>
  );
}
