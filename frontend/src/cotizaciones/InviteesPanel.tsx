import { Plus } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { ConfirmAction } from './ConfirmAction';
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
            onAdd({ id: newId('inv'), ...values, status: 'invitado', receivedAt: null, prices: {} });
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
                      onChange(invitee.id, values);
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
                    <button type="button" className="gw-btn gw-btn--text gw-btn--sm" aria-label={`Editar ${invitee.name}`} onClick={() => setEditingId(invitee.id)}>
                      Editar
                    </button>
                    <ConfirmAction
                      triggerLabel="Quitar"
                      triggerAriaLabel={`Quitar ${invitee.name}`}
                      dialogLabel={`Quitar ${invitee.name}`}
                      message={`¿Quitar a ${invitee.name}? También se borran los precios que entregó.`}
                      confirmLabel="Quitar invitado"
                      onConfirm={() => onRemove(invitee.id)}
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

function InviteeForm({ title, submitLabel, noun, initial, bare, onSubmit, onCancel }: { title: string; submitLabel: string; noun: string; initial?: Invitee; bare?: boolean; onSubmit: (values: { name: string; contact: string }) => void; onCancel: () => void }) {
  const ids = { name: useId(), contact: useId() };
  const [name, setName] = useState(initial?.name ?? '');
  const [contact, setContact] = useState(initial?.contact ?? '');
  const [submitted, setSubmitted] = useState(false);
  const nameError = name.trim() === '' ? 'Falta el nombre.' : null;

  function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (nameError) return;
    onSubmit({ name: name.trim(), contact: contact.trim() });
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
