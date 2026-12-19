import { plural } from '../lib/format';
import type { Day } from './dates';
import { estadoBadgeClass, plazo } from './presentacion';
import { ESTADO_LABEL, type GestionState } from './types';
import { cargaPorPersona } from './vistas';

/** How many tasks each person has and which ones are due. */
export function PersonasView({ state, today }: { state: GestionState; today: Day }) {
  const cargas = cargaPorPersona(state, today);

  if (cargas.length === 0) {
    return (
      <div className="gw-card gw-empty gw-empty--compact">
        <p className="gw-muted">Agrega personas al equipo para ver cuántas tareas tiene cada una.</p>
      </div>
    );
  }

  return (
    <ul className="gw-gest__persons" aria-label="Tareas por persona">
      {cargas.map((carga) => (
        <li key={carga.persona?.id ?? 'sin-responsable'} className="gw-card gw-card--pad gw-gest__person-card">
          <div className="gw-gest__person-head">
            <h3>{carga.persona?.nombre ?? 'Sin responsable'}</h3>
            {carga.persona && <span className="gw-muted">{carga.persona.area}</span>}
            {carga.persona?.responsableEstudio && <span className="gw-badge gw-badge--info">Responsable del estudio</span>}
          </div>

          <p className="gw-gest__person-count">
            <span className="gw-num">{plural(carga.total, 'tarea', 'tareas')}</span>
            <span className="gw-muted">
              {' · '}
              {plural(carga.entregadas, 'entregada', 'entregadas')}
            </span>
            {carga.vencidas > 0 && <span className="gw-badge gw-badge--danger">{plural(carga.vencidas, 'vencida', 'vencidas')}</span>}
            {carga.porVencer > 0 && <span className="gw-badge gw-badge--warning">{plural(carga.porVencer, 'vence pronto', 'vencen pronto')}</span>}
          </p>

          {carga.pendientes.length === 0 ? (
            <p className="gw-muted">{carga.total === 0 ? 'No tiene tareas.' : 'No le queda nada por entregar.'}</p>
          ) : (
            <ul className="gw-gest__person-tasks" aria-label={`Por entregar de ${carga.persona?.nombre ?? 'sin responsable'}`}>
              {carga.pendientes.map((tarea) => {
                const due = plazo(tarea, today);
                return (
                  <li key={tarea.id}>
                    <span className="gw-gest__person-task-title">{tarea.titulo}</span>
                    <span className={due?.tone === 'late' ? 'gw-gest__late' : due?.tone === 'soon' ? 'gw-gest__soon' : 'gw-muted'}>{due ? due.text : 'Sin fecha límite'}</span>
                    <span className={estadoBadgeClass(tarea.estado)}>{ESTADO_LABEL[tarea.estado]}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}
