import { useId, useState } from 'react';
import {
  feetInchesToInches,
  formatDecimal,
  inchesToFeetInches,
  inchesToMeters,
  type LengthUnit,
  metersToInches,
  parseDecimal,
} from './dimensions';

type Draft = { main: string; inches: string };

function draftOf(value: number | null, unit: LengthUnit): Draft {
  if (value === null) return { main: '', inches: '' };
  if (unit === 'm') return { main: formatDecimal(inchesToMeters(value)), inches: '' };
  const parts = inchesToFeetInches(value);
  return { main: String(parts.feet), inches: formatDecimal(parts.inches) };
}

function inchesOf(draft: Draft, unit: LengthUnit): number | null {
  const main = parseDecimal(draft.main);
  if (unit === 'm') return main === null ? null : metersToInches(main);
  const inches = parseDecimal(draft.inches);
  if (main === null && inches === null) return null;
  return feetInchesToInches(main ?? 0, inches ?? 0);
}

type Props = {
  label: string;
  unit: LengthUnit;
  /** Inches. */
  value: number | null;
  error?: string;
  onChange: (inches: number | null) => void;
};

/**
 * One dimension, typed in metres or in feet and inches and reported in inches
 * (`NaN` while the text is not a number). The stored value is shown rounded;
 * as long as the text is the one it started with, the stored value is what it
 * reports, so an untouched dimension is never rewritten.
 *
 * Mount it with `key={unit}`: the text is derived from `value` only on mount.
 */
export function DimensionInput({ label, unit, value, error, onChange }: Props) {
  const id = useId();
  const errorId = `${id}-error`;
  const [initial] = useState(() => {
    const start = value !== null && Number.isFinite(value) ? value : null;
    return { value: start, draft: draftOf(start, unit) };
  });
  const [draft, setDraft] = useState(initial.draft);

  function update(next: Draft) {
    setDraft(next);
    const untouched = next.main === initial.draft.main && next.inches === initial.draft.inches;
    onChange(untouched ? initial.value : inchesOf(next, unit));
  }

  const field = {
    className: 'gw-input',
    type: 'text',
    inputMode: 'decimal',
    autoComplete: 'off',
    placeholder: '0',
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error ? errorId : undefined,
  } as const;

  return (
    <div className="gw-cond-dim" role={unit === 'ft' ? 'group' : undefined} aria-labelledby={unit === 'ft' ? `${id}-label` : undefined}>
      {unit === 'm' ? (
        <label className="gw-label" htmlFor={id}>
          {label}
        </label>
      ) : (
        <span className="gw-label" id={`${id}-label`}>
          {label}
        </span>
      )}
      <div className="gw-cond-dim__inputs">
        {unit === 'm' ? (
          <span className="gw-cond-unitbox">
            <input {...field} id={id} value={draft.main} onChange={(event) => update({ ...draft, main: event.target.value })} />
            <span className="gw-cond-unitbox__unit" aria-hidden="true">
              m
            </span>
          </span>
        ) : (
          <>
            <span className="gw-cond-unitbox gw-cond-unitbox--half">
              <input
                {...field}
                aria-label={`${label}: pies`}
                value={draft.main}
                onChange={(event) => update({ ...draft, main: event.target.value })}
              />
              <span className="gw-cond-unitbox__unit" aria-hidden="true">
                ft
              </span>
            </span>
            <span className="gw-cond-unitbox gw-cond-unitbox--half">
              <input
                {...field}
                aria-label={`${label}: pulgadas`}
                value={draft.inches}
                onChange={(event) => update({ ...draft, inches: event.target.value })}
              />
              <span className="gw-cond-unitbox__unit" aria-hidden="true">
                in
              </span>
            </span>
          </>
        )}
      </div>
      {error && (
        <p className="gw-field-error gw-cond-dim__error" id={errorId}>
          {error}
        </p>
      )}
    </div>
  );
}
