import { Users } from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { errorMessage } from '../api';
import { paths } from '../app/paths';
import { plural } from '../lib/format';
import { formatDayShort, relativeDay, type Day } from '../resumen/days';
import { ESTADO_LABEL, getGestionBridge, type GestionWriter } from '../resumen/sources/gestion';
import { CarteraTabs } from './CarteraTabs';
import { buildTeam, personKey, type PersonLoad, type TeamSource, type TeamTask } from './team';
import { useCarteraRows } from './useCarteraRows';
import './cartera.css';

/** Tasks shown for each person before «Ver todas». */
export const TASKS_SHOWN = 5;

/**
 * The tasks of every project by person: how many are late and which are the nearest. «Mis tareas» keeps only the person
 * chosen in this browser (there is no login). The quick actions (deliver, reassign) show only when Gestión is in the app.
 */
export function TeamScreen() {
  const { projects, cartera, rows, today, refresh } = useCarteraRows();
  const [mine, setMine] = useState(false);
  const meId = useId();
  const writer = getGestionBridge().writer;

  const sources: TeamSource[] = rows.flatMap((row) => (row.figures.gestion ? [{ projectId: row.project.id, projectName: row.project.name, gestion: row.figures.gestion }] : []));
  const team = buildTeam(sources, today);
  const me = cartera.me;
  const meKey = me === null ? null : personKey(me);
  const people = mine && meKey !== null ? team.people.filter((person) => person.key === meKey) : team.people;
  const unassigned = mine ? [] : team.unassigned;
  const hasTeam = sources.length > 0 && (team.people.length > 0 || team.unassigned.length > 0);

  return (
    <div className="gw-page">
      <div className="gw-page__head">
        <h1>Proyectos</h1>
      </div>
      <CarteraTabs showEquipo={hasTeam} />

      {projects.isError && (
        <div className="gw-alert" role="alert">
          <span>{errorMessage(projects.error)}</span>
          <button type="button" className="gw-btn" onClick={() => void projects.refetch()}>
            Reintentar
          </button>
        </div>
      )}

      {projects.isPending && <div className="gw-card gw-list" aria-busy="true" aria-label="Cargando el equipo" />}

      {projects.isSuccess && !hasTeam && (
        <div className="gw-card gw-empty">
          <Users aria-hidden="true" />
          <div>
            <h2>Todavía no hay equipo</h2>
            <p className="gw-muted">Cuando un proyecto tenga personas y tareas en Gestión, aquí ves lo que tiene cada una.</p>
          </div>
          <Link to={paths.projects()} className="gw-btn">
            Ver proyectos
          </Link>
        </div>
      )}

      {projects.isSuccess && hasTeam && (
        <div className="gw-equipo">
          <div className="gw-equipo__controls">
            <div className="gw-field">
              <label className="gw-label" htmlFor={meId}>
                Yo soy
              </label>
              <select
                id={meId}
                className="gw-select"
                value={me !== null && team.people.some((person) => person.key === meKey) ? (me as string) : ''}
                onChange={(event) => {
                  cartera.setMe(event.target.value === '' ? null : event.target.value);
                  if (event.target.value === '') setMine(false);
                }}
              >
                <option value="">Elige tu nombre</option>
                {team.people.map((person) => (
                  <option key={person.key} value={person.name}>
                    {person.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="gw-segmented" role="group" aria-label="Qué tareas ver">
              <button type="button" aria-pressed={!mine} onClick={() => setMine(false)}>
                Todas
              </button>
              <button type="button" aria-pressed={mine} disabled={meKey === null} title={meKey === null ? 'Elige tu nombre para ver solo tus tareas' : undefined} onClick={() => setMine(true)}>
                Mis tareas
              </button>
            </div>
          </div>

          <div className="gw-equipo__people">
            {people.map((person) => (
              <PersonCard key={person.key} person={person} today={today} writer={writer} onChanged={refresh} showAll={mine} />
            ))}
            {unassigned.length > 0 && (
              <PersonCard
                person={{ key: 'sin-responsable', name: 'Sin responsable', tasks: unassigned, delivered: 0, overdue: unassigned.filter((task) => task.overdue).length }}
                today={today}
                writer={writer}
                onChanged={refresh}
                showAll={false}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function PersonCard({ person, today, writer, onChanged, showAll }: { person: PersonLoad; today: Day; writer: GestionWriter | null; onChanged: () => void; showAll: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const visible = showAll || expanded ? person.tasks : person.tasks.slice(0, TASKS_SHOWN);
  return (
    <section className="gw-card gw-card--pad gw-equipo__person" aria-label={person.name}>
      <div className="gw-equipo__head">
        <h2>{person.name}</h2>
        <div className="gw-equipo__counts">
          <span className="gw-badge">{plural(person.tasks.length, 'tarea abierta', 'tareas abiertas')}</span>
          {person.overdue > 0 && <span className="gw-badge gw-badge--danger">{plural(person.overdue, 'vencida', 'vencidas')}</span>}
          {person.delivered > 0 && <span className="gw-badge gw-badge--success">{plural(person.delivered, 'entregada', 'entregadas')}</span>}
        </div>
      </div>
      {person.tasks.length === 0 ? (
        <p className="gw-muted">No tiene tareas abiertas.</p>
      ) : (
        <ul className="gw-resumen__rows" aria-label={`Tareas de ${person.name}`}>
          {visible.map((task) => (
            <TaskRow key={`${task.projectId}:${task.tarea.id}`} task={task} today={today} writer={writer} onChanged={onChanged} />
          ))}
        </ul>
      )}
      {!showAll && person.tasks.length > TASKS_SHOWN && (
        <button type="button" className="gw-btn gw-btn--text gw-btn--sm" onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Ver menos' : `Ver las ${person.tasks.length} tareas`}
        </button>
      )}
    </section>
  );
}

function TaskRow({ task, today, writer, onChanged }: { task: TeamTask; today: Day; writer: GestionWriter | null; onChanged: () => void }) {
  const { tarea } = task;
  const [delivering, setDelivering] = useState(false);
  const [delivery, setDelivery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const id = useId();

  function deliver() {
    if (!writer) return;
    if (delivery.trim() === '') {
      setError('Escribe el documento o el enlace que entregaron.');
      return;
    }
    if (!writer.deliver(task.projectId, tarea.id, delivery.trim())) {
      setError('No se pudo marcar como entregada.');
      return;
    }
    setDelivering(false);
    setDelivery('');
    setError(null);
    onChanged();
  }

  return (
    <li className="gw-task">
      <div className="gw-task__main">
        <span className="gw-resumen__when">
          {tarea.fecha !== null ? (
            <>
              <span className="gw-num">{formatDayShort(tarea.fecha)}</span>
              <span className="gw-muted">{relativeDay(today, tarea.fecha)}</span>
            </>
          ) : (
            <span className="gw-muted">Sin fecha</span>
          )}
        </span>
        <span className="gw-task__what">
          <span className="gw-truncate">{tarea.titulo || 'Tarea sin título'}</span>
          <Link to={paths.resumen(task.projectId)} className="gw-muted gw-truncate">
            {task.projectName}
          </Link>
        </span>
        {task.overdue && <span className="gw-badge gw-badge--danger">Vencida</span>}
        <span className="gw-badge">{ESTADO_LABEL[tarea.estado] ?? tarea.estado}</span>
      </div>
      {writer && (
        <div className="gw-task__actions">
          <label className="gw-sr-only" htmlFor={`${id}-who`}>
            Reasignar {tarea.titulo}
          </label>
          <select
            id={`${id}-who`}
            className="gw-select"
            value={tarea.responsableId ?? ''}
            onChange={(event) => {
              if (writer.reassign(task.projectId, tarea.id, event.target.value === '' ? null : event.target.value)) onChanged();
            }}
          >
            <option value="">Sin responsable</option>
            {task.equipo.map((persona) => (
              <option key={persona.id} value={persona.id}>
                {persona.nombre}
              </option>
            ))}
          </select>
          {!delivering && (
            <button type="button" className="gw-btn gw-btn--sm" onClick={() => setDelivering(true)}>
              Marcar entregada
            </button>
          )}
        </div>
      )}
      {writer && delivering && (
        <form
          className="gw-task__actions"
          aria-label={`Entregar ${tarea.titulo}`}
          onSubmit={(event) => {
            event.preventDefault();
            deliver();
          }}
        >
          <label className="gw-sr-only" htmlFor={`${id}-doc`}>
            Documento o enlace entregado
          </label>
          <input
            id={`${id}-doc`}
            className="gw-input gw-input--sm"
            placeholder="Documento o enlace entregado"
            value={delivery}
            aria-invalid={error !== null}
            onChange={(event) => setDelivery(event.target.value)}
            autoFocus
            autoComplete="off"
          />
          <button type="submit" className="gw-btn gw-btn--sm gw-btn--primary">
            Guardar
          </button>
          <button type="button" className="gw-btn gw-btn--sm gw-btn--text" onClick={() => { setDelivering(false); setError(null); }}>
            Cancelar
          </button>
          {error && (
            <p className="gw-field-error" role="alert">
              {error}
            </p>
          )}
        </form>
      )}
    </li>
  );
}
