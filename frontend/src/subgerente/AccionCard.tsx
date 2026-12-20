import { CalendarClock, Clock, Copy, ExternalLink, Mail, OctagonAlert, ShieldAlert, ShieldCheck, TriangleAlert } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ConfirmPrompt } from '../cotizaciones/ConfirmAction';
import { Modal } from '../gestion/Modal';
import { diffDays, formatDay, relativeDay, type Day } from '../gestion/dates';
import { clp } from './borradores';
import { describirEjecucion } from './describir';
import type { Edicion } from './ejecutar';
import { PRIORIDAD_LABEL } from './prioridad';
import { AREA_LABEL, type Accion, type Prioridad } from './types';

const PRIORIDAD_ICONO: Record<Prioridad, ReactNode> = {
  1: <OctagonAlert aria-hidden="true" />,
  2: <TriangleAlert aria-hidden="true" />,
  3: <Clock aria-hidden="true" />,
};

/** La prioridad lleva ícono y texto, nunca solo color. */
export function PrioridadTag({ prioridad }: { prioridad: Prioridad }) {
  return (
    <span className={`gw-sub-prio gw-sub-prio--${prioridad}`}>
      {PRIORIDAD_ICONO[prioridad]}
      {PRIORIDAD_LABEL[prioridad]}
    </span>
  );
}

export function RiesgoTag({ riesgo }: { riesgo: Accion['riesgo'] }) {
  return riesgo === 'alto' ? (
    <span className="gw-sub-riesgo gw-sub-riesgo--alto">
      <ShieldAlert aria-hidden="true" />
      Riesgo alto: espera tu aprobación
    </span>
  ) : (
    <span className="gw-sub-riesgo">
      <ShieldCheck aria-hidden="true" />
      Riesgo bajo
    </span>
  );
}

const ICONO_EJECUCION: Record<Accion['ejecutar']['tipo'], ReactNode> = {
  mailto: <Mail aria-hidden="true" />,
  copiar: <Copy aria-hidden="true" />,
  agendar: <CalendarClock aria-hidden="true" />,
  'crear-tarea': <CalendarClock aria-hidden="true" />,
  'crear-consulta': <Mail aria-hidden="true" />,
  link: <ExternalLink aria-hidden="true" />,
};

type Props = {
  accion: Accion;
  hoy: Day;
  /** Si el borrador se muestra abierto al montar. */
  alAprobar(accion: Accion, edicion: Edicion): void;
  alPosponer(accion: Accion): void;
  alDescartar(accion: Accion): void;
};

/** Una acción propuesta: el porqué con su evidencia, el impacto, el plazo, el borrador editable y los tres botones. */
export function AccionCard({ accion, hoy, alAprobar, alPosponer, alDescartar }: Props) {
  const borradorId = useId();
  const asuntoId = useId();
  const [asunto, setAsunto] = useState(accion.borrador?.asunto ?? '');
  const [cuerpo, setCuerpo] = useState(accion.borrador?.cuerpo ?? '');
  const [confirmando, setConfirmando] = useState<'aprobar' | 'descartar' | null>(null);
  const [editando, setEditando] = useState(false);
  const { mensaje } = describirEjecucion(accion);
  const dias = accion.vence ? diffDays(hoy, accion.vence) : null;

  const esPlan = accion.borrador?.tipo === 'tarea' && accion.ejecutar.tipo !== 'mailto';
  const edicion = (): Edicion => (accion.borrador ? { asunto, cuerpo } : {});
  const aprobar = () => {
    setConfirmando(null);
    alAprobar(accion, edicion());
  };

  return (
    <article className={`gw-card gw-card--pad gw-sub-card gw-sub-card--p${accion.prioridad}`} aria-label={accion.titulo}>
      <div className="gw-sub-card__tags">
        <PrioridadTag prioridad={accion.prioridad} />
        <span className="gw-sub-tag">{AREA_LABEL[accion.area]}</span>
        <span className="gw-sub-tag">{accion.proyecto.nombre}</span>
        <RiesgoTag riesgo={accion.riesgo} />
      </div>
      <h3 className="gw-sub-card__title">{accion.titulo}</h3>
      <p className="gw-sub-card__why">{accion.porque}</p>
      <dl className="gw-sub-card__facts">
        {accion.impacto?.monto !== undefined && (
          <div>
            <dt>Impacto</dt>
            <dd>{clp(accion.impacto.monto)}</dd>
          </div>
        )}
        {accion.impacto?.dias !== undefined && (
          <div>
            <dt>{dias !== null && dias < 0 ? 'Atraso' : 'Margen'}</dt>
            <dd>{accion.impacto.dias === 1 ? '1 día' : `${accion.impacto.dias} días`}</dd>
          </div>
        )}
        {accion.vence && (
          <div>
            <dt>Plazo</dt>
            <dd>
              {formatDay(accion.vence)} ({relativeDay(hoy, accion.vence)})
            </dd>
          </div>
        )}
        {accion.bloquea && (
          <div>
            <dt>Oferta</dt>
            <dd>Bloquea la oferta si no se resuelve</dd>
          </div>
        )}
      </dl>

      {accion.borrador && (
        <div className="gw-sub-card__draft">
          <Mail aria-hidden="true" />
          <span className="gw-sub-card__draft-text">{asunto || cuerpo.split('\n')[0]}</span>
          <button type="button" className="gw-btn gw-btn--sm" onClick={() => setEditando(true)}>
            {esPlan ? 'Revisar el plan' : 'Revisar el mensaje'}
          </button>
        </div>
      )}

      {accion.borrador && editando && (
        <Modal
          wide
          title={esPlan ? 'Borrador del plan' : 'Borrador del mensaje'}
          onClose={() => setEditando(false)}
          foot={
            <button type="button" className="gw-btn gw-btn--primary" onClick={() => setEditando(false)}>
              Listo
            </button>
          }
        >
          {accion.borrador.asunto !== undefined && (
            <>
              <label className="gw-sub-card__label" htmlFor={asuntoId}>
                Asunto
              </label>
              <input id={asuntoId} className="gw-input" value={asunto} onChange={(event) => setAsunto(event.target.value)} />
            </>
          )}
          <label className="gw-sub-card__label" htmlFor={borradorId}>
            Mensaje
          </label>
          <textarea id={borradorId} className="gw-input gw-sub-card__textarea" value={cuerpo} rows={Math.min(14, Math.max(5, cuerpo.split('\n').length + 1))} onChange={(event) => setCuerpo(event.target.value)} />
        </Modal>
      )}

      {confirmando === 'aprobar' && <ConfirmPrompt tone="primary" dialogLabel={`Confirmar: ${accion.titulo}`} message={mensaje} confirmLabel="Sí, hacerlo" onConfirm={aprobar} onCancel={() => setConfirmando(null)} />}
      {confirmando === 'descartar' && (
        <ConfirmPrompt
          dialogLabel={`Descartar: ${accion.titulo}`}
          message="La saco de tu lista y no te la vuelvo a proponer, salvo que cambie la situación."
          confirmLabel="Sí, descartar"
          onConfirm={() => {
            setConfirmando(null);
            alDescartar(accion);
          }}
          onCancel={() => setConfirmando(null)}
        />
      )}

      {confirmando === null && (
        <div className="gw-sub-card__actions">
          <button type="button" className="gw-btn gw-btn--text" onClick={() => setConfirmando('descartar')}>
            Descartar
          </button>
          {accion.ver && (
            <Link to={accion.ver} className="gw-btn gw-btn--text">
              Ver dónde está
            </Link>
          )}
          <button type="button" className="gw-btn" onClick={() => alPosponer(accion)}>
            Posponer 1 día
          </button>
          <button type="button" className="gw-btn gw-btn--primary" onClick={() => (accion.riesgo === 'alto' ? setConfirmando('aprobar') : aprobar())}>
            {ICONO_EJECUCION[accion.ejecutar.tipo]}
            {accion.riesgo === 'alto' ? 'Aprobar y hacer' : 'Hacer ahora'}
          </button>
        </div>
      )}
    </article>
  );
}
