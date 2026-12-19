import { TriangleAlert } from 'lucide-react';
import type { AlertaCondicion } from './alertas';
import './condiciones.css';

type IconoProps = {
  nombre: string;
  alertas: readonly AlertaCondicion[];
  abierto: boolean;
  onToggle: () => void;
};

/** Next to the supplier in the comparison: how many alerts its conditions have; opens their detail above the table. */
export function IconoDeAlertas({ nombre, alertas, abierto, onToggle }: IconoProps) {
  if (alertas.length === 0) return null;
  const grave = alertas.some((alerta) => alerta.tone === 'danger');
  return (
    <button
      type="button"
      className={grave ? 'gw-cond__icono is-danger' : 'gw-cond__icono'}
      aria-expanded={abierto}
      aria-label={`${alertas.length === 1 ? '1 alerta' : `${alertas.length} alertas`} de las condiciones de ${nombre}`}
      onClick={onToggle}
    >
      <TriangleAlert aria-hidden="true" />
      {alertas.length}
    </button>
  );
}
