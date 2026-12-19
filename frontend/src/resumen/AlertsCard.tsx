import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Alert } from './alerts';

/**
 * What needs attention, one line per kind, each leading to the tab where it is solved. With no alerts it says so.
 * `full` takes the whole row, for when two columns would leave the rest of it empty.
 */
export function AlertsCard({ alerts, full = false }: { alerts: readonly Alert[]; full?: boolean }) {
  return (
    <section className={`gw-card gw-card--pad gw-resumen__card gw-resumen__card--${full ? 'full' : 'wide'}`} aria-label="Alertas">
      <div className="gw-resumen__head">
        <h2>Alertas</h2>
      </div>
      {alerts.length === 0 ? (
        <p className="gw-muted">No hay alertas abiertas.</p>
      ) : (
        <ul className="gw-resumen__rows">
          {alerts.map((alert) => (
            <li key={alert.kind}>
              <Link to={alert.to} className="gw-resumen__row">
                <span className={alert.tone === 'danger' ? 'gw-badge gw-badge--danger gw-badge--dot' : 'gw-badge gw-badge--warning gw-badge--dot'}>{alert.count}</span>
                <span className="gw-resumen__what">
                  <span className="gw-truncate">{alert.text}</span>
                </span>
                <ChevronRight aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
