import { Plus } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { personKey } from '../cartera/team';
import { isDay, todayDay } from '../gestion/dates';
import { addTarea, newId } from '../gestion/model';
import { cambiarGestion } from './fuentes';
import type { Snapshot } from './types';

type Props = {
  snapshots: readonly Snapshot[];
  /** The project chosen at the start: the one of the filter, or the first. */
  proyectoInicial: string;
  me: string | null;
  onAdded: (message: string) => void;
};

/** A quick entry: the project, a title and a date. The task is for the person who is «yo» when that project has them. */
export function AgregarTarea({ snapshots, proyectoInicial, me, onAdded }: Props) {
  const id = useId();
  const [projectId, setProjectId] = useState('');
  const [titulo, setTitulo] = useState('');
  const [fecha, setFecha] = useState('');
  const [tried, setTried] = useState(false);
  const elegido = projectId !== '' && snapshots.some((snapshot) => snapshot.project.id === projectId) ? projectId : proyectoInicial !== '' ? proyectoInicial : (snapshots[0]?.project.id ?? '');
  const error = tried && titulo.trim() === '' ? 'Falta el título.' : '';

  function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    const snapshot = snapshots.find((item) => item.project.id === elegido);
    if (!snapshot || titulo.trim() === '') return;
    const persona = me === null ? undefined : snapshot.gestion.equipo.find((item) => personKey(item.nombre) === personKey(me));
    const today = todayDay();
    const nueva = {
      id: newId('tarea'),
      titulo: titulo.trim(),
      sobre: 'Interno' as const,
      area: persona?.area ?? '',
      responsableId: persona?.id ?? null,
      fecha: isDay(fecha) ? fecha : null,
      estado: 'pendiente' as const,
      nota: '',
      entregado: '',
      propuesta: false,
      clave: null,
      estadoDesde: today,
    };
    cambiarGestion(elegido, (state) => addTarea(state, nueva));
    onAdded(`Tarea «${nueva.titulo}» agregada a ${snapshot.project.name}${persona ? ` para ${persona.nombre}` : ', sin responsable'}.`);
    setTitulo('');
    setFecha('');
    setTried(false);
  }

  return (
    <form className="gw-card gw-card--pad gw-add" onSubmit={submit} noValidate aria-label="Agregar tarea">
      <div className="gw-field gw-add__project">
        <label className="gw-label" htmlFor={`${id}-proyecto`}>
          Proyecto
        </label>
        <select id={`${id}-proyecto`} className="gw-select" value={elegido} onChange={(event) => setProjectId(event.target.value)}>
          {snapshots.map((snapshot) => (
            <option key={snapshot.project.id} value={snapshot.project.id}>
              {snapshot.project.name}
            </option>
          ))}
        </select>
      </div>
      <div className="gw-field gw-add__title">
        <label className="gw-label" htmlFor={`${id}-titulo`}>
          Tarea
        </label>
        <input
          id={`${id}-titulo`}
          className={error ? 'gw-input gw-input--error' : 'gw-input'}
          value={titulo}
          placeholder="Qué hay que hacer"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(event) => setTitulo(event.target.value)}
        />
        {error && (
          <p id={`${id}-error`} className="gw-field-error">
            {error}
          </p>
        )}
      </div>
      <div className="gw-field gw-add__date">
        <label className="gw-label" htmlFor={`${id}-fecha`}>
          Fecha límite
        </label>
        <input id={`${id}-fecha`} type="date" className="gw-input" value={fecha} onChange={(event) => setFecha(event.target.value)} />
      </div>
      <button type="submit" className="gw-btn gw-btn--primary gw-add__submit">
        <Plus aria-hidden="true" />
        Agregar tarea
      </button>
    </form>
  );
}
