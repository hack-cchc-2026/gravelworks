import { TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import type { Alerta } from './alertas';

const VISIBLE = 5;

/** What needs attention, above the views. Nothing is drawn when everything is in order. */
export function AlertasPanel({ alertas }: { alertas: readonly Alerta[] }) {
  const [all, setAll] = useState(false);
  if (alertas.length === 0) return null;
  const shown = all ? alertas : alertas.slice(0, VISIBLE);
  const hidden = alertas.length - shown.length;
  const danger = alertas.some((alerta) => alerta.tone === 'danger');

  return (
    <section className={danger ? 'gw-alert gw-gest__alerts is-danger' : 'gw-alert gw-alert--warning gw-gest__alerts'} aria-label="Alertas">
      <TriangleAlert aria-hidden="true" />
      <ul className="gw-gest__alert-list">
        {shown.map((alerta) => (
          <li key={alerta.id} className={alerta.tone === 'danger' ? 'is-danger' : 'is-warning'}>
            {alerta.text}
          </li>
        ))}
      </ul>
      {(hidden > 0 || all) && alertas.length > VISIBLE && (
        <button type="button" className="gw-btn gw-btn--sm" aria-expanded={all} onClick={() => setAll((value) => !value)}>
          {all ? 'Ver menos' : `Ver todas (${alertas.length})`}
        </button>
      )}
    </section>
  );
}
