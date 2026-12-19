import { useId, useState } from 'react';
import { parsePrice, priceToText } from '../itemizado/money';
import { isValidPrice } from './model';

export const QUOTE_PRICE_ERROR = 'Escribe un precio mayor que 0.';

type QuotePriceInputProps = {
  /** Accessible name: which item and which invitee this price is for. */
  label: string;
  value: number | undefined;
  /** A valid price, or `null` when the field is emptied. Never called with an invalid text. */
  onChange: (value: number | null) => void;
  disabled?: boolean;
};

/** What a person typed as a price: empty clears it, anything that is not a number above zero is an error and saves nothing. */
export function QuotePriceInput({ label, value, onChange, disabled }: QuotePriceInputProps) {
  const errorId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const parsed = draft === null ? null : parsePrice(draft);
  const invalid = parsed !== null && (!parsed.ok || (parsed.value !== null && !isValidPrice(parsed.value)));
  const shown = draft ?? (value === undefined ? '' : priceToText(value));

  function change(text: string) {
    setDraft(text);
    const next = parsePrice(text);
    if (next.ok && (next.value === null || isValidPrice(next.value))) onChange(next.value);
  }

  return (
    <div className="gw-cot__price">
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        className={`gw-input gw-input--sm gw-input--num${invalid ? ' gw-input--error' : ''}`}
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? errorId : undefined}
        disabled={disabled}
        value={shown}
        onChange={(event) => change(event.target.value)}
        onBlur={() => {
          if (!invalid) setDraft(null);
        }}
      />
      {invalid && (
        <p id={errorId} className="gw-field-error" role="alert">
          {QUOTE_PRICE_ERROR}
        </p>
      )}
    </div>
  );
}
