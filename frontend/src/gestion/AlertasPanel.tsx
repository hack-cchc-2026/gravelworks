import { ChevronDown, TriangleAlert } from 'lucide-react';
import type { Alerta } from './alertas';

/**
 * What needs attention, above the views, folded into one line: how many alerts and the first of them. Open, it lists
 * them all. Nothing is drawn when everything is in order.
 */
export function AlertasPanel({ alertas }: { alertas: readonly Alerta[] }) {
  if (alertas.length === 0) return null;
  const danger = alertas.some((alerta) => alerta.tone === 'danger');
  const count = alertas.length === 1 ? '1 alerta' : `${alertas.length} alertas`;

  return (
    <section aria-label="Alertas">
      <details className={danger ? 'gw-alert gw-disclosure gw-gest__alerts' : 'gw-alert gw-alert--warning gw-disclosure gw-gest__alerts'}>
        <summary className="gw-disclosure__summary">
          <TriangleAlert aria-hidden="true" />
          <strong className="gw-disclosure__count">{count}</strong>
          <span className="gw-disclosure__first">{alertas[0].text}</span>
          <ChevronDown className="gw-disclosure__chevron" aria-hidden="true" />
        </summary>
        <ul className="gw-gest__alert-list">
          {alertas.map((alerta) => (
            <li key={alerta.id} className={alerta.tone === 'danger' ? 'is-danger' : 'is-warning'}>
              {alerta.text}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
