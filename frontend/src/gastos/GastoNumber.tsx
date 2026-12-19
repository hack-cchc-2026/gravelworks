import { useId, useState } from 'react';

export type ParsedOptional = { ok: true; value: number | null } | { ok: false };

type GastoNumberProps = {
  /** Accessible name: which value of which row this is. */
  label: string;
  value: number | null;
  parse: (text: string) => ParsedOptional;
  format: (value: number) => string;
  error: string;
  placeholder?: string;
  disabled?: boolean;
  /** Called with a valid value; an empty field is `null`. Never called with an invalid text. */
  onChange: (value: number | null) => void;
};

/**
 * A number typed by a person, where an empty field is «no value» and not zero. What is typed stays as typed while the
 * field has the focus; a valid text is saved at once, an invalid one shows its error and saves nothing.
 */
export function GastoNumber({ label, value, parse, format, error, placeholder, disabled = false, onChange }: GastoNumberProps) {
  const errorId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const invalid = draft !== null && !parse(draft).ok;
  const shown = draft ?? (value === null ? '' : format(value));

  function change(text: string) {
    setDraft(text);
    const parsed = parse(text);
    if (parsed.ok) onChange(parsed.value);
  }

  return (
    <div className="gw-gastos__number">
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        className={`gw-input gw-input--sm gw-input--num${invalid ? ' gw-input--error' : ''}`}
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? errorId : undefined}
        placeholder={placeholder}
        disabled={disabled}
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
