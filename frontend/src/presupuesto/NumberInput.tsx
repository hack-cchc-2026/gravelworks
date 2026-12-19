import { useId, useState } from 'react';
import type { ParsedNumber } from './amounts';

type NumberInputProps = {
  /** Accessible name: which value this is. */
  label: string;
  value: number;
  parse: (text: string) => ParsedNumber;
  format: (value: number) => string;
  error: string;
  /** Called with a valid number. Never called with an invalid text. */
  onChange: (value: number) => void;
};

/**
 * A number typed by a person. What is typed stays as typed while the field has the focus; a valid text is saved at
 * once, an invalid one shows its error under the field and saves nothing. Leaving the field writes the saved value
 * back in its usual form ("1500" becomes "1.500"), unless the text is invalid: that stays so it can be fixed.
 */
export function NumberInput({ label, value, parse, format, error, onChange }: NumberInputProps) {
  const errorId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const invalid = draft !== null && !parse(draft).ok;
  const shown = draft ?? format(value);

  function change(text: string) {
    setDraft(text);
    const parsed = parse(text);
    if (parsed.ok) onChange(parsed.value);
  }

  return (
    <div className="gw-presupuesto__number">
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        className={`gw-input gw-input--sm gw-input--num${invalid ? ' gw-input--error' : ''}`}
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? errorId : undefined}
        value={shown}
        onChange={(event) => change(event.target.value)}
        onBlur={() => {
          if (draft !== null && parse(draft).ok) setDraft(null);
        }}
      />
      {invalid && (
        <p id={errorId} className="gw-field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
