import { useId, useState } from 'react';
import { parseDecimal } from '../conditions/dimensions';
import { RANGOS_POR_OMISION, type Rangos } from './types';

type Props = { rangos: Rangos; onChange: (rangos: Rangos) => void };

const text = (value: number): string => String(value).replace('.', ',');

/** The limits the review uses. They are the person's to change: what is usual for one tender is not for another. */
export function RangosCard({ rangos, onChange }: Props) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const baseId = useId();

  const fields: { key: string; label: string; value: number }[] = [
    { key: 'ggMin', label: 'Gastos generales, mínimo (%)', value: rangos.gg.min },
    { key: 'ggMax', label: 'Gastos generales, máximo (%)', value: rangos.gg.max },
    { key: 'utMin', label: 'Utilidades, mínimo (%)', value: rangos.utilidades.min },
    { key: 'utMax', label: 'Utilidades, máximo (%)', value: rangos.utilidades.max },
    { key: 'apu', label: 'Diferencia aceptada con el APU (%)', value: rangos.apu },
  ];
  const read = (key: string, fallback: number): number | null => {
    const parsed = parseDecimal(draft[key] ?? text(fallback));
    return parsed === null || Number.isNaN(parsed) || parsed < 0 || parsed > 100 ? null : parsed;
  };

  function save() {
    const next = {
      gg: { min: read('ggMin', rangos.gg.min), max: read('ggMax', rangos.gg.max) },
      utilidades: { min: read('utMin', rangos.utilidades.min), max: read('utMax', rangos.utilidades.max) },
      apu: read('apu', rangos.apu),
    };
    if (next.gg.min === null || next.gg.max === null || next.utilidades.min === null || next.utilidades.max === null || next.apu === null) {
      setError('Escribe porcentajes entre 0 y 100.');
      return;
    }
    if (next.gg.min > next.gg.max || next.utilidades.min > next.utilidades.max) {
      setError('El mínimo no puede ser mayor que el máximo.');
      return;
    }
    setError(null);
    setDraft({});
    onChange({ gg: { min: next.gg.min, max: next.gg.max }, utilidades: { min: next.utilidades.min, max: next.utilidades.max }, apu: next.apu });
  }

  return (
    <details className="gw-card gw-card--pad">
      <summary>Rangos que usa la revisión</summary>
      <div className="gw-rev__ranges">
        <p className="gw-muted">Una inconsistencia aparece cuando un valor sale de estos rangos. Ajústalos a lo que piden las bases.</p>
        <div className="gw-rev__ranges-grid">
          {fields.map((field) => (
            <div key={field.key} className="gw-field">
              <label className="gw-label" htmlFor={`${baseId}-${field.key}`}>
                {field.label}
              </label>
              <input
                id={`${baseId}-${field.key}`}
                className="gw-input gw-input--num"
                inputMode="decimal"
                value={draft[field.key] ?? text(field.value)}
                onChange={(event) => setDraft({ ...draft, [field.key]: event.target.value })}
              />
            </div>
          ))}
        </div>
        {error && (
          <p role="alert" className="gw-rev__notice is-error">
            {error}
          </p>
        )}
        <div className="gw-rev__actions">
          <button type="button" className="gw-btn" onClick={() => { setDraft({}); setError(null); onChange(RANGOS_POR_OMISION); }}>
            Volver a los rangos iniciales
          </button>
          <button type="button" className="gw-btn gw-btn--primary" onClick={save}>
            Guardar rangos
          </button>
        </div>
      </div>
    </details>
  );
}
