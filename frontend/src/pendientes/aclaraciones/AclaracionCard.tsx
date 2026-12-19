import { Check, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { errorMessage } from '../../api';
import type { ConditionPatch } from '../../api/types';
import { paths } from '../../app/paths';
import { DIMENSION_FIELDS } from '../../conditions/catalog';
import type { LengthUnit } from '../../conditions/dimensions';
import { useUpdateCondition } from '../../conditions/queries';
import type { Currency } from '../../itemizado/money';
import { OverflowMenu } from '../../ui/OverflowMenu';
import { snapshotOf, sumCost, type EnlaceEffect } from './effect';
import { EffectTable } from './EffectTable';
import { formatDay, formatDimension, formatSignedMoney, referenceLabel, referenceText } from './format';
import type { Aclaracion, Enlace } from './store';

type BlockProps = {
  projectId: string;
  aclaracion: Aclaracion;
  index: number;
  link: Enlace;
  effect: EnlaceEffect;
  currency: Currency;
  unit: LengthUnit;
  /** The partidas and totals are in: until then there is nothing to compare. */
  ready: boolean;
  onApplied: (index: number, snapshot: ReturnType<typeof snapshotOf>) => void;
};

/** The name a kind of partida gives a column: "Espesor" for the height of an area, "Alto" for the height of a count. */
function columnLabel(kind: 'linear' | 'area' | 'count', column: string): string {
  return DIMENSION_FIELDS[kind].find((field) => field.column === column)?.label ?? column;
}

/** One partida an aclaración affects: what changes, before and after, and the button that applies it. */
function EnlaceBlock({ projectId, aclaracion, index, link, effect, currency, unit, ready, onApplied }: BlockProps) {
  const update = useUpdateCondition(projectId, '');
  const [confirming, setConfirming] = useState(false);
  const askId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);

  // Focus follows the confirmation: into it when it opens, back to the action when it is cancelled.
  useEffect(() => {
    if (confirming) cancelRef.current?.focus();
    else if (wasConfirming.current) openRef.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);

  const { condition } = effect;
  const name = condition?.name ?? link.conditionName;
  const { cambio } = link;
  const label = `${referenceLabel(aclaracion.reference)}, ${name}`;

  function apply() {
    if (cambio.kind !== 'dimension' || !condition) return;
    // The quantities as they are now: once the change is saved the totals already include it.
    const snapshot = snapshotOf(effect, new Date().toISOString());
    const patch: ConditionPatch = { [cambio.column]: cambio.to };
    setConfirming(false);
    update.mutate({ conditionId: condition.id, patch }, { onSuccess: () => onApplied(index, snapshot) });
  }

  let change: string;
  if (cambio.kind === 'dimension') {
    const column = condition ? columnLabel(condition.kind, cambio.column) : 'Dimensión';
    change = `${column}: ${formatDimension(effect.from, unit)} a ${formatDimension(cambio.to, unit)}`;
  } else {
    change = 'Revisar medición';
  }

  return (
    <li className="gw-acl__link" aria-label={label}>
      <div className="gw-acl__link-head">
        <strong className="gw-acl__link-name">{name}</strong>
        {cambio.kind === 'revisar' ? <span className="gw-badge gw-badge--warning">{change}</span> : <span className="gw-acl__change">{change}</span>}
      </div>

      {!condition && <p className="gw-muted">Esta partida ya no existe en el proyecto.</p>}

      {condition && cambio.kind === 'dimension' && (
        <>
          {ready ? (
            <EffectTable rows={effect.effect.rows} currency={currency} label={`Antes y después de ${name}`} />
          ) : (
            <p className="gw-muted" aria-busy="true">
              Calculando el efecto.
            </p>
          )}
          {ready && effect.effect.rows.some((row) => row.diff === null) && (
            <p className="gw-muted gw-acl__small">
              Lo que no se midió antes no se estima: aplica el cambio y revisa las cantidades.
            </p>
          )}
        </>
      )}

      {link.applied ? (
        <p className="gw-acl__applied">
          {cambio.kind === 'dimension' ? (
            <>
              <Link to={paths.aclaracion(projectId, aclaracion.id)}>Cambió por {referenceText(aclaracion.reference)}</Link>
              {' · '}
              {formatDay(link.applied.at.slice(0, 10))}
            </>
          ) : (
            <>Medición revisada el {formatDay(link.applied.at.slice(0, 10))}</>
          )}
        </p>
      ) : confirming ? (
        <div
          role="alertdialog"
          aria-label="Aplicar cambio"
          aria-describedby={askId}
          className="gw-acl__confirm"
          onKeyDown={(event) => {
            if (event.key === 'Escape') setConfirming(false);
          }}
        >
          <p id={askId}>
            ¿Aplicar este cambio a «{name}»? {change}. Sus cantidades se calculan de nuevo.
          </p>
          <div className="gw-acl__actions">
            <button ref={cancelRef} type="button" className="gw-btn" onClick={() => setConfirming(false)}>
              Cancelar
            </button>
            <button type="button" className="gw-btn gw-btn--primary" onClick={apply}>
              Aplicar cambio
            </button>
          </div>
        </div>
      ) : (
        <div className="gw-acl__actions">
          {cambio.kind === 'dimension' ? (
            <button
              ref={openRef}
              type="button"
              className="gw-btn gw-btn--primary"
              disabled={!condition || !ready || update.isPending}
              onClick={() => {
                update.reset();
                setConfirming(true);
              }}
            >
              Aplicar cambio
            </button>
          ) : (
            <OverflowMenu
              label={`Más acciones de ${name}`}
              items={[
                {
                  label: 'Marcar revisada',
                  icon: <Check aria-hidden="true" />,
                  onSelect: () => onApplied(index, { at: new Date().toISOString(), from: null, rows: [] }),
                },
              ]}
            />
          )}
        </div>
      )}

      {update.isError && (
        <div className="gw-alert" role="alert">
          No se pudo aplicar el cambio. {errorMessage(update.error)}
        </div>
      )}
    </li>
  );
}

type CardProps = {
  projectId: string;
  aclaracion: Aclaracion;
  effects: EnlaceEffect[];
  currency: Currency;
  unit: LengthUnit;
  ready: boolean;
  focused: boolean;
  onApplied: (aclaracionId: string, index: number, snapshot: ReturnType<typeof snapshotOf>) => void;
  onDelete: (aclaracionId: string) => void;
};

/** One aclaración of the history: the answer, where it comes from and each partida it touches. */
export function AclaracionCard({ projectId, aclaracion, effects, currency, unit, ready, focused, onApplied, onDelete }: CardProps) {
  const ref = useRef<HTMLLIElement>(null);
  const [confirming, setConfirming] = useState(false);
  const askId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);

  useEffect(() => {
    if (focused) ref.current?.scrollIntoView?.({ block: 'start' });
  }, [focused]);

  useEffect(() => {
    if (confirming) cancelRef.current?.focus();
    else if (wasConfirming.current) menuRef.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);

  const total = ready ? sumCost(effects) : null;
  const affected = aclaracion.links.map((link) => link.conditionName).filter((name, i, all) => all.indexOf(name) === i);
  const applied = aclaracion.links.filter((link) => link.applied !== null).length;

  return (
    <li
      ref={ref}
      id={`aclaracion-${aclaracion.id}`}
      data-aclaracion-id={aclaracion.id}
      className={focused ? 'gw-card gw-acl__item is-focus' : 'gw-card gw-acl__item'}
    >
      <div className="gw-acl__head">
        <h2>Aclaración {referenceLabel(aclaracion.reference)}</h2>
        <span className={aclaracion.origin === 'propia' ? 'gw-badge gw-badge--info' : 'gw-badge gw-badge--outline'}>
          {aclaracion.origin === 'propia' ? 'Consulta propia' : 'Otro proponente'}
        </span>
        <span className="gw-muted">{formatDay(aclaracion.date)}</span>
      </div>

      <dl className="gw-acl__facts">
        <div>
          <dt>Partidas afectadas</dt>
          <dd>{affected.length === 0 ? 'Ninguna' : affected.join(', ')}</dd>
        </div>
        <div>
          <dt>Efecto en el costo directo</dt>
          <dd>{total !== null ? formatSignedMoney(total, currency) : ready && aclaracion.links.some((l) => l.cambio.kind === 'dimension') ? 'Sin precio' : 'Sin efecto'}</dd>
        </div>
        {aclaracion.links.length > 0 && (
          <div>
            <dt>Aplicadas</dt>
            <dd>
              {applied} de {aclaracion.links.length}
            </dd>
          </div>
        )}
      </dl>

      <blockquote className="gw-acl__text">{aclaracion.text}</blockquote>

      {aclaracion.queryLabel !== null && (
        <p className="gw-acl__query">
          <span className={aclaracion.stillOpen ? 'gw-badge gw-badge--warning' : 'gw-badge gw-badge--success'}>
            {aclaracion.stillOpen ? 'Respondida en parte' : 'Respondida'}
          </span>{' '}
          {aclaracion.queryLabel}
        </p>
      )}

      {aclaracion.links.length > 0 && (
        <ul className="gw-acl__links-list" aria-label={`Partidas de la aclaración ${referenceLabel(aclaracion.reference)}`}>
          {aclaracion.links.map((link, index) => (
            <EnlaceBlock
              key={`${link.conditionId}:${index}`}
              projectId={projectId}
              aclaracion={aclaracion}
              index={index}
              link={link}
              effect={effects[index]}
              currency={currency}
              unit={unit}
              ready={ready}
              onApplied={(i, snapshot) => onApplied(aclaracion.id, i, snapshot)}
            />
          ))}
        </ul>
      )}

      {confirming ? (
        <div
          role="alertdialog"
          aria-label="Borrar aclaración"
          aria-describedby={askId}
          className="gw-pend__confirm"
          onKeyDown={(event) => {
            if (event.key === 'Escape') setConfirming(false);
          }}
        >
          <p id={askId}>
            ¿Borrar esta aclaración? No se puede deshacer. Los cambios que ya aplicaste en las partidas se quedan.
          </p>
          <div className="gw-pend__confirm-actions">
            <button ref={cancelRef} type="button" className="gw-btn" onClick={() => setConfirming(false)}>
              Cancelar
            </button>
            <button type="button" className="gw-btn gw-btn--danger-solid" onClick={() => onDelete(aclaracion.id)}>
              Borrar aclaración
            </button>
          </div>
        </div>
      ) : (
        <div className="gw-acl__actions">
          <OverflowMenu
            label={`Más acciones de la aclaración ${referenceLabel(aclaracion.reference)}`}
            buttonRef={menuRef}
            items={[{ label: 'Borrar', icon: <Trash2 aria-hidden="true" />, danger: true, onSelect: () => setConfirming(true) }]}
          />
        </div>
      )}
    </li>
  );
}
