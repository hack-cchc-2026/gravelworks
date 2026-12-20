import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Alert } from './alerts';
import { EmptyState } from '../ui/EmptyState';

/**
 * What needs attention, one line per kind, each leading to the tab where it is solved. With no alerts it says so.
 * The dot gives the severity; the count is already in the text. `full` takes the whole row, for when two columns would
 * leave the rest of it empty.
 */
export function AlertsCard({ alerts, full = false }: { alerts: readonly Alert[]; full?: boolean }) {
  return (
    <section className={`gw-card gw-card--pad gw-resumen__card gw-resumen__card--${full ? 'full' : 'wide'}`} aria-label="Alertas">
      <div className="gw-resumen__head">
        <h2>Alertas</h2>
      </div>
      {alerts.length === 0 ? (
        <EmptyState plain>No hay alertas abiertas.</EmptyState>
      ) : (
        <ul className="gw-resumen__rows">
          {alerts.map((alert) => (
            <li key={alert.kind}>
              <Link to={alert.to} className="gw-resumen__row gw-resumen__row--alert">
                <span className={`gw-resumen__dot gw-resumen__dot--${alert.tone}`} aria-hidden="true" />
                <span className="gw-wrap">{alert.text}</span>
                <ChevronRight aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
