import { useId, useState, type FormEvent } from 'react';
import { parsePrice, priceToText } from '../itemizado/money';
import {
  RENTAL_BASIS_LABEL,
  RENTAL_BASIS_OPTIONS,
  RENTAL_UNIT,
  rentalQuantity,
  type QuoteItem,
  type RentalBasis,
  type RentalTerms,
} from './model';

export type RentalItemValues = { description: string; spec: string; unit: string; quantity: number | null; rental: RentalTerms };

type RentalItemFormProps = {
  title: string;
  submitLabel: string;
  initial?: QuoteItem;
  bare?: boolean;
  /** In a dialog: the id of the form, and its buttons go to the foot of the dialog. */
  formId?: string;
  onSubmit: (values: RentalItemValues) => void;
  onCancel: () => void;
};

/**
 * A machine to rent: what it is, how it is rented (by the hour, day or month, with or without an operator), how many
 * machines and for how long. The unit and the quantity of the item come from those: a price is per hour, day or month,
 * and what is paid for is machines times period. An amount left empty stays «not known»; it is never zero.
 */
export function RentalItemForm({ title, submitLabel, initial, bare, formId, onSubmit, onCancel }: RentalItemFormProps) {
  const ids = { description: useId(), spec: useId(), basis: useId(), operator: useId(), equipment: useId(), period: useId() };
  const [description, setDescription] = useState(initial?.description ?? '');
  const [spec, setSpec] = useState(initial?.spec ?? '');
  const [basis, setBasis] = useState<RentalBasis>(initial?.rental?.basis ?? 'dia');
  const [operator, setOperator] = useState(initial?.rental?.operator ?? true);
  const [equipment, setEquipment] = useState(initial?.rental?.equipment != null ? priceToText(initial.rental.equipment) : '1');
  const [period, setPeriod] = useState(initial?.rental?.period != null ? priceToText(initial.rental.period) : '');
  const [submitted, setSubmitted] = useState(false);

  const parsedEquipment = parsePrice(equipment);
  const parsedPeriod = parsePrice(period);
  const amountError = (parsed: ReturnType<typeof parsePrice>) =>
    !parsed.ok || (parsed.value !== null && parsed.value <= 0) ? 'Escribe un número mayor que 0, o déjalo vacío.' : null;
  const equipmentError = amountError(parsedEquipment);
  const periodError = amountError(parsedPeriod);
  const descriptionError = description.trim() === '' ? 'Falta el equipo.' : null;

  function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (descriptionError || equipmentError || periodError || !parsedEquipment.ok || !parsedPeriod.ok) return;
    const rental: RentalTerms = { basis, operator, equipment: parsedEquipment.value, period: parsedPeriod.value };
    onSubmit({ description: description.trim(), spec: spec.trim(), unit: RENTAL_UNIT[basis], quantity: rentalQuantity(rental), rental });
  }

  return (
    <form id={formId} className={bare ? 'gw-cot__item-form' : 'gw-card gw-card--pad gw-cot__item-form'} onSubmit={submit} aria-label={title} noValidate>
      <div className="gw-field gw-cot__grow">
        <label className="gw-label" htmlFor={ids.description}>
          Equipo
        </label>
        <input
          id={ids.description}
          className="gw-input"
          value={description}
          placeholder="Grúa torre, retroexcavadora"
          onChange={(event) => setDescription(event.target.value)}
          aria-invalid={submitted && descriptionError ? true : undefined}
          aria-describedby={submitted && descriptionError ? `${ids.description}-error` : undefined}
        />
        {submitted && descriptionError && (
          <p id={`${ids.description}-error`} className="gw-field-error">
            {descriptionError}
          </p>
        )}
      </div>
      <div className="gw-field gw-cot__grow">
        <label className="gw-label" htmlFor={ids.spec}>
          Especificación
        </label>
        <input id={ids.spec} className="gw-input" value={spec} placeholder="Capacidad, alcance o modelo" onChange={(event) => setSpec(event.target.value)} />
        <p className="gw-hint">Si no la conoces, déjala vacía: dirá «Falta especificar».</p>
      </div>
      <div className="gw-field">
        <label className="gw-label" htmlFor={ids.basis}>
          Modalidad
        </label>
        <select id={ids.basis} className="gw-select" value={basis} onChange={(event) => setBasis(event.target.value as RentalBasis)}>
          {RENTAL_BASIS_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {RENTAL_BASIS_LABEL[option]}
            </option>
          ))}
        </select>
      </div>
      <div className="gw-field">
        <label className="gw-label" htmlFor={ids.operator}>
          Operador
        </label>
        <select id={ids.operator} className="gw-select" value={operator ? 'con' : 'sin'} onChange={(event) => setOperator(event.target.value === 'con')}>
          <option value="con">Con operador</option>
          <option value="sin">Sin operador</option>
        </select>
      </div>
      <div className="gw-field">
        <label className="gw-label" htmlFor={ids.equipment}>
          Cantidad de equipos
        </label>
        <input
          id={ids.equipment}
          className="gw-input gw-input--num"
          inputMode="decimal"
          value={equipment}
          onChange={(event) => setEquipment(event.target.value)}
          aria-invalid={equipmentError ? true : undefined}
          aria-describedby={equipmentError ? `${ids.equipment}-error` : undefined}
        />
        {equipmentError && (
          <p id={`${ids.equipment}-error`} className="gw-field-error">
            {equipmentError}
          </p>
        )}
      </div>
      <div className="gw-field">
        <label className="gw-label" htmlFor={ids.period}>
          Plazo de uso ({basis === 'hora' ? 'horas' : basis === 'dia' ? 'días' : 'meses'})
        </label>
        <input
          id={ids.period}
          className="gw-input gw-input--num"
          inputMode="decimal"
          value={period}
          onChange={(event) => setPeriod(event.target.value)}
          aria-invalid={periodError ? true : undefined}
          aria-describedby={periodError ? `${ids.period}-error` : undefined}
        />
        {periodError && (
          <p id={`${ids.period}-error`} className="gw-field-error">
            {periodError}
          </p>
        )}
      </div>
      {formId === undefined && (
        <div className="gw-cot__form-actions">
          <button type="button" className="gw-btn" onClick={onCancel}>
            Cancelar
          </button>
          <button type="submit" className="gw-btn gw-btn--primary">
            {submitLabel}
          </button>
        </div>
      )}
    </form>
  );
}
