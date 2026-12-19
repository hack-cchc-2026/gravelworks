import { Link } from 'react-router-dom';
import { paths } from '../app/paths';
import type { Day } from '../gestion/dates';
import { estadoBadgeClass, plazo } from '../gestion/presentacion';
import { ESTADO_LABEL } from '../gestion/types';
import { ClampText } from '../ui/ClampText';
import type { Grupo } from './tareas';
import type { TableroTask } from './types';

type Props = {
  grupos: readonly Grupo[];
  today: Day;
  /** Ticks or unticks a task. */
  onToggle: (task: TableroTask) => void;
};

/** The tasks of every project in groups by date: late, today, this week, later and without date. */
export function PorHacer({ grupos, today, onToggle }: Props) {
  return (
    <div className="gw-por-hacer">
      {grupos.map((grupo) => (
        <section key={grupo.id} className={`gw-por-hacer__group is-${grupo.id}`} aria-labelledby={`gw-ph-${grupo.id}`}>
          <h3 id={`gw-ph-${grupo.id}`} className="gw-por-hacer__title">
            {grupo.label} <span className="gw-muted gw-num">{grupo.tasks.length}</span>
          </h3>
          <ul className="gw-card gw-list" aria-label={`Tareas: ${grupo.label}`}>
            {grupo.tasks.map((task) => (
              <Fila key={task.key} task={task} today={today} onToggle={onToggle} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Fila({ task, today, onToggle }: { task: TableroTask; today: Day; onToggle: (task: TableroTask) => void }) {
  const { tarea } = task;
  const hecha = tarea.estado === 'entregada';
  const due = plazo(tarea, today);
  const titulo = tarea.titulo.trim() || 'Tarea sin título';
  return (
    <li className={`gw-list__row gw-por-hacer__row${hecha ? ' is-done' : ''}`}>
      <label className="gw-por-hacer__check">
        <input type="checkbox" checked={hecha} onChange={() => onToggle(task)} aria-label={`${hecha ? 'Reabrir' : 'Marcar como entregada'}: ${titulo}, ${task.projectName}`} />
      </label>
      <div className="gw-por-hacer__main">
        <Link to={paths.gestionTarea(task.projectId, tarea.id)} className="gw-por-hacer__link">
          <ClampText text={titulo} />
        </Link>
        <span className="gw-muted gw-por-hacer__sub">
          {task.projectName}
          {` · ${task.responsable ?? 'Sin responsable'}`}
        </span>
      </div>
      <div className="gw-por-hacer__date">
        {due ? <span className={due.tone === 'late' ? 'gw-gest__late' : due.tone === 'soon' ? 'gw-gest__soon' : undefined}>{due.text}</span> : <span className="gw-muted">Sin fecha límite</span>}
      </div>
      <span className={estadoBadgeClass(tarea.estado)}>{ESTADO_LABEL[tarea.estado]}</span>
    </li>
  );
}
