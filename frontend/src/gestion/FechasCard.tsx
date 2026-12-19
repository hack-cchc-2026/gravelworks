import { useId } from 'react';
import type { Day } from './dates';
import type { Fechas } from './types';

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

/** The key dates of the process. Everything is editable and saved as it changes. The boletas have their own section. */
export function FechasCard({ fechas, onChange }: Props) {
  return (
    <section className="gw-card gw-card--pad gw-gest__card" aria-labelledby="gw-gest-fechas">
      <h2 id="gw-gest-fechas">Fechas clave</h2>
      <div className="gw-gest__fields">
        {DATES.map(({ key, label }) => (
          <DateField key={key} label={label} value={fechas[key]} onChange={(value) => onChange({ ...fechas, [key]: value })} />
        ))}
      </div>
    </section>
  );
}
