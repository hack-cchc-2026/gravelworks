import { Sparkles } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { paths } from '../app/paths';
import { useAutonomia } from './useAutonomia';
import './subgerente.css';

/** La entrada principal de la barra. El aviso es el número de urgentes nuevas desde la última vez que abriste la portada. */
export function SubgerenteLink() {
  const { urgentesNuevas } = useAutonomia();
  const etiqueta = urgentesNuevas > 0 ? `Subgerente, ${urgentesNuevas} ${urgentesNuevas === 1 ? 'urgente nueva' : 'urgentes nuevas'}` : 'Subgerente';
  return (
    <NavLink to={paths.subgerente()} end className="gw-sub-link" aria-label={etiqueta} title={urgentesNuevas > 0 ? `${urgentesNuevas} ${urgentesNuevas === 1 ? 'urgente nueva' : 'urgentes nuevas'} desde tu última visita` : undefined}>
      <Sparkles aria-hidden="true" />
      <span className="gw-sub-link__text">Subgerente</span>
      {urgentesNuevas > 0 && (
        <span className="gw-sub-link__badge" data-testid="subgerente-aviso">
          <span aria-hidden="true">{urgentesNuevas}</span>
          <span className="gw-sub-link__badge-text">{urgentesNuevas === 1 ? ' urgente nueva' : ' urgentes nuevas'}</span>
        </span>
      )}
    </NavLink>
  );
}
