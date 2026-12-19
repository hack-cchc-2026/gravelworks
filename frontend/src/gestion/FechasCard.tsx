import { useId, useState } from 'react';
import { formatAmount, parsePrice } from '../itemizado/money';
import { vigenciaBoleta } from './alertas';
import { formatDay, type Day } from './dates';
import type { Boleta, Fechas } from './types';

type Props = { fechas: Fechas; onChange: (fechas: Fechas) => void };

type DateKey = 'cierre' | 'consultas' | 'respuestas' | 'visita';

const DATES: { key: DateKey; label: string }[] = [
  { key: 'cierre', label: 'Cierre de la licitación' },
  { key: 'consultas', label: 'Cierre de consultas' },
  { key: 'respuestas', label: 'Publicación de respuestas' },
  { key: 'visita', label: 'Visita a terreno (opcional)' },
];

function DateField({ label, value, onChange }: { label: string; value: Day | null; onChange: (value: Day | null) => void }) {
  const id = useId();
  return (
    <div className="gw-field">
      <label className="gw-label" htmlFor={id}>
        {label}
      </label>
      <input id={id} type="date" className="gw-input" value={value ?? ''} onChange={(event) => onChange(event.target.value === '' ? null : (event.target.value as Day))} />
    </div>
  );
}

/** A whole number of days. Empty is «not set». */
function DaysField({ label, value, onChange }: { label: string; value: number | null; onChange: (value: number | null) => void }) {
  const id = useId();
  return (
    <div className="gw-field">
      <label className="gw-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        type="number"
        min={0}
        step={1}
        inputMode="numeric"
        className="gw-input gw-input--num"
        value={value ?? ''}
        onChange={(event) => {
          const text = event.target.value;
          if (text === '') return onChange(null);
          const number = Number(text);
          if (Number.isInteger(number) && number >= 0) onChange(number);
        }}
      />
    </div>
  );
}

/** The amount of the boleta in pesos, written the Chilean way. It is read when the field loses the focus. */
function MontoField({ value, onChange }: { value: number | null; onChange: (value: number | null) => void }) {
  const id = useId();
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
    <div className="gw-field">
      <label className="gw-label" htmlFor={id}>
        Monto de la boleta ($)
      </label>
      <input
        id={id}
        inputMode="numeric"
        className="gw-input gw-input--num"
        value={draft ?? (value === null ? '' : formatAmount(value, 'CLP'))}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={invalid ? `${id}-error` : undefined}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit();
        }}
      />
      {invalid && (
        <p id={`${id}-error`} className="gw-field-error">
          Escribe solo el monto, por ejemplo 4.200.000.
        </p>
      )}
    </div>
  );
}

/** The key dates of the process and the boleta de garantía. Everything is editable and saved as it changes. */
export function FechasCard({ fechas, onChange }: Props) {
  const setBoleta = (patch: Partial<Boleta>) => onChange({ ...fechas, boleta: { ...fechas.boleta, ...patch } });
  const vigencia = vigenciaBoleta(fechas);

  return (
    <section className="gw-card gw-card--pad gw-gest__card" aria-labelledby="gw-gest-fechas">
      <h2 id="gw-gest-fechas">Fechas clave</h2>
      <div className="gw-gest__fields">
        {DATES.map(({ key, label }) => (
          <DateField key={key} label={label} value={fechas[key]} onChange={(value) => onChange({ ...fechas, [key]: value })} />
        ))}
      </div>

      <h3 className="gw-gest__subtitle">Boleta de garantía de seriedad de la oferta</h3>
      <div className="gw-gest__fields">
        <MontoField value={fechas.boleta.monto} onChange={(monto) => setBoleta({ monto })} />
        <DaysField label="Vigencia exigida (días después del cierre)" value={fechas.boleta.vigenciaExigida} onChange={(vigenciaExigida) => setBoleta({ vigenciaExigida })} />
        <DateField label="Fecha de emisión" value={fechas.boleta.emision} onChange={(emision) => setBoleta({ emision })} />
        <DaysField label="Duración de la boleta (días desde la emisión)" value={fechas.boleta.duracion} onChange={(duracion) => setBoleta({ duracion })} />
      </div>
      {vigencia ? (
        <p className={vigencia.cumple ? 'gw-hint gw-gest__vigencia' : 'gw-field-error gw-gest__vigencia'} aria-live="polite">
          {vigencia.despuesDelCierre >= 0
            ? `Vence el ${formatDay(vigencia.vence)}, ${vigencia.despuesDelCierre} días después del cierre. ${vigencia.cumple ? 'Cumple lo exigido.' : `No alcanza: se exigen ${vigencia.exigida}.`}`
            : `Vence el ${formatDay(vigencia.vence)}, antes del cierre. No alcanza: se exigen ${vigencia.exigida} días después.`}
        </p>
      ) : (
        <p className="gw-hint gw-gest__vigencia">Con el cierre, la vigencia exigida, la emisión y la duración se calcula si la boleta alcanza.</p>
      )}
    </section>
  );
}
