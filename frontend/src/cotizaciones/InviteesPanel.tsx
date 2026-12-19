import { CalendarX, Plus } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { RowActions } from './ConfirmAction';
import { formatDay, isDay, todayOf, type Day } from './dates';
import { INVITEE_NOUN, STATUS_LABEL, STATUS_OPTIONS, newId, type Invitee, type InviteePatch, type InviteeStatus, type QuoteRequest } from './model';

type InviteesPanelProps = {
  request: QuoteRequest;
  onAdd: (invitee: Invitee) => void;
  onChange: (inviteeId: string, patch: InviteePatch) => void;
  onRemove: (inviteeId: string) => void;
};

const STATUS_BADGE: Record<InviteeStatus, string> = {
  invitado: 'gw-badge',
  confirmo: 'gw-badge gw-badge--info',
  declino: 'gw-badge gw-badge--danger',
  cotizo: 'gw-badge gw-badge--success',
  'sin-respuesta': 'gw-badge gw-badge--warning',
};

/** The suppliers or contractors invited to a request, with their contact and where each one stands. */
export function InviteesPanel({ request, onAdd, onChange, onRemove }: InviteesPanelProps) {
  const noun = INVITEE_NOUN[request.kind];
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  return (
    <div className="gw-cot__stack">
      <div className="gw-cot__toolbar">
        <button type="button" className="gw-btn" onClick={() => setAdding((open) => !open)} aria-expanded={adding}>
          <Plus aria-hidden="true" />
          Agregar invitado
        </button>
      </div>

      {adding && (
        <InviteeForm
          title="Nuevo invitado"
          submitLabel="Agregar invitado"
          noun={noun.singular}
          onSubmit={(values) => {
            onAdd({ id: newId('inv'), name: values.name, contact: values.contact, ...extras(values), status: 'invitado', receivedAt: null, prices: {} });
            setAdding(false);
          }}
          onCancel={() => setAdding(false)}
        />
      )}

      {request.invitees.length === 0 && !adding ? (
        <div className="gw-card gw-empty gw-empty--compact">
          <div>
            <h2>Todavía no hay invitados</h2>
            <p className="gw-muted">Agrega los {noun.plural} a los que les pides cotización, con su contacto.</p>
          </div>
        </div>
      ) : (
        request.invitees.length > 0 && (
          <ul className="gw-card gw-list gw-cot__invitees" aria-label="Invitados">
            {request.invitees.map((invitee) =>
              editingId === invitee.id ? (
                <li key={invitee.id} className="gw-cot__invitee">
                  <InviteeForm
                    title={`Editar ${invitee.name}`}
                    submitLabel="Guardar cambios"
                    noun={noun.singular}
                    initial={invitee}
                    bare
                    onSubmit={(values) => {
                      onChange(invitee.id, { name: values.name, contact: values.contact, specialty: values.specialty, validUntil: values.validUntil });
                      setEditingId(null);
                    }}
                    onCancel={() => setEditingId(null)}
                  />
                </li>
              ) : (
                <li key={invitee.id} className="gw-cot__invitee">
                  <div className="gw-cot__invitee-main">
                    <span className="gw-list__title">{invitee.name}</span>
                    <span className="gw-muted">{invitee.contact === '' ? 'Sin contacto' : invitee.contact}</span>
                    {invitee.specialty && <span className="gw-muted">Especialidad: {invitee.specialty}</span>}
                    {invitee.validUntil && <Validity day={invitee.validUntil} />}
                  </div>
                  <span className={STATUS_BADGE[invitee.status]}>{STATUS_LABEL[invitee.status]}</span>
                  <select
                    className="gw-select gw-input--sm"
                    aria-label={`Estado de ${invitee.name}`}
                    value={invitee.status}
                    onChange={(event) => onChange(invitee.id, { status: event.target.value as InviteeStatus })}
                  >
                    {STATUS_OPTIONS.map((status) => (
                      <option key={status} value={status}>
                        {STATUS_LABEL[status]}
                      </option>
                    ))}
                  </select>
                  <div className="gw-cot__row-actions">
                    <RowActions
                      name={invitee.name}
                      onEdit={() => setEditingId(invitee.id)}
                      removeLabel="Quitar"
                      removeMessage={`¿Quitar a ${invitee.name}? También se borran los precios que entregó.`}
                      removeConfirmLabel="Quitar invitado"
                      onRemove={() => onRemove(invitee.id)}
                    />
                  </div>
                </li>
              ),
            )}
          </ul>
        )
      )}
    </div>
  );
}

type InviteeValues = { name: string; contact: string; specialty: string; validUntil: Day | null };

/** The optional fields only when they were written, so an invitee without them stays as it was. */
const extras = (values: InviteeValues): Pick<Invitee, 'specialty' | 'validUntil'> | Record<string, never> => ({
  ...(values.specialty === '' ? {} : { specialty: values.specialty }),
  ...(values.validUntil === null ? {} : { validUntil: values.validUntil }),
});

/** Until when the prices hold; a day that passed says so with text and icon, not only color. */
function Validity({ day }: { day: Day }) {
  const expired = day < todayOf();
  return expired ? (
    <span className="gw-badge gw-badge--warning gw-cot__validity">
      <CalendarX aria-hidden="true" />
      Validez vencida el {formatDay(day)}
    </span>
  ) : (
    <span className="gw-muted">Precios válidos hasta el {formatDay(day)}</span>
  );
}

function InviteeForm({ title, submitLabel, noun, initial, bare, onSubmit, onCancel }: { title: string; submitLabel: string; noun: string; initial?: Invitee; bare?: boolean; onSubmit: (values: InviteeValues) => void; onCancel: () => void }) {
  const ids = { name: useId(), contact: useId(), specialty: useId(), validUntil: useId() };
  const [name, setName] = useState(initial?.name ?? '');
  const [contact, setContact] = useState(initial?.contact ?? '');
  const [specialty, setSpecialty] = useState(initial?.specialty ?? '');
  const [validUntil, setValidUntil] = useState<string>(initial?.validUntil ?? '');
  const [submitted, setSubmitted] = useState(false);
  const nameError = name.trim() === '' ? 'Falta el nombre.' : null;

  function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (nameError) return;
    onSubmit({ name: name.trim(), contact: contact.trim(), specialty: specialty.trim(), validUntil: isDay(validUntil) ? validUntil : null });
  }

  return (
    <form className={bare ? 'gw-cot__item-form' : 'gw-card gw-card--pad gw-cot__item-form'} onSubmit={submit} aria-label={title} noValidate>
      <div className="gw-field gw-cot__grow">
        <label className="gw-label" htmlFor={ids.name}>
          Nombre
        </label>
        <input
          id={ids.name}
          className="gw-input"
          value={name}
          placeholder={`Nombre del ${noun}`}
          onChange={(event) => setName(event.target.value)}
          aria-invalid={submitted && nameError ? true : undefined}
          aria-describedby={submitted && nameError ? `${ids.name}-error` : undefined}
        />
        {submitted && nameError && (
          <p id={`${ids.name}-error`} className="gw-field-error">
            {nameError}
          </p>
        )}
      </div>
      <div className="gw-field gw-cot__grow">
        <label className="gw-label" htmlFor={ids.contact}>
          Contacto
        </label>
        <input id={ids.contact} className="gw-input" value={contact} placeholder="Correo o teléfono" onChange={(event) => setContact(event.target.value)} />
      </div>
      <div className="gw-field gw-cot__grow">
        <label className="gw-label" htmlFor={ids.specialty}>
          Especialidad
        </label>
        <input id={ids.specialty} className="gw-input" value={specialty} placeholder="Acero de refuerzo, moldajes" onChange={(event) => setSpecialty(event.target.value)} />
      </div>
      <div className="gw-field">
        <label className="gw-label" htmlFor={ids.validUntil}>
          Precios válidos hasta
        </label>
        <input id={ids.validUntil} className="gw-input" type="date" value={validUntil} onChange={(event) => setValidUntil(event.target.value)} />
      </div>
      <div className="gw-cot__form-actions">
        <button type="button" className="gw-btn" onClick={onCancel}>
          Cancelar
        </button>
        <button type="submit" className="gw-btn gw-btn--primary">
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
