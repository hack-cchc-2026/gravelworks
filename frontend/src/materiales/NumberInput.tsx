import { useId, useState } from 'react';
import { parsePrice, priceToText } from '../itemizado/money';

type NumberInputProps = {
  /** Accessible name: which material this number is for. */
  label: string;
  /** The saved number, or `null` when there is none. */
  value: number | null;
  /** Called with a valid number, or `null` when the field is emptied. Never called with an invalid text. */
  onChange: (value: number | null) => void;
  /** Largest valid number, if any. */
  max?: number;
  /** Short text after the field: "kg/m³", "%". */
  suffix?: string;
};

const numberError =(max: number | undefined): string =>
  max === undefined ? 'Escribe un número igual o mayor que 0.' : `Escribe un número entre 0 y ${max}.`;

function parse(text: string, max: number | undefined) {
  const parsed = parsePrice(text);
  if (parsed.ok && parsed.value !== null && max !== undefined && parsed.value > max) return { ok: false as const };
  return parsed;
}

/**
 * A rate or a waste. What is typed stays as typed while the field has the focus; a valid text is saved at once
 * ("1,05", "80", "1.500"), an invalid one shows its error under the field and saves nothing.
 */
export function NumberInput({ label, value, onChange, max, suffix }: NumberInputProps) {
  const errorId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const invalid = draft !== null && !parse(draft, max).ok;
  const shown = draft ?? (value === null ? '' : priceToText(value));

  function change(text: string) {
    setDraft(text);
    const parsed = parse(text, max);
    if (parsed.ok) onChange(parsed.value);
  }

  return (
    <div className="gw-mat__number">
      <div className="gw-mat__number-row">
        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          className="gw-input gw-input--sm gw-input--num gw-mat__number-input"
          aria-label={label}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? errorId : undefined}
          value={shown}
          onChange={(event) => change(event.target.value)}
          onBlur={() => {
            if (draft !== null && parse(draft, max).ok) setDraft(null);
          }}
        />
        {suffix && (
          <span className="gw-mat__suffix gw-muted" aria-hidden="true">
            {suffix}
          </span>
        )}
      </div>
      {invalid && (
        <p id={errorId} className="gw-field-error" role="alert">
          {numberError(max)}
        </p>
      )}
    </div>
  );
}
