import { useState } from 'react';
import { plural } from '../lib/format';
import { formatDay, type Day } from './dates';
import { Modal } from './Modal';
import { proponer } from './plantilla';
import type { Clave, Tarea } from './types';

type Props = {
  cierre: Day | null;
  tareas: readonly Tarea[];
  onCierre: (cierre: Day | null) => void;
  onCreate: (elegidas: { clave: Clave; fecha: Day }[]) => void;
  onClose: () => void;
};

/**
 * Shows the typical tasks with their dates counted backwards from the cierre, before creating them. The person
 * chooses which ones and can change each date; what is created stays marked as a proposal until accepted.
 */
export function PlantillaDialog({ cierre, tareas, onCierre, onCreate, onClose }: Props) {
  const propuestas = cierre === null ? [] : proponer(cierre, tareas);
  // Only what the person changed is kept: the rest is recomputed when the cierre changes.
  const [fechas, setFechas] = useState<Partial<Record<Clave, Day>>>({});
  const [apagadas, setApagadas] = useState<ReadonlySet<Clave>>(new Set());

  const elegidas = propuestas.filter((item) => !item.yaCreada && !apagadas.has(item.clave));
  const sinFecha = elegidas.some((item) => (fechas[item.clave] ?? item.fecha) === '');

  function toggle(clave: Clave) {
    setApagadas((current) => {
      const next = new Set(current);
      if (!next.delete(clave)) next.add(clave);
      return next;
    });
  }

  return (
    <Modal
      title="Crear tareas típicas"
      wide
      onClose={onClose}
      foot={
        <>
          <button type="button" className="gw-btn gw-btn--text" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="gw-btn gw-btn--primary"
            disabled={elegidas.length === 0 || sinFecha}
            onClick={() => onCreate(elegidas.map((item) => ({ clave: item.clave, fecha: fechas[item.clave] ?? item.fecha })))}
          >
            {elegidas.length === 0 ? 'Crear tareas' : `Crear ${plural(elegidas.length, 'tarea', 'tareas')}`}
          </button>
        </>
      }
    >
      <div className="gw-field">
        <label className="gw-label" htmlFor="gw-gest-plantilla-cierre">
          Cierre de la licitación
        </label>
        <input
          id="gw-gest-plantilla-cierre"
          type="date"
          className="gw-input"
          value={cierre ?? ''}
          onChange={(event) => {
            setFechas({});
            onCierre(event.target.value === '' ? null : (event.target.value as Day));
          }}
        />
      </div>

      {cierre === null ? (
        <p className="gw-muted gw-gest__dialog-note">Fija el cierre de la licitación para calcular las fechas hacia atrás.</p>
      ) : (
        <>
          <p className="gw-muted gw-gest__dialog-note">Elige cuáles crear. Las fechas se cuentan hacia atrás desde el cierre y puedes cambiarlas. Quedan como propuesta hasta que las aceptes.</p>
          <ul className="gw-gest__proposals" aria-label="Tareas típicas">
            {propuestas.map((item) => {
              const checked = !item.yaCreada && !apagadas.has(item.clave);
              const fecha = fechas[item.clave] ?? item.fecha;
              return (
                <li key={item.clave} className="gw-gest__proposal">
                  <label className="gw-gest__check">
                    <input type="checkbox" checked={checked} disabled={item.yaCreada} onChange={() => toggle(item.clave)} />
                    <span className="gw-gest__proposal-text">
                      <span>{item.titulo}</span>
                      <span className="gw-muted">
                        {item.sobre} · {item.area} · {item.diasAntes === 1 ? '1 día' : `${item.diasAntes} días`} antes del cierre
                      </span>
                    </span>
                  </label>
                  {item.yaCreada ? (
                    <span className="gw-badge">Ya creada</span>
                  ) : (
                    <input
                      type="date"
                      className="gw-input gw-input--sm gw-gest__proposal-date"
                      aria-label={`Fecha de ${item.titulo}`}
                      title={formatDay(fecha)}
                      value={fecha}
                      onChange={(event) => setFechas((current) => ({ ...current, [item.clave]: event.target.value as Day }))}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Modal>
  );
}
