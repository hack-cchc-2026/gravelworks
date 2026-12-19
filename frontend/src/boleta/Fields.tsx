import { useId, useState, type ReactNode } from 'react';
import { formatAmount, parsePrice, type Currency } from '../itemizado/money';
import type { Day } from '../gestion/dates';

type FieldProps = { label: string; hint?: string; error?: string; children: (id: string, describedBy: string | undefined) => ReactNode };

/** A label, its control and, below, the hint or the error. The control gets the ids it needs. */
export function Field({ label, hint, error, children }: FieldProps) {
  const id = useId();
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className="gw-field">
      <label className="gw-label" htmlFor={id}>
        {label}
      </label>
      {children(id, describedBy)}
      {error ? (
        <p id={`${id}-error`} className="gw-field-error">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="gw-hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function TextField({ label, value, onChange, hint, error }: { label: string; value: string; onChange: (value: string) => void; hint?: string; error?: string }) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(id, describedBy) => <input id={id} className="gw-input" value={value} aria-invalid={error ? true : undefined} aria-describedby={describedBy} onChange={(event) => onChange(event.target.value)} />}
    </Field>
  );
}

export function DateField({ label, value, onChange, hint, error }: { label: string; value: Day | null; onChange: (value: Day | null) => void; hint?: string; error?: string }) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(id, describedBy) => (
        <input
          id={id}
          type="date"
          className="gw-input"
          value={value ?? ''}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value === '' ? null : (event.target.value as Day))}
        />
      )}
    </Field>
  );
}

/** A whole number of days. Empty is «not set». */
export function DaysField({ label, value, onChange, hint }: { label: string; value: number | null; onChange: (value: number | null) => void; hint?: string }) {
  return (
    <Field label={label} hint={hint}>
      {(id, describedBy) => (
        <input
          id={id}
          type="number"
          min={0}
          step={1}
          inputMode="numeric"
          className="gw-input gw-input--num"
          aria-describedby={describedBy}
          value={value ?? ''}
          onChange={(event) => {
            const text = event.target.value;
            if (text === '') return onChange(null);
            const number = Number(text);
            if (Number.isInteger(number) && number >= 0) onChange(number);
          }}
        />
      )}
    </Field>
  );
}

/** An amount written the Chilean way («4.200.000», «12,5»). It is read when the field loses the focus. */
export function AmountField({ label, value, currency, onChange }: { label: string; value: number | null; currency: Currency; onChange: (value: number | null) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);

  function commit() {
    if (draft === null) return;
    const parsed = parsePrice(draft);
    if (parsed.ok) {
      setInvalid(false);
      setDraft(null);
      onChange(parsed.value);
    } else {
      setInvalid(true);
    }
  }

  return (
    <Field label={label} error={invalid ? `Escribe solo el monto, por ejemplo ${currency === 'UF' ? '120,5' : '4.200.000'}.` : undefined}>
      {(id, describedBy) => (
        <input
          id={id}
          inputMode="decimal"
          className="gw-input gw-input--num"
          value={draft ?? (value === null ? '' : formatAmount(value, currency))}
          aria-invalid={invalid ? true : undefined}
          aria-describedby={describedBy}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commit();
          }}
        />
      )}
    </Field>
  );
}

export function SelectField<T extends string>({ label, value, options, onChange, error }: { label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (value: T) => void; error?: string }) {
  return (
    <Field label={label} error={error}>
      {(id, describedBy) => (
        <select id={id} className="gw-select" value={value} aria-invalid={error ? true : undefined} aria-describedby={describedBy} onChange={(event) => onChange(event.target.value as T)}>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
