import { useId, useState } from 'react';
import { parsePrice, priceToText } from '../itemizado/money';

type NumberFieldProps = {
  /** Accessible name. */
  label: string;
  /** The saved number, or `null` when there is none. */
  value: number | null;
  /** Called with a valid number, or `null` when an optional field is emptied. Never called with an invalid text. */
  onChange: (value: number | null) => void;
  /** An optional field can be empty (it then follows what is measured or suggested). */
  optional?: boolean;
  /** Smallest valid number. A required field is always above 0. */
  min?: number;
  max?: number;
  /** Whole numbers only. */
  integer?: boolean;
  suffix?: string;
  placeholder?: string;
  id?: string;
};

function validate(text: string, { optional, min = 0, max, integer }: NumberFieldProps): { ok: true; value: number | null } | { ok: false; error: string } {
  const parsed = parsePrice(text);
  const range = max === undefined ? `igual o mayor que ${min}` : `entre ${min} y ${max}`;
  const bad = { ok: false as const, error: `Escribe un número ${integer ? 'entero ' : ''}${range}.` };
  if (!parsed.ok) return bad;
  if (parsed.value === null) return optional ? { ok: true, value: null } : bad;
  if (parsed.value < min || (max !== undefined && parsed.value > max) || (integer && !Number.isInteger(parsed.value))) return bad;
  return { ok: true, value: parsed.value };
}

/** A number the person writes. What is typed stays as typed while it has the focus; a valid text is saved at once. */
export function NumberField(props: NumberFieldProps) {
  const { label, value, onChange, suffix, placeholder, id } = props;
  const errorId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const result = draft === null ? null : validate(draft, props);
  const error = result && !result.ok ? result.error : null;
  const shown = draft ?? (value === null ? '' : priceToText(value));

  return (
    <div className="gw-est__number">
      <div className="gw-est__number-row">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          className="gw-input gw-input--sm gw-input--num gw-est__number-input"
          aria-label={label}
          aria-invalid={error !== null || undefined}
          aria-describedby={error !== null ? errorId : undefined}
          placeholder={placeholder}
          value={shown}
          onChange={(event) => {
            setDraft(event.target.value);
            const next = validate(event.target.value, props);
            if (next.ok) onChange(next.value);
          }}
          onBlur={() => {
            if (draft !== null && validate(draft, props).ok) setDraft(null);
          }}
        />
        {suffix && (
          <span className="gw-est__suffix gw-muted" aria-hidden="true">
            {suffix}
          </span>
        )}
      </div>
      {error !== null && (
        <p id={errorId} className="gw-field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
