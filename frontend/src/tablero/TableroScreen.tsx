import { CalendarDays, Flag, ListChecks, TriangleAlert, Sun, CalendarRange } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { errorMessage } from '../api';
import { useProjects } from '../api/queries';
import { useCartera } from '../cartera/store';
import { personKey } from '../cartera/team';
import { todayDay } from '../gestion/dates';
import { EntregaDialog } from '../gestion/Forms';
import { ESTADOS, ESTADO_LABEL, type Estado } from '../gestion/types';
import '../gestion/gestion.css';
import { plural } from '../lib/format';
import { AgregarTarea } from './AgregarTarea';
import { Calendario } from './Calendario';
import { eventosDe } from './eventos';
import { cambiarGestion, marcarEnGestion } from './fuentes';
import { reabrirTarea } from './hecha';
import { PorHacer } from './PorHacer';
import { agruparTareas, cifrasDe, filtrarPorEstado, filtrarTareas, personasDe, SIN_FILTRO, tareasDe } from './tareas';
import { SIN_RESPONSABLE, type Filtro, type TableroTask } from './types';
import { useSnapshots } from './useSnapshots';
import './tablero.css';

type Vista = 'por-hacer' | 'calendario';

const VISTAS: { id: Vista; label: string; icon: ReactNode }[] = [
  { id: 'por-hacer', label: 'Por hacer', icon: <ListChecks aria-hidden="true" /> },
  { id: 'calendario', label: 'Calendario', icon: <CalendarDays aria-hidden="true" /> },
];

type Notice = { text: string; undo?: { task: TableroTask; estado: Estado } };

/**
 * The board of the team across every project: the tasks that are due, in groups by date, and a calendar with the dates
 * of Gestión, Entregables and Cotizaciones. Everything is read from what each module saved in the browser.
 */
export function TableroScreen() {
  const projects = useProjects();
  const refs = projects.data?.map((project) => ({ id: project.id, name: project.name }));
  const snapshots = useSnapshots(refs);
  const cartera = useCartera();
  const me = cartera.me;
  const [params, setParams] = useSearchParams();
  const vista: Vista = params.get('vista') === 'calendario' ? 'calendario' : 'por-hacer';
  const [filtro, setFiltro] = useState<Filtro>({ ...SIN_FILTRO, mias: me !== null });
  const [notice, setNotice] = useState<Notice | null>(null);
  const [entrega, setEntrega] = useState<TableroTask | null>(null);
  const meId = useId();

  const today = todayDay();
  const personas = personasDe(snapshots);
  const soy = me === null ? null : personKey(me);
  // The name stays in the list even if no project has that person any more, so the select shows who it is.
  const yoOpciones = me !== null && !personas.some((persona) => persona.key === soy) ? [...personas, { key: soy ?? '', nombre: me }] : personas;

  const todas = tareasDe(snapshots);
  const delFiltro = filtrarTareas(todas, filtro, me);
  const snapshotsDelFiltro = filtro.projectId === '' ? snapshots : snapshots.filter((snapshot) => snapshot.project.id === filtro.projectId);
  const cifras = cifrasDe(delFiltro, snapshotsDelFiltro, today);
  const grupos = agruparTareas(filtrarPorEstado(delFiltro, filtro.estado), today);
  const eventos = eventosDe(snapshots, filtro, me);
  const faltaYo = filtro.mias && me === null;

  const cambiar = (patch: Partial<Filtro>) => setFiltro((current) => ({ ...current, ...patch }));
  const elegirVista = (id: Vista) => setParams(id === 'por-hacer' ? {} : { vista: id }, { replace: true });

  function alternar(task: TableroTask) {
    const titulo = task.tarea.titulo.trim() || 'Tarea sin título';
    if (task.tarea.estado === 'entregada') {
      cambiarGestion(task.projectId, (state) => reabrirTarea(state, task.tarea.id, today));
      setNotice({ text: `«${titulo}» volvió a En curso.` });
      return;
    }
    const { kind, anterior } = marcarEnGestion(task.projectId, task.tarea.id, today);
    // The same step as in Gestión: a task is delivered with its document or link, even if it is only a name.
    if (kind === 'necesita-documento') setEntrega(task);
    else if (kind === 'ok' && anterior !== null) setNotice({ text: `«${titulo}» quedó entregada.`, undo: { task, estado: anterior } });
  }

  function entregar(entregado: string) {
    if (!entrega) return;
    const task = entrega;
    const anterior = task.tarea.estado;
    const { kind } = marcarEnGestion(task.projectId, task.tarea.id, today, entregado);
    setEntrega(null);
    if (kind === 'ok') setNotice({ text: `«${task.tarea.titulo.trim()}» quedó entregada.`, undo: { task, estado: anterior } });
  }

  function deshacer(undo: NonNullable<Notice['undo']>) {
    cambiarGestion(undo.task.projectId, (state) => reabrirTarea(state, undo.task.tarea.id, today, undo.estado));
    setNotice({ text: `«${undo.task.tarea.titulo.trim()}» volvió a ${ESTADO_LABEL[undo.estado]}.` });
  }

  const sinProyectos = projects.isSuccess && snapshots.length === 0;
  const sinTareas = todas.length === 0;

  return (
    <div className="gw-page gw-tablero">
      <div className="gw-page__head">
        <h1>Tablero</h1>
      </div>

      {projects.isError && (
        <div className="gw-alert" role="alert">
          <span>{errorMessage(projects.error)}</span>
          <button type="button" className="gw-btn" onClick={() => void projects.refetch()}>
            Reintentar
          </button>
        </div>
      )}
      {projects.isPending && <div className="gw-card gw-list" aria-busy="true" aria-label="Cargando el tablero" />}

      {sinProyectos && (
        <div className="gw-card gw-empty">
          <ListChecks aria-hidden="true" />
          <div>
            <h2>Todavía no hay proyectos</h2>
            <p className="gw-muted">Cuando crees un proyecto, aquí ves sus tareas y sus fechas.</p>
          </div>
        </div>
      )}

      {projects.isSuccess && snapshots.length > 0 && (
        <>
          <ul className="gw-tablero__figures" aria-label="Resumen de tareas y fechas">
            <Cifra icon={<TriangleAlert aria-hidden="true" />} value={cifras.vencidas} label={cifras.vencidas === 1 ? 'Vencida' : 'Vencidas'} tone={cifras.vencidas > 0 ? 'late' : undefined} />
            <Cifra icon={<Sun aria-hidden="true" />} value={cifras.hoy} label="Hoy" />
            <Cifra icon={<CalendarRange aria-hidden="true" />} value={cifras.semana} label="Esta semana" />
            <Cifra icon={<Flag aria-hidden="true" />} value={cifras.cierres} label={cifras.cierres === 1 ? 'Cierre en 14 días' : 'Cierres en 14 días'} />
          </ul>

          <div className="gw-tablero__controls">
            <div className="gw-segmented" role="group" aria-label="Vista del tablero">
              {VISTAS.map((item) => (
                <button key={item.id} type="button" aria-pressed={vista === item.id} onClick={() => elegirVista(item.id)}>
                  {item.icon}
                  {item.label}
                </button>
              ))}
            </div>
            <div className="gw-segmented" role="group" aria-label="Qué tareas ver">
              <button type="button" aria-pressed={filtro.mias} onClick={() => cambiar({ mias: true })}>
                Mías
              </button>
              <button type="button" aria-pressed={!filtro.mias} onClick={() => cambiar({ mias: false })}>
                Todas
              </button>
            </div>
          </div>

          <div className="gw-tablero__filters">
            <div className="gw-field">
              <label className="gw-label" htmlFor={meId}>
                Yo soy
              </label>
              <select id={meId} className="gw-select gw-input--sm" value={me ?? ''} onChange={(event) => cartera.setMe(event.target.value === '' ? null : event.target.value)}>
                <option value="">Elige tu nombre</option>
                {yoOpciones.map((persona) => (
                  <option key={persona.key} value={persona.nombre}>
                    {persona.nombre}
                  </option>
                ))}
              </select>
            </div>
            <div className="gw-field">
              <label className="gw-label" htmlFor={`${meId}-proyecto`}>
                Proyecto
              </label>
              <select id={`${meId}-proyecto`} className="gw-select gw-input--sm" value={filtro.projectId} onChange={(event) => cambiar({ projectId: event.target.value })}>
                <option value="">Todos los proyectos</option>
                {snapshots.map((snapshot) => (
                  <option key={snapshot.project.id} value={snapshot.project.id}>
                    {snapshot.project.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="gw-field">
              <label className="gw-label" htmlFor={`${meId}-persona`}>
                Persona
              </label>
              <select id={`${meId}-persona`} className="gw-select gw-input--sm" value={filtro.persona} onChange={(event) => cambiar({ persona: event.target.value })}>
                <option value="">Todas las personas</option>
                {personas.map((persona) => (
                  <option key={persona.key} value={persona.key}>
                    {persona.nombre}
                  </option>
                ))}
                <option value={SIN_RESPONSABLE}>Sin responsable</option>
              </select>
            </div>
            {vista === 'por-hacer' && (
              <div className="gw-field">
                <label className="gw-label" htmlFor={`${meId}-estado`}>
                  Estado
                </label>
                <select id={`${meId}-estado`} className="gw-select gw-input--sm" value={filtro.estado} onChange={(event) => cambiar({ estado: event.target.value as Filtro['estado'] })}>
                  <option value="abiertas">Abiertas</option>
                  <option value="todas">Todas, con las entregadas</option>
                  {ESTADOS.map((estado) => (
                    <option key={estado} value={estado}>
                      {ESTADO_LABEL[estado]}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {notice && (
            <p role="status" className="gw-gest__notice gw-tablero__notice">
              {notice.text}
              {notice.undo && (
                <button type="button" className="gw-btn gw-btn--sm gw-btn--text" onClick={() => deshacer(notice.undo!)}>
                  Deshacer
                </button>
              )}
            </p>
          )}

          {faltaYo && (
            <div className="gw-alert gw-alert--info" role="status">
              <span>Elige tu nombre en «Yo soy» para ver solo lo tuyo, o cambia a «Todas».</span>
            </div>
          )}

          {vista === 'por-hacer' ? (
            <>
              <AgregarTarea snapshots={snapshots} proyectoInicial={filtro.projectId} me={me} onAdded={(text) => setNotice({ text })} />
              {grupos.length === 0 && !faltaYo && (
                <div className="gw-card gw-empty gw-empty--compact">
                  <ListChecks aria-hidden="true" />
                  <p className="gw-muted">
                    {sinTareas ? 'Todavía no hay tareas en ningún proyecto. Agrega la primera arriba.' : `Ninguna tarea cumple el filtro (${plural(delFiltro.length, 'tarea', 'tareas')} con estos filtros, sin contar el estado).`}
                  </p>
                </div>
              )}
              {!faltaYo && grupos.length > 0 && <PorHacer grupos={grupos} today={today} onToggle={alternar} />}
            </>
          ) : (
            <Calendario events={eventos} today={today} nombre="GravelWorks" />
          )}
        </>
      )}

      {entrega && <EntregaDialog titulo={entrega.tarea.titulo} onClose={() => setEntrega(null)} onConfirm={entregar} />}
    </div>
  );
}

function Cifra({ icon, value, label, tone }: { icon: ReactNode; value: number; label: string; tone?: 'late' }) {
  return (
    <li className={`gw-card gw-tablero__figure${tone ? ` is-${tone}` : ''}`}>
      {icon}
      <span className="gw-num gw-tablero__figure-value">{value}</span>
      <span className="gw-tablero__figure-label">{label}</span>
    </li>
  );
}
