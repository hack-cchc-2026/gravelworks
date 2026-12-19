import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MODULO_LABEL, type Inconsistencia, type Supuesto } from './types';
import { campoDe } from './escritor';
import { GravedadBadge } from './GravedadBadge';
import type { EstadoSupuesto } from './preguntas';

export function InconsistenciaCard({ item, to }: { item: Inconsistencia; to: string }) {
  return (
    <li className="gw-card gw-rev__item" data-hallazgo-id={item.id}>
      <div className="gw-rev__head">
        <GravedadBadge gravedad={item.gravedad} />
        <span className="gw-badge gw-badge--outline">{MODULO_LABEL[item.origen.modulo]}</span>
        <h3>{item.titulo}</h3>
      </div>
      {/* The detail and where to see it share one line: no row of its own for the link. */}
      <div className="gw-rev__line">
        <p className="gw-rev__detail">{item.detalle}</p>
        <Link to={to} className="gw-btn gw-btn--sm gw-btn--text" aria-label={`Ver el origen de «${item.titulo}»`}>
          Ver en {MODULO_LABEL[item.origen.modulo]}
        </Link>
      </div>
    </li>
  );
}

type SupuestoProps = {
  item: Supuesto;
  estado: EstadoSupuesto;
  to: string;
  pendientesTo: string;
  onAgregar?: () => void;
  onDescartar?: () => void;
  /** Returns the reason it could not be saved, or `null` when it was. */
  onYaLoSe?: (texto: string) => Promise<string | null>;
  onRestaurar?: () => void;
};

const ESTADO_LABEL: Record<EstadoSupuesto, string> = { abierto: 'Sin preguntar', preguntado: 'Ya preguntado', resuelto: 'Resuelto', descartado: 'Descartado' };
const ESTADO_TONE: Record<EstadoSupuesto, string> = { abierto: 'gw-badge--outline', preguntado: 'gw-badge--info', resuelto: 'gw-badge--success', descartado: 'gw-badge' };

export function SupuestoCard({ item, estado, to, pendientesTo, onAgregar, onDescartar, onYaLoSe, onRestaurar }: SupuestoProps) {
  const [modo, setModo] = useState<'descartar' | 'saber' | null>(null);
  const [texto, setTexto] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const fieldId = useId();
  const messageId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const campo = campoDe(item);

  useEffect(() => {
    if (modo === 'descartar') cancelRef.current?.focus();
  }, [modo]);

  const cerrado = estado === 'resuelto' || estado === 'descartado';

  return (
    <li className={cerrado ? 'gw-card gw-rev__item is-resolved' : 'gw-card gw-rev__item'} data-hallazgo-id={item.id}>
      <div className="gw-rev__head">
        <GravedadBadge gravedad={item.gravedad} />
        <span className="gw-badge gw-badge--outline">{MODULO_LABEL[item.origen.modulo]}</span>
        <span className={`gw-badge ${ESTADO_TONE[estado]}`}>{ESTADO_LABEL[estado]}</span>
        <h3>{item.titulo}</h3>
      </div>
      <p className="gw-rev__detail">{item.detalle}</p>
      <div className="gw-rev__question">
        <span className="gw-label">Pregunta para el mandante</span>
        <p>{item.pregunta}</p>
      </div>
      {item.partida && (
        <p className="gw-rev__detail gw-muted">
          Afecta: <strong>{item.partida}</strong>
        </p>
      )}
      {item.impacto && <p className="gw-rev__impact">{item.impacto}</p>}

      {modo === 'descartar' && (
        <div
          role="alertdialog"
          aria-label="Descartar supuesto"
          aria-describedby={messageId}
          className="gw-rev__confirm"
          onKeyDown={(event) => {
            if (event.key === 'Escape') setModo(null);
          }}
        >
          <p id={messageId}>¿Descartar este supuesto? Dejará de contar entre los abiertos; puedes restaurarlo desde Descartados.</p>
          <div className="gw-rev__actions">
            <button ref={cancelRef} type="button" className="gw-btn gw-btn--sm" onClick={() => setModo(null)}>
              Cancelar
            </button>
            <button
              type="button"
              className="gw-btn gw-btn--sm gw-btn--danger-solid"
              onClick={() => {
                setModo(null);
                onDescartar?.();
              }}
            >
              Descartar supuesto
            </button>
          </div>
        </div>
      )}

      {modo === 'saber' && (
        <form
          className="gw-rev__know"
          onSubmit={async (event) => {
            event.preventDefault();
            setGuardando(true);
            const problema = await onYaLoSe?.(texto);
            setGuardando(false);
            if (problema) setError(problema);
            else {
              setModo(null);
              setTexto('');
            }
          }}
        >
          <div className="gw-field">
            <label className="gw-label" htmlFor={fieldId}>
              {campo.label}
            </label>
            <input id={fieldId} className="gw-input" value={texto} placeholder={campo.placeholder} autoFocus onChange={(event) => setTexto(event.target.value)} />
            <span className="gw-muted gw-rev__detail">{campo.destino}</span>
            {error && (
              <span role="alert" className="gw-field-error">
                {error}
              </span>
            )}
          </div>
          <button type="button" className="gw-btn" onClick={() => { setModo(null); setError(null); }}>
            Cancelar
          </button>
          <button type="submit" className="gw-btn gw-btn--primary" disabled={guardando}>
            Guardar dato
          </button>
        </form>
      )}

      {modo === null && (
        <div className="gw-rev__actions">
          <Link to={to} className="gw-btn gw-btn--text" aria-label={`Ver el origen de «${item.titulo}»`}>
            Ver en {MODULO_LABEL[item.origen.modulo]}
          </Link>
          {estado === 'preguntado' && (
            <Link to={pendientesTo} className="gw-btn gw-btn--text">
              Ver en Pendientes
            </Link>
          )}
          {estado === 'descartado' && onRestaurar && (
            <button type="button" className="gw-btn" onClick={onRestaurar}>
              Restaurar
            </button>
          )}
          {estado === 'abierto' && onDescartar && (
            <button type="button" className="gw-btn gw-btn--text" onClick={() => setModo('descartar')}>
              Descartar
            </button>
          )}
          {(estado === 'abierto' || estado === 'preguntado') && onYaLoSe && (
            <button type="button" className="gw-btn" onClick={() => setModo('saber')}>
              Ya lo sé
            </button>
          )}
          {estado === 'abierto' && onAgregar && (
            <button type="button" className="gw-btn gw-btn--primary" onClick={onAgregar}>
              Agregar a preguntas
            </button>
          )}
        </div>
      )}
    </li>
  );
}
