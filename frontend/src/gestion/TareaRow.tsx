import { Check, ClipboardCopy, Pencil, Trash2 } from 'lucide-react';
import { diffDays, relativeDay, type Day } from './dates';
import { plazo } from './presentacion';
import { ESTADOS, ESTADO_LABEL, type Estado, type Persona, type Tarea } from './types';

export type TareaActions = {
  onEstado: (tarea: Tarea, estado: Estado) => void;
  onCopiar: (tarea: Tarea) => void;
  onEditar: (tarea: Tarea) => void;
  onBorrar: (tarea: Tarea) => void;
  onAceptar: (tarea: Tarea) => void;
};

const isLink = (text: string) => /^https?:\/\/\S+$/i.test(text);

type Props = { tarea: Tarea; persona: Persona | undefined; today: Day; actions: TareaActions; showSobre?: boolean };

/** One task: what is needed, who prepares it, when it expires, and where it stands. */
export function TareaRow({ tarea, persona, today, actions, showSobre = false }: Props) {
  const due = plazo(tarea, today);
  const acuso = tarea.estado === 'acuso' ? diffDays(tarea.estadoDesde, today) : null;

  return (
    <li className={`gw-list__row gw-gest__row is-${tarea.estado}`} data-tarea-id={tarea.id}>
      <div className="gw-gest__row-main">
        <span className="gw-list__title gw-gest__row-title">
          {tarea.titulo}
          {tarea.propuesta && <span className="gw-badge gw-badge--outline">Propuesta</span>}
        </span>
        <span className="gw-muted gw-gest__row-sub">
          {showSobre && `${tarea.sobre} · `}
          {persona ? persona.nombre : 'Sin responsable'}
          {tarea.area !== '' && ` · ${tarea.area}`}
        </span>
        {tarea.estado === 'acuso' && (
          <span className="gw-gest__row-state">
            {acuso !== null && acuso > 0 ? `Acusó recibo ${relativeDay(today, tarea.estadoDesde)}` : 'Acusó recibo hoy'}, falta la entrega.
          </span>
        )}
        {tarea.estado === 'entregada' && (
          <span className="gw-gest__row-state">
            <Check aria-hidden="true" />
            Entregado:{' '}
            {isLink(tarea.entregado) ? (
              <a href={tarea.entregado} target="_blank" rel="noreferrer noopener">
                {tarea.entregado}
              </a>
            ) : (
              tarea.entregado
            )}
          </span>
        )}
        {tarea.nota !== '' && <span className="gw-muted gw-gest__row-note">{tarea.nota}</span>}
      </div>

      <div className="gw-gest__row-date">
        {due ? <span className={due.tone === 'late' ? 'gw-gest__late' : due.tone === 'soon' ? 'gw-gest__soon' : undefined}>{due.text}</span> : <span className="gw-muted">Sin fecha límite</span>}
      </div>

      <select
        className={`gw-select gw-input--sm gw-gest__estado is-${tarea.estado}`}
        aria-label={`Estado de ${tarea.titulo}`}
        value={tarea.estado}
        onChange={(event) => actions.onEstado(tarea, event.target.value as Estado)}
      >
        {ESTADOS.map((estado) => (
          <option key={estado} value={estado}>
            {ESTADO_LABEL[estado]}
          </option>
        ))}
      </select>

      <div className="gw-gest__row-actions">
        {tarea.propuesta && (
          <button type="button" className="gw-btn gw-btn--sm" aria-label={`Aceptar ${tarea.titulo}`} onClick={() => actions.onAceptar(tarea)}>
            Aceptar
          </button>
        )}
        {tarea.estado !== 'entregada' && (
          <button type="button" className="gw-btn gw-btn--sm gw-btn--text" aria-label={`Copiar solicitud de ${tarea.titulo}`} onClick={() => actions.onCopiar(tarea)}>
            <ClipboardCopy aria-hidden="true" />
            Copiar solicitud
          </button>
        )}
        <button type="button" className="gw-icon-btn gw-icon-btn--sm" aria-label={`Editar ${tarea.titulo}`} title="Editar" onClick={() => actions.onEditar(tarea)}>
          <Pencil aria-hidden="true" />
        </button>
        <button type="button" className="gw-icon-btn gw-icon-btn--sm" aria-label={`Borrar ${tarea.titulo}`} title="Borrar" onClick={() => actions.onBorrar(tarea)}>
          <Trash2 aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}
