import { ListChecks } from 'lucide-react';
import { plural } from '../lib/format';
import type { Day } from './dates';
import { TareaRow, type TareaActions } from './TareaRow';
import type { GestionState } from './types';
import { agruparPorSobre, filtrar, SIN_FILTRO, SIN_RESPONSABLE, type Filtro } from './vistas';

type Props = {
  state: GestionState;
  today: Day;
  areas: readonly string[];
  filtro: Filtro;
  onFiltro: (filtro: Filtro) => void;
  actions: TareaActions;
};

/** The tasks grouped by envelope, with a filter by area and by responsable. */
export function ListaView({ state, today, areas, filtro, onFiltro, actions }: Props) {
  const visibles = filtrar(state.tareas, filtro);
  const grupos = agruparPorSobre(visibles);
  const filtrando = filtro.area !== '' || filtro.responsable !== '';

  return (
    <div className="gw-gest__view">
      <div className="gw-gest__filters gw-filters" role="group" aria-label="Filtros de tareas">
        <div className="gw-field">
          <label className="gw-label" htmlFor="gw-gest-filtro-area">
            Área
          </label>
          <select id="gw-gest-filtro-area" className="gw-select gw-input--sm" value={filtro.area} onChange={(event) => onFiltro({ ...filtro, area: event.target.value })}>
            <option value="">Todas las áreas</option>
            {areas.map((area) => (
              <option key={area} value={area}>
                {area}
              </option>
            ))}
          </select>
        </div>
        <div className="gw-field">
          <label className="gw-label" htmlFor="gw-gest-filtro-responsable">
            Responsable
          </label>
          <select
            id="gw-gest-filtro-responsable"
            className="gw-select gw-input--sm"
            value={filtro.responsable}
            onChange={(event) => onFiltro({ ...filtro, responsable: event.target.value })}
          >
            <option value="">Todos</option>
            {state.equipo.map((persona) => (
              <option key={persona.id} value={persona.id}>
                {persona.nombre}
              </option>
            ))}
            <option value={SIN_RESPONSABLE}>Sin responsable</option>
          </select>
        </div>
        {filtrando && (
          <button type="button" className="gw-btn gw-btn--sm gw-btn--text gw-gest__filters-clear" onClick={() => onFiltro(SIN_FILTRO)}>
            Quitar filtros
          </button>
        )}
      </div>

      {grupos.length === 0 && (
        <div className="gw-card gw-empty gw-empty--compact">
          <ListChecks aria-hidden="true" />
          <p className="gw-muted">Ninguna tarea cumple el filtro.</p>
        </div>
      )}

      {grupos.map((grupo) => (
        <section key={grupo.sobre} className="gw-gest__group" aria-labelledby={`gw-gest-sobre-${grupo.sobre}`}>
          <h3 id={`gw-gest-sobre-${grupo.sobre}`} className="gw-gest__group-title">
            {grupo.sobre} <span className="gw-muted gw-num">{plural(grupo.tareas.length, 'tarea', 'tareas')}</span>
          </h3>
          <ul className="gw-card gw-list" aria-label={`Tareas del sobre ${grupo.sobre}`}>
            {grupo.tareas.map((tarea) => (
              <TareaRow key={tarea.id} tarea={tarea} persona={state.equipo.find((persona) => persona.id === tarea.responsableId)} today={today} actions={actions} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
