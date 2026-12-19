import { ChevronLeft, ChevronRight, Pencil } from 'lucide-react';
import type { Day } from '../gestion/dates';
import { plazo } from '../gestion/presentacion';
import type { TareaActions } from '../gestion/TareaRow';
import { ESTADO_LABEL, type Persona, type Tarea } from '../gestion/types';
import { ClampText } from '../ui/ClampText';
import { columnasKanban, estadoVecino } from './kanban';
import './tablero.css';

type Props = {
  tareas: readonly Tarea[];
  equipo: readonly Persona[];
  today: Day;
  /** Moving a card to «Entregada» goes through the same step as in the list: it asks for the document. */
  actions: Pick<TareaActions, 'onEstado' | 'onEditar'>;
};

/** The tasks of the project in a column per state. A card moves one column at a time with its buttons. */
export function KanbanView({ tareas, equipo, today, actions }: Props) {
  const columnas = columnasKanban(tareas);
  return (
    <div className="gw-kanban" role="region" aria-label="Tablero por estado" tabIndex={0}>
      {columnas.map((columna) => (
        <section key={columna.estado} className={`gw-kanban__col is-${columna.estado}`} aria-labelledby={`gw-kb-${columna.estado}`}>
          <h3 id={`gw-kb-${columna.estado}`} className="gw-kanban__title">
            {columna.label} <span className="gw-muted gw-num">{columna.tareas.length}</span>
          </h3>
          {columna.tareas.length === 0 ? (
            <p className="gw-muted gw-kanban__empty">Sin tareas</p>
          ) : (
            <ul className="gw-kanban__cards" aria-label={`Tareas: ${columna.label}`}>
              {columna.tareas.map((tarea) => {
                const antes = estadoVecino(tarea.estado, -1);
                const despues = estadoVecino(tarea.estado, 1);
                const titulo = tarea.titulo.trim() || 'Tarea sin título';
                const persona = equipo.find((item) => item.id === tarea.responsableId);
                const due = plazo(tarea, today);
                return (
                  <li key={tarea.id} className="gw-card gw-kanban__card" data-tarea-id={tarea.id}>
                    <ClampText text={titulo} className="gw-kanban__card-title" />
                    <span className="gw-muted gw-kanban__card-sub">{persona ? persona.nombre : 'Sin responsable'}</span>
                    {due && <span className={due.tone === 'late' ? 'gw-gest__late' : due.tone === 'soon' ? 'gw-gest__soon' : 'gw-muted'}>{due.text}</span>}
                    <div className="gw-kanban__card-actions">
                      <button
                        type="button"
                        className="gw-icon-btn gw-icon-btn--sm"
                        disabled={antes === null}
                        aria-label={antes === null ? `${titulo}: ya está en la primera columna` : `Mover «${titulo}» a ${ESTADO_LABEL[antes]}`}
                        onClick={() => antes !== null && actions.onEstado(tarea, antes)}
                      >
                        <ChevronLeft aria-hidden="true" />
                      </button>
                      <button type="button" className="gw-icon-btn gw-icon-btn--sm" aria-label={`Editar «${titulo}»`} onClick={() => actions.onEditar(tarea)}>
                        <Pencil aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="gw-icon-btn gw-icon-btn--sm"
                        disabled={despues === null}
                        aria-label={despues === null ? `${titulo}: ya está en la última columna` : `Mover «${titulo}» a ${ESTADO_LABEL[despues]}`}
                        onClick={() => despues !== null && actions.onEstado(tarea, despues)}
                      >
                        <ChevronRight aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
