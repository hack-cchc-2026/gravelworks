import { CalendarRange, ChartGantt, List } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { paths } from '../../app/paths';
import { useCotizaciones } from '../../cotizaciones/store';
import { useEntregables } from '../../entregables/store';
import { plural } from '../../lib/format';
import type { Day } from '../dates';
import type { GestionState } from '../types';
import { CronogramaChart } from './CronogramaChart';
import { CronogramaTabla } from './CronogramaTabla';
import { EstadoTexto } from './estadoUi';
import { ESTADOS_CRONO, armarCronograma, type ItemCrono } from './model';
import { rutaDelItem } from './rutas';
import { SIN_RESPONSABLE } from '../vistas';
import './cronograma.css';

type Props = {
  projectId: string;
  state: GestionState;
  today: Day;
  /** Takes the screen to a task of this same tab. */
  onVerTarea: (tareaId: string) => void;
};

const irAFechas = () => {
  const heading = document.getElementById('gw-gest-fechas');
  if (heading === null) return;
  if (typeof heading.scrollIntoView === 'function') heading.scrollIntoView({ block: 'start', behavior: 'smooth' });
  heading.setAttribute('tabindex', '-1');
  heading.focus({ preventScroll: true });
};

/**
 * Everything that expires before the cierre of the tender on one line of time: the key dates and the tasks of Gestión, the
 * deliverables of Entregables and the answer deadlines of Cotizaciones. It reads each module with its own store.
 */
export function CronogramaSection({ projectId, state, today, onVerTarea }: Props) {
  const navigate = useNavigate();
  const filterId = useId();
  const { state: entregables } = useEntregables(projectId);
  const { requests } = useCotizaciones(projectId);
  const [filtro, setFiltro] = useState('');
  const [comoLista, setComoLista] = useState(false);

  // A filter pointing to a person who was removed is as if nobody was chosen.
  const filtroVigente = filtro === '' || filtro === SIN_RESPONSABLE || state.equipo.some((persona) => persona.id === filtro) ? filtro : '';
  const crono = useMemo(
    () => armarCronograma({ fechas: state.fechas, boletas: state.boletas, equipo: state.equipo, tareas: state.tareas, entregables: entregables.items, solicitudes: requests }, today, filtroVigente),
    [state.fechas, state.boletas, state.equipo, state.tareas, entregables.items, requests, today, filtroVigente],
  );

  function abrir(item: ItemCrono) {
    if (item.fuente === 'tarea') return onVerTarea(item.refId);
    if (item.fuente === 'hito') return irAFechas();
    const ruta = rutaDelItem(projectId, item);
    if (ruta !== null) navigate(ruta);
  }

  const sinDatos = state.tareas.length === 0 && entregables.items.length === 0 && requests.length === 0 && crono.vacio;
  const faltan = [
    ...(entregables.items.length === 0 ? [{ texto: 'Todavía no hay entregables', label: 'Cargar en Entregables', to: paths.entregables(projectId) }] : []),
    ...(requests.length === 0 ? [{ texto: 'Todavía no hay solicitudes de cotización', label: 'Crear en Cotizaciones', to: paths.cotizaciones(projectId) }] : []),
  ];

  return (
    <section className="gw-card gw-card--pad gw-gest__card gw-crono" aria-labelledby="gw-crono-title">
      <div className="gw-gest__card-head">
        <h2 id="gw-crono-title">Cronograma</h2>
        {!sinDatos && <span className="gw-muted gw-num">{plural(crono.todos.length, 'elemento', 'elementos')}</span>}
        {!sinDatos && (
          <div className="gw-crono__controls">
            {state.equipo.length > 0 && (
              <div className="gw-crono__filter">
                <label className="gw-label" htmlFor={filterId}>
                  Persona
                </label>
                <select id={filterId} className="gw-select gw-input--sm" value={filtroVigente} onChange={(event) => setFiltro(event.target.value)}>
                  <option value="">Todo el equipo</option>
                  {state.equipo.map((persona) => (
                    <option key={persona.id} value={persona.id}>
                      {persona.nombre}
                    </option>
                  ))}
                  <option value={SIN_RESPONSABLE}>Sin responsable</option>
                </select>
              </div>
            )}
            <button type="button" className="gw-btn gw-btn--sm" onClick={() => setComoLista((value) => !value)}>
              {comoLista ? <ChartGantt aria-hidden="true" /> : <List aria-hidden="true" />}
              {comoLista ? 'Ver cronograma' : 'Ver como lista'}
            </button>
          </div>
        )}
      </div>

      {sinDatos ? (
        <div className="gw-gest__empty gw-crono__empty">
          <CalendarRange aria-hidden="true" />
          <div>
            <h3>Todavía no hay nada que dibujar</h3>
            <p className="gw-muted">El cronograma junta en una línea de tiempo lo que vence antes del cierre. Para verlo, carga:</p>
            <ul className="gw-crono__needs">
              <li>
                Las fechas clave y las tareas, en esta pestaña.{' '}
                <button type="button" className="gw-btn gw-btn--sm gw-btn--text" onClick={irAFechas}>
                  Ver fechas clave
                </button>
              </li>
              <li>
                Los entregables de cada sobre.{' '}
                <Link className="gw-btn gw-btn--sm gw-btn--text" to={paths.entregables(projectId)}>
                  Ir a Entregables
                </Link>
              </li>
              <li>
                Las solicitudes de cotización con su plazo de respuesta.{' '}
                <Link className="gw-btn gw-btn--sm gw-btn--text" to={paths.cotizaciones(projectId)}>
                  Ir a Cotizaciones
                </Link>
              </li>
            </ul>
          </div>
        </div>
      ) : (
        <>
          {!comoLista && (
            <>
              <ul className="gw-crono__legend" aria-label="Estados">
                {ESTADOS_CRONO.map((estado) => (
                  <li key={estado}>
                    <EstadoTexto estado={estado} />
                  </li>
                ))}
                <li className="gw-crono__legend-sep" aria-hidden="true" />
                <li>
                  <span className="gw-crono__key is-rombo" aria-hidden="true" />
                  Fecha clave
                </li>
                <li>
                  <span className="gw-crono__key is-barra" aria-hidden="true" />
                  Tarea abierta, de hoy a su fecha
                </li>
                <li>
                  <span className="gw-crono__key is-punto" aria-hidden="true" />
                  Entregable o cotización
                </li>
              </ul>
              {crono.vacio ? (
                <p className="gw-muted">Con este filtro no hay nada con fecha.</p>
              ) : (
                <CronogramaChart crono={crono} onAbrir={abrir} />
              )}
            </>
          )}

          {(comoLista || crono.sinFecha.length > 0) && (
            <>
              {comoLista && crono.vacio ? <p className="gw-muted">Con este filtro no hay nada.</p> : null}
              {comoLista && !crono.vacio && <CronogramaTabla items={crono.todos} onAbrir={abrir} />}
              {!comoLista && crono.sinFecha.length > 0 && (
                <p className="gw-muted gw-crono__note">
                  {plural(crono.sinFecha.length, 'elemento no tiene fecha', 'elementos no tienen fecha')} y no se dibuja{crono.sinFecha.length === 1 ? '' : 'n'}:{' '}
                  <button type="button" className="gw-btn gw-btn--sm gw-btn--text" onClick={() => setComoLista(true)}>
                    ver la lista
                  </button>
                </p>
              )}
            </>
          )}

          {faltan.length > 0 && (
            <p className="gw-muted gw-crono__note">
              {faltan.map((falta, index) => (
                <span key={falta.to}>
                  {index > 0 && ' '}
                  {falta.texto}.{' '}
                  <Link className="gw-btn gw-btn--sm gw-btn--text" to={falta.to}>
                    {falta.label}
                  </Link>
                </span>
              ))}
            </p>
          )}
        </>
      )}
    </section>
  );
}
