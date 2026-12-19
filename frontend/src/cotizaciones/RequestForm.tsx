import { useId, useState, type FormEvent } from 'react';
import { daysBetween, isDay, todayOf, type Day } from './dates';
import { QUOTE_DAYS_BEFORE_CLOSE, checkDeadlines, planDeadlines } from './deadlines';
import { KIND_OPTIONS, REQUEST_KIND_LABEL, type QuoteRequest, type RequestKind } from './model';

const KIND_HINT: Record<RequestKind, string> = {
  materiales: 'Materiales se piden a adquisiciones y proveedores.',
  especialidad: 'Una especialidad completa se pide a contratistas.',
  maquinaria: 'La maquinaria se pide en arriendo a proveedores o arrendadores: por hora, día o mes, con o sin operador.',
};

export type RequestFormValues = Pick<QuoteRequest, 'kind' | 'name' | 'closingDate' | 'confirmBy' | 'responseDeadline'>;

type RequestFormProps = {
  /** The request being edited, or `null` for a new one (the dates are then proposed from the close). */
  request: QuoteRequest | null;
  onSubmit: (values: RequestFormValues) => void;
  onCancel: () => void;
};

/**
 * Creates or edits a request. In a new one, choosing the close proposes the other dates counting backwards (confirmation
 * 5 days from today, quotes 15 days before the close, the rest to review); every date stays editable, and once one is
 * edited by hand the proposal stops overwriting it. «Proponer fechas» asks for the proposal again.
 */
export function RequestForm({ request, onSubmit, onCancel }: RequestFormProps) {
  const ids = { name: useId(), kind: useId(), closing: useId(), confirm: useId(), response: useId() };
  const [name, setName] = useState(request?.name ?? '');
  const [kind, setKind] = useState<RequestKind>(request?.kind ?? 'materiales');
  const [closingDate, setClosingDate] = useState<Day | ''>(request?.closingDate ?? '');
  const [confirmBy, setConfirmBy] = useState<Day | ''>(request?.confirmBy ?? '');
  const [responseDeadline, setResponseDeadline] = useState<Day | ''>(request?.responseDeadline ?? '');
  const [edited, setEdited] = useState(request !== null);
  const [warning, setWarning] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const nameError = name.trim() === '' ? 'Falta el nombre.' : null;
  const dateErrors = checkDeadlines({ closingDate, confirmBy, responseDeadline });
  const valid = nameError === null && Object.keys(dateErrors).length === 0;
  const reviewDays = closingDate !== '' && responseDeadline !== '' && isDay(closingDate) && isDay(responseDeadline) ? daysBetween(responseDeadline, closingDate) : null;

  function propose(closing: Day | '') {
    if (closing === '' || !isDay(closing)) return;
    const plan = planDeadlines(closing, todayOf());
    setConfirmBy(plan.confirmBy);
    setResponseDeadline(plan.responseDeadline);
    setWarning(plan.warning);
    setEdited(false);
  }

  function changeClosing(value: string) {
    setClosingDate(value);
    if (!edited) propose(value);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (!valid) return;
    onSubmit({ kind, name: name.trim(), closingDate: closingDate as Day, confirmBy: confirmBy as Day, responseDeadline: responseDeadline as Day });
  }

  // A missing value is told after the first try to save; dates that contradict each other are told at once.
  const show = (message: string | null | undefined) => (message && (submitted || !message.startsWith('Falta')) ? message : null);
  const field = (id: string, message: string | null | undefined) => ({
    'aria-invalid': show(message) ? (true as const) : undefined,
    'aria-describedby': show(message) ? `${id}-error` : undefined,
  });

  return (
    <form className="gw-card gw-card--pad gw-cot__form" onSubmit={submit} aria-label={request ? 'Editar solicitud' : 'Nueva solicitud'} noValidate>
      <h2>{request ? 'Editar solicitud' : 'Nueva solicitud'}</h2>

      <div className="gw-field">
        <label className="gw-label" htmlFor={ids.name}>
          Nombre
        </label>
        <input id={ids.name} className="gw-input" value={name} onChange={(event) => setName(event.target.value)} {...field(ids.name, nameError)} />
        {show(nameError) && (
          <p id={`${ids.name}-error`} className="gw-field-error">
            {nameError}
          </p>
        )}
      </div>

      <div className="gw-field">
        <label className="gw-label" htmlFor={ids.kind}>
          Tipo
        </label>
        <select id={ids.kind} className="gw-select" value={kind} onChange={(event) => setKind(event.target.value as RequestKind)}>
          {KIND_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {REQUEST_KIND_LABEL[option]}
            </option>
          ))}
        </select>
        <p className="gw-hint">{KIND_HINT[kind]}</p>
      </div>

      <div className="gw-cot__dates">
        <div className="gw-field">
          <label className="gw-label" htmlFor={ids.closing}>
            Cierre de la licitación
          </label>
          <input id={ids.closing} type="date" className="gw-input" value={closingDate} onChange={(event) => changeClosing(event.target.value)} {...field(ids.closing, dateErrors.closingDate)} />
          {show(dateErrors.closingDate) && (
            <p id={`${ids.closing}-error`} className="gw-field-error">
              {dateErrors.closingDate}
            </p>
          )}
        </div>
        <div className="gw-field">
          <label className="gw-label" htmlFor={ids.confirm}>
            Confirmación de participación
          </label>
          <input
            id={ids.confirm}
            type="date"
            className="gw-input"
            value={confirmBy}
            onChange={(event) => {
              setConfirmBy(event.target.value);
              setEdited(true);
            }}
            {...field(ids.confirm, dateErrors.confirmBy)}
          />
          {show(dateErrors.confirmBy) && (
            <p id={`${ids.confirm}-error`} className="gw-field-error">
              {dateErrors.confirmBy}
            </p>
          )}
        </div>
        <div className="gw-field">
          <label className="gw-label" htmlFor={ids.response}>
            Fecha límite de respuesta
          </label>
          <input
            id={ids.response}
            type="date"
            className="gw-input"
            value={responseDeadline}
            onChange={(event) => {
              setResponseDeadline(event.target.value);
              setEdited(true);
            }}
            {...field(ids.response, dateErrors.responseDeadline)}
          />
          {show(dateErrors.responseDeadline) && (
            <p id={`${ids.response}-error`} className="gw-field-error">
              {dateErrors.responseDeadline}
            </p>
          )}
        </div>
      </div>

      <p className="gw-hint" role="status">
        {reviewDays === null
          ? `Elige el cierre y se proponen las fechas: confirmación a 5 días desde hoy y respuestas ${QUOTE_DAYS_BEFORE_CLOSE} días antes del cierre.`
          : `Revisión de las cotizaciones: ${reviewDays} ${reviewDays === 1 ? 'día' : 'días'} entre la fecha límite y el cierre.`}
        {warning ? ` ${warning}` : ''}
      </p>

      <div className="gw-cot__form-actions">
        <button type="button" className="gw-btn gw-btn--text" onClick={() => propose(closingDate)} disabled={closingDate === '' || !isDay(closingDate)}>
          Proponer fechas
        </button>
        <button type="button" className="gw-btn" onClick={onCancel}>
          Cancelar
        </button>
        <button type="submit" className="gw-btn gw-btn--primary">
          {request ? 'Guardar cambios' : 'Crear solicitud'}
        </button>
      </div>
    </form>
  );
}
