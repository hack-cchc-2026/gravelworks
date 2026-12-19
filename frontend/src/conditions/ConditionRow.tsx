import { Pencil, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { errorMessage } from '../api';
import type { Condition, Measurement, QuantitySpec } from '../api/types';
import { MAX_QUANTITIES, qkey } from '../domain/quantityMatrix';
import { CambioPorAclaracion } from '../pendientes/aclaraciones/CambioPorAclaracion';
import { formatQuantity, measurementReasonText, NOT_MEASURED } from '../lib/quantities';
import { KIND_LABEL, quantityLabel, readableOn } from './catalog';
import { KindIcon } from './KindIcon';
import { useDeleteCondition } from './queries';

/** Where the quantities of the open sheet stand. */
export type MeasurementsStatus = 'loading' | 'ready' | 'error';

type Chip = { key: string; text: string; title: string; loading: boolean };

/**
 * One quantity of the condition on the open sheet, exactly as the backend
 * returned it. Not measured is «—» with the reason; it is never a number.
 */
function chipOf(spec: QuantitySpec, measurement: Measurement | undefined, status: MeasurementsStatus, index: number): Chip {
  const label = quantityLabel(spec.type);
  const key = `${index}-${qkey(spec)}`;
  if (status === 'loading') return { key, text: '…', title: `${label}: cargando`, loading: true };

  let reason: string | null = null;
  if (status === 'error') reason = 'No se pudo cargar';
  else if (!measurement) reason = 'Sin medición en esta hoja';
  else if (measurement.value === null) reason = measurementReasonText(measurement.reason);

  const text = reason === null && measurement ? formatQuantity(measurement.value, spec.uom) : NOT_MEASURED;
  return { key, text, title: `${label}: ${reason ?? text}`, loading: false };
}

type Props = {
  projectId: string;
  pageId: string;
  condition: Condition;
  /** Measurements of this condition on the open sheet, by qkey. */
  measurements: ReadonlyMap<string, Measurement> | undefined;
  measurementsStatus: MeasurementsStatus;
  active: boolean;
  onActivate: () => void;
  onEdit: () => void;
  /** The person confirmed the delete; the panel decides where focus goes once the row is gone. */
  onDeleteStart: () => void;
  onDeleteFailed: () => void;
};

export function ConditionRow({
  projectId,
  pageId,
  condition,
  measurements,
  measurementsStatus,
  active,
  onActivate,
  onEdit,
  onDeleteStart,
  onDeleteFailed,
}: Props) {
  const remove = useDeleteCondition(projectId, pageId);
  const [confirming, setConfirming] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const deleteRef = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);
  const questionId = useId();

  // Focus follows the confirmation: into it when it opens, back to the action when it is cancelled.
  useEffect(() => {
    if (confirming) cancelRef.current?.focus();
    else if (wasConfirming.current) deleteRef.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);

  // Deleted, but the list could not be asked again: the row is gone either way.
  if (remove.isSuccess) return null;

  if (remove.isPending) {
    return (
      <li className="gw-cond-row gw-cond-row--busy" data-condition-id={condition.id}>
        <div role="status" aria-busy="true">
          Borrando «{condition.name}»
        </div>
      </li>
    );
  }

  if (confirming) {
    return (
      <li className="gw-cond-row gw-cond-row--confirm" data-condition-id={condition.id}>
        <div
          role="alertdialog"
          aria-label="Borrar partida"
          aria-describedby={questionId}
          className="gw-cond-confirm"
          onKeyDown={(event) => {
            if (event.key === 'Escape') setConfirming(false);
          }}
        >
          <p id={questionId}>
            ¿Borrar «{condition.name}»? También se borran sus mediciones en todas las hojas. No se puede deshacer.
          </p>
          <div className="gw-cond-confirm__actions">
            <button ref={cancelRef} type="button" className="gw-btn" onClick={() => setConfirming(false)}>
              Cancelar
            </button>
            <button
              type="button"
              className="gw-btn gw-cond-btn-danger"
              onClick={() => {
                setConfirming(false);
                onDeleteStart();
                remove.mutate(condition.id, { onError: onDeleteFailed });
              }}
            >
              Borrar partida
            </button>
          </div>
        </div>
      </li>
    );
  }

  const chips = condition.quantities
    .slice(0, MAX_QUANTITIES)
    .map((spec, index) => chipOf(spec, measurements?.get(qkey(spec)), measurementsStatus, index));
  // Spelled out, so a screen reader hears the kind, the name and each quantity with its reason.
  const accessibleName = [`${KIND_LABEL[condition.kind]}: ${condition.name}`, ...chips.map((chip) => chip.title)].join('. ');

  return (
    <li className={active ? 'gw-cond-row gw-cond-row--active' : 'gw-cond-row'} data-condition-id={condition.id}>
      <button
        type="button"
        className="gw-cond-row__main"
        data-row-main
        aria-label={accessibleName}
        aria-pressed={active}
        onClick={onActivate}
        onDoubleClick={onEdit}
      >
        <span className="gw-cond-row__line">
          <span className="gw-cond-row__swatch" style={{ background: condition.color, color: readableOn(condition.color) }}>
            <KindIcon kind={condition.kind} />
          </span>
          <span className="gw-cond-row__name">{condition.name}</span>
        </span>
        <span className="gw-cond-row__chips">
          {chips.map((chip) => (
            <span
              key={chip.key}
              className={chip.loading ? 'gw-cond-chip gw-cond-chip--loading' : 'gw-cond-chip gw-num'}
              title={chip.title}
            >
              {chip.text}
            </span>
          ))}
        </span>
      </button>
      <CambioPorAclaracion projectId={projectId} conditionId={condition.id} />
      <div className="gw-cond-row__actions">
        <button
          type="button"
          className="gw-btn gw-btn--ghost gw-cond-iconbtn"
          aria-label={`Editar ${condition.name}`}
          title="Editar"
          data-row-edit
          onClick={onEdit}
        >
          <Pencil aria-hidden="true" />
        </button>
        <button
          ref={deleteRef}
          type="button"
          className="gw-btn gw-btn--ghost gw-cond-iconbtn"
          aria-label={`Borrar ${condition.name}`}
          title="Borrar"
          onClick={() => {
            remove.reset();
            setConfirming(true);
          }}
        >
          <Trash2 aria-hidden="true" />
        </button>
      </div>
      {remove.isError && (
        <div className="gw-alert gw-cond-alert gw-cond-row__error" role="alert">
          No se pudo borrar la partida. {errorMessage(remove.error)}
        </div>
      )}
    </li>
  );
}
