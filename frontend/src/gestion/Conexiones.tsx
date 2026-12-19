import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { paths } from '../app/paths';
import { plural } from '../lib/format';
import { buildList } from '../pendientes/list';
import { usePendientesState } from '../pendientes/store';
import { usePendientes } from '../pendientes/usePendientes';

/**
 * Read-only summaries of the other tabs that matter to the study of a tender. Each one is its own component and
 * only reads: to show another tab here, add its summary to the list below with a link to it.
 * Missing so far: the quotations still lacking a price (tab «Cotizaciones», not in the app yet).
 */
export function Conexiones({ projectId }: { projectId: string }) {
  return (
    <section className="gw-card gw-card--pad gw-gest__card" aria-labelledby="gw-gest-conexiones">
      <h2 id="gw-gest-conexiones">Lo que viene de otras pestañas</h2>
      <ul className="gw-gest__links">
        <ConsultasAbiertas projectId={projectId} />
      </ul>
    </section>
  );
}

function ConsultasAbiertas({ projectId }: { projectId: string }) {
  const data = usePendientes(projectId);
  const saved = usePendientesState(projectId);
  const open = data.error === null && !data.isLoading ? buildList(data.pendientes, saved).active.length : null;

  return (
    <li className="gw-gest__link">
      <div>
        <span className="gw-gest__link-title">Consultas abiertas al mandante</span>
        <span className="gw-muted">
          {data.isLoading
            ? 'Revisando las hojas.'
            : open === null
              ? 'No se pudieron leer los pendientes.'
              : open === 0
                ? 'No hay consultas abiertas.'
                : `${plural(open, 'consulta abierta', 'consultas abiertas')} para el plazo de consultas.`}
        </span>
      </div>
      <Link to={paths.pendientes(projectId)} className="gw-btn gw-btn--sm gw-btn--text">
        Ver pendientes
        <ArrowRight aria-hidden="true" />
      </Link>
    </li>
  );
}
