import { useId, useState } from 'react';
import { parsePrice, priceToText } from './money';

export const PRICE_ERROR = 'Escribe un número igual o mayor que 0.';

type PriceInputProps = {
  /** Accessible name: which row this price is for. */
  label: string;
  /** The saved price, or `undefined` when there is none. */
  value: number | undefined;
  /** Called with a valid price, or `null` when the field is emptied. Never called with an invalid text. */
  onChange: (value: number | null) => void;
};

/**
 * Unit price of a row. What is typed stays as typed while the field has the focus; a valid text is saved at once,
 * an invalid one shows its error under the field and saves nothing. Leaving the field writes the saved price back
 * in its usual form ("1500" becomes "1.500"), unless the text is invalid: that stays so it can be fixed.
 */
export function PriceInput({ label, value, onChange }: PriceInputProps) {
  const errorId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const invalid = draft !== null && !parsePrice(draft).ok;
  const shown = draft ?? (value === undefined ? '' : priceToText(value));

  function change(text: string) {
    setDraft(text);
    const parsed = parsePrice(text);
    if (parsed.ok) onChange(parsed.value);
  }

  return (
    <div className="gw-itemizado__price">
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        className={`gw-input gw-input--sm gw-input--num gw-itemizado__price-input${invalid ? " gw-input--error" : ""}`}
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? errorId : undefined}
        value={shown}
        onChange={(event) => change(event.target.value)}
        onBlur={() => {
          if (draft !== null && parsePrice(draft).ok) setDraft(null);
        }}
      />
      {invalid && (
        <p id={errorId} className="gw-field-error" role="alert">
          {PRICE_ERROR}
        </p>
      )}
    </div>
  );
}
