import { Check, Plus, TriangleAlert, X } from 'lucide-react';
import { type FormEvent, type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { ApiError, errorMessage } from '../api';
import type { Condition, ConditionKind } from '../api/types';
import { MAX_QUANTITIES, UOM_LABEL } from '../domain/quantityMatrix';
import {
  COLOR_PALETTE,
  DIMENSION_COLUMNS,
  DIMENSION_FIELDS,
  HAS_SLOPE,
  KIND_LABEL,
  KINDS,
  quantityLabel,
  readableOn,
  sameColor,
} from './catalog';
import { DimensionInput } from './DimensionInput';
import type { LengthUnit } from './dimensions';
import {
  type ConditionForm,
  formFromCondition,
  isSubmittable,
  missingVolumeDimensions,
  newForm,
  nextQuantity,
  quantityTypeOptions,
  sameForm,
  slopeOf,
  toCreateInput,
  toPatch,
  uomOptions,
  validateForm,
  withKind,
  withQuantityType,
} from './form';
import { KindIcon } from './KindIcon';
import { useCreateCondition, useUpdateCondition } from './queries';
import { useLengthUnit, useSetLengthUnit } from './store';

const NAME_MAX = 255;
const NOTES_MAX = 65536;

const listFormat = new Intl.ListFormat('es', { style: 'long', type: 'conjunction' });

type Props = {
  projectId: string;
  pageId: string;
  /** The condition to edit; omit it to create one. */
  condition?: Condition;
  /** How many conditions the project has, to preselect the colour of a new one. */
  existingCount: number;
  /** Called with the new condition after creating it, with nothing after editing, cancelling or discarding. */
  onClose: (created?: Condition) => void;
};

/**
 * Create or edit a condition. It takes the place of the list while it is open.
 * Closing it with changes that were not saved asks first.
 */
export function ConditionEditor({ projectId, pageId, condition, existingCount, onClose }: Props) {
  const isNew = !condition;
  const [initial] = useState<ConditionForm>(() =>
    condition ? formFromCondition(condition) : newForm('linear', existingCount),
  );
  const [form, setForm] = useState(initial);
  const [discarding, setDiscarding] = useState(false);
  const keepEditingRef = useRef<HTMLButtonElement>(null);
  const focusBeforeQuestion = useRef<HTMLElement | null>(null);
  const wasDiscarding = useRef(false);
  const unit = useLengthUnit();
  const setUnit = useSetLengthUnit();
  const create = useCreateCondition(projectId, pageId);
  const update = useUpdateCondition(projectId, pageId);
  const nameRef = useRef<HTMLInputElement>(null);
  const id = useId();

  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  // Focus follows the question: into it when it opens, back to where it was when the person keeps editing.
  useEffect(() => {
    if (discarding) keepEditingRef.current?.focus();
    else if (wasDiscarding.current) {
      const previous = focusBeforeQuestion.current;
      (previous?.isConnected ? previous : nameRef.current)?.focus();
    }
    wasDiscarding.current = discarding;
  }, [discarding]);

  const saving = create.isPending || update.isPending;
  const failure = isNew ? create.error : update.error;
  const duplicated = failure instanceof ApiError && failure.code === 'duplicate_condition';
  const issues = validateForm(form);
  const canSubmit = !saving && isSubmittable(form, issues);
  const slope = slopeOf(form);
  const typeOptions = quantityTypeOptions(form.kind, slope);
  const proposal = nextQuantity(form);
  const missingForVolume = missingVolumeDimensions(form);
  const colors = COLOR_PALETTE.some((color) => sameColor(color, form.color)) ? COLOR_PALETTE : [...COLOR_PALETTE, form.color];
  const title = isNew ? 'Nueva partida' : 'Editar partida';

  function change(next: Partial<ConditionForm>) {
    setForm((current) => ({ ...current, ...next }));
  }

  function clearFailure() {
    if (create.isError) create.reset();
    if (update.isError) update.reset();
  }

  function changeUnit(next: LengthUnit) {
    // A text that was not a number does not survive the change of unit.
    setForm((current) => {
      const dimensions = { ...current.dimensions };
      for (const column of DIMENSION_COLUMNS) {
        if (Number.isNaN(dimensions[column])) dimensions[column] = null;
      }
      return { ...current, dimensions };
    });
    setUnit(next);
  }

  /** Escape, «Cerrar» and «Cancelar»: close at once if nothing changed, ask otherwise. */
  function requestClose() {
    if (saving) return;
    if (sameForm(form, initial)) {
      onClose();
      return;
    }
    focusBeforeQuestion.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setDiscarding(true);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit || discarding) return;
    if (!condition) {
      create.mutate(toCreateInput(form), { onSuccess: (created) => onClose(created) });
      return;
    }
    const patch = toPatch(form, condition);
    if (Object.keys(patch).length === 0) {
      onClose();
      return;
    }
    update.mutate({ conditionId: condition.id, patch }, { onSuccess: () => onClose() });
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    // On the question, Escape means "keep editing".
    if (discarding) setDiscarding(false);
    else requestClose();
  }

  return (
    <form className="gw-cond-editor" aria-label={title} onSubmit={submit} onKeyDown={onKeyDown} noValidate>
      <div className="gw-cond-editor__head">
        <h2>{title}</h2>
        <button type="button" className="gw-btn gw-btn--ghost gw-cond-iconbtn" aria-label="Cerrar" onClick={requestClose} disabled={saving}>
          <X aria-hidden="true" />
        </button>
      </div>

      <div className="gw-cond-editor__body">
        <div className="gw-field">
          <label className="gw-label" htmlFor={`${id}-name`}>
            Nombre
          </label>
          <input
            ref={nameRef}
            id={`${id}-name`}
            className="gw-input"
            value={form.name}
            maxLength={NAME_MAX}
            autoComplete="off"
            placeholder="Por ejemplo, Muro perimetral"
            aria-invalid={duplicated ? true : undefined}
            aria-describedby={duplicated ? `${id}-name-error` : undefined}
            onChange={(event) => {
              clearFailure();
              change({ name: event.target.value });
            }}
          />
          {duplicated && (
            <p className="gw-field-error" id={`${id}-name-error`} role="alert">
              Ya existe una partida de tipo {KIND_LABEL[form.kind].toLowerCase()} con ese nombre. Usa otro nombre
              {isNew ? ' o elige otro tipo.' : '.'}
            </p>
          )}
        </div>

        {isNew ? (
          <fieldset className="gw-cond-fieldset">
            <legend className="gw-label">Tipo</legend>
            <div className="gw-cond-seg">
              {KINDS.map((kind: ConditionKind) => (
                <label key={kind} className="gw-cond-seg__option">
                  <input
                    type="radio"
                    name={`${id}-kind`}
                    className="gw-sr-only"
                    checked={form.kind === kind}
                    onChange={() => {
                      clearFailure();
                      setForm((current) => withKind(current, kind));
                    }}
                  />
                  <KindIcon kind={kind} />
                  {KIND_LABEL[kind]}
                </label>
              ))}
            </div>
          </fieldset>
        ) : (
          <p className="gw-cond-kind">
            <span className="gw-label">Tipo</span>
            <span className="gw-cond-kind__value">
              <KindIcon kind={form.kind} />
              {KIND_LABEL[form.kind]}
            </span>
          </p>
        )}

        <section className="gw-cond-section" aria-labelledby={`${id}-dimensions`}>
          <div className="gw-cond-section__head">
            <h3 id={`${id}-dimensions`}>Dimensiones</h3>
            <fieldset className="gw-cond-fieldset">
              <legend className="gw-sr-only">Unidad de ingreso</legend>
              <div className="gw-cond-seg gw-cond-seg--small">
                <label className="gw-cond-seg__option">
                  <input
                    type="radio"
                    name={`${id}-unit`}
                    className="gw-sr-only"
                    aria-label="Metros"
                    checked={unit === 'm'}
                    onChange={() => changeUnit('m')}
                  />
                  <span aria-hidden="true">m</span>
                </label>
                <label className="gw-cond-seg__option">
                  <input
                    type="radio"
                    name={`${id}-unit`}
                    className="gw-sr-only"
                    aria-label="Pies y pulgadas"
                    checked={unit === 'ft'}
                    onChange={() => changeUnit('ft')}
                  />
                  <span aria-hidden="true">ft · in</span>
                </label>
              </div>
            </fieldset>
          </div>

          {DIMENSION_FIELDS[form.kind].map(({ column, label }) => (
            <DimensionInput
              key={`${form.kind}-${column}-${unit}`}
              label={label}
              unit={unit}
              value={form.dimensions[column]}
              error={issues.dimensions[column]}
              onChange={(inches) =>
                setForm((current) => ({ ...current, dimensions: { ...current.dimensions, [column]: inches } }))
              }
            />
          ))}

          {HAS_SLOPE[form.kind] && (
            <div className="gw-cond-dim">
              <label className="gw-label" htmlFor={`${id}-slope`}>
                Pendiente
              </label>
              <div className="gw-cond-dim__inputs">
                <span className="gw-cond-unitbox">
                  <input
                    id={`${id}-slope`}
                    className="gw-input"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0"
                    value={form.slopeText}
                    aria-invalid={issues.slope ? true : undefined}
                    aria-describedby={issues.slope ? `${id}-slope-error` : undefined}
                    onChange={(event) => change({ slopeText: event.target.value })}
                  />
                  <span className="gw-cond-unitbox__unit" aria-hidden="true">
                    %
                  </span>
                </span>
              </div>
              {issues.slope && (
                <p className="gw-field-error gw-cond-dim__error" id={`${id}-slope-error`}>
                  {issues.slope}
                </p>
              )}
            </div>
          )}
        </section>

        <section className="gw-cond-section" aria-labelledby={`${id}-quantities`}>
          <div className="gw-cond-section__head">
            <h3 id={`${id}-quantities`}>Cantidades</h3>
            <span className="gw-muted gw-cond-section__note">hasta {MAX_QUANTITIES}</span>
          </div>

          {form.quantities.map((spec, index) => {
            const number = index + 1;
            const types = typeOptions.includes(spec.type) ? typeOptions : [spec.type, ...typeOptions];
            const validUoms = uomOptions(form.kind, spec.type);
            const uoms = validUoms.includes(spec.uom) ? validUoms : [spec.uom, ...validUoms];
            const issue = issues.quantities[index];
            const issueId = `${id}-quantity-${index}-error`;
            return (
              <div key={index} className="gw-cond-qty">
                <select
                  className="gw-select gw-cond-qty__type"
                  aria-label={`Cantidad ${number}`}
                  aria-invalid={issue ? true : undefined}
                  aria-describedby={issue ? issueId : undefined}
                  value={spec.type}
                  onChange={(event) => {
                    const quantities = [...form.quantities];
                    quantities[index] = withQuantityType(form.kind, spec, event.target.value);
                    change({ quantities });
                  }}
                >
                  {types.map((type) => (
                    <option key={type} value={type}>
                      {quantityLabel(type)}
                    </option>
                  ))}
                </select>
                <select
                  className="gw-select gw-cond-qty__uom"
                  aria-label={`Unidad de la cantidad ${number}`}
                  value={spec.uom}
                  onChange={(event) => {
                    const quantities = [...form.quantities];
                    quantities[index] = { type: spec.type, uom: event.target.value };
                    change({ quantities });
                  }}
                >
                  {uoms.map((uom) => (
                    <option key={uom} value={uom}>
                      {UOM_LABEL[uom] ?? uom}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="gw-btn gw-btn--ghost gw-cond-iconbtn"
                  aria-label={`Quitar la cantidad ${number}`}
                  disabled={form.quantities.length <= 1}
                  onClick={() => change({ quantities: form.quantities.filter((_, i) => i !== index) })}
                >
                  <X aria-hidden="true" />
                </button>
                {issue && (
                  <p className="gw-field-error gw-cond-qty__error" id={issueId}>
                    {issue}
                  </p>
                )}
              </div>
            );
          })}

          {proposal && (
            <button
              type="button"
              className="gw-btn gw-cond-add"
              onClick={() => change({ quantities: [...form.quantities, proposal] })}
            >
              <Plus aria-hidden="true" />
              Agregar cantidad
            </button>
          )}

          {missingForVolume.length > 0 && (
            <div className="gw-alert gw-alert--warning gw-cond-warning" role="alert">
              <TriangleAlert aria-hidden="true" />
              <span>
                Para calcular el volumen, ingresa un valor mayor que cero en: {listFormat.format(missingForVolume)}. Puedes
                guardar igual; mientras tanto el volumen se verá «—».
              </span>
            </div>
          )}
        </section>

        <section className="gw-cond-section" aria-labelledby={`${id}-color`}>
          <h3 id={`${id}-color`}>Color</h3>
          <div className="gw-cond-swatches" role="radiogroup" aria-labelledby={`${id}-color`}>
            {colors.map((color) => {
              const selected = sameColor(color, form.color);
              return (
                <label key={color} className="gw-cond-swatch" style={{ background: color, color: readableOn(color) }}>
                  <input
                    type="radio"
                    name={`${id}-color`}
                    className="gw-sr-only"
                    aria-label={`Color ${color.toUpperCase()}`}
                    checked={selected}
                    onChange={() => change({ color })}
                  />
                  {selected && <Check aria-hidden="true" />}
                </label>
              );
            })}
          </div>
        </section>

        <div className="gw-cond-section">
          <label className="gw-cond-section__title" htmlFor={`${id}-notes`}>
            Notas
          </label>
          <textarea
            id={`${id}-notes`}
            className="gw-input gw-cond-notes"
            rows={3}
            maxLength={NOTES_MAX}
            placeholder="Lo que convenga recordar de esta partida"
            value={form.notes}
            onChange={(event) => change({ notes: event.target.value })}
          />
        </div>
      </div>

      <div className="gw-cond-editor__foot">
        {failure && !duplicated && (
          <div className="gw-alert gw-cond-alert" role="alert">
            No se pudo guardar la partida. {errorMessage(failure)}
          </div>
        )}
        {discarding ? (
          <div
            role="alertdialog"
            aria-label="Descartar cambios"
            aria-describedby={`${id}-discard`}
            className="gw-cond-confirm gw-cond-confirm--boxed"
          >
            <p id={`${id}-discard`}>¿Descartar los cambios?</p>
            <div className="gw-cond-confirm__actions">
              <button ref={keepEditingRef} type="button" className="gw-btn" onClick={() => setDiscarding(false)}>
                Seguir editando
              </button>
              <button type="button" className="gw-btn gw-cond-btn-danger" onClick={() => onClose()}>
                Descartar
              </button>
            </div>
          </div>
        ) : (
          <div className="gw-cond-editor__actions">
            <button type="button" className="gw-btn" onClick={requestClose} disabled={saving}>
              Cancelar
            </button>
            <button type="submit" className="gw-btn gw-btn--primary" disabled={!canSubmit}>
              {isNew ? (saving ? 'Creando' : 'Crear partida') : saving ? 'Guardando' : 'Guardar cambios'}
            </button>
          </div>
        )}
      </div>
    </form>
  );
}
