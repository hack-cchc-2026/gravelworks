import { TriangleAlert } from 'lucide-react';
import { useId, useState } from 'react';
import { parsePrice } from '../../itemizado/money';
import { ConfirmAction } from '../ConfirmAction';
import type { Ajustes } from './ajustes';
import type { AlertaCondicion } from './alertas';
import { formatNumero } from './numeros';
import { MONEDA_LABEL, type Moneda } from './types';
import './condiciones.css';

type ListaProps = {
  alertas: readonly AlertaCondicion[];
  onDismiss: (alertaId: string) => void;
  /** Heading level text. */
  titulo?: string;
};

/** One alert of the conditions: what it says, where it was read, and a way to dismiss it that asks first. */
export function AlertaFila({ alerta, onDismiss }: { alerta: AlertaCondicion; onDismiss: (alertaId: string) => void }) {
  return (
    <li className={`gw-cond__alerta is-${alerta.tone}`}>
      <TriangleAlert aria-hidden="true" />
      <div className="gw-cond__alerta-body">
        <p>{alerta.texto}</p>
        {alerta.detalle.length > 0 && (
          <details className="gw-cond__detalle">
            <summary>Ver cómo se leyó</summary>
            {alerta.detalle.map((linea) => (
              <p key={linea}>{linea}</p>
            ))}
          </details>
        )}
      </div>
      <ConfirmAction
        triggerLabel="Descartar"
        triggerAriaLabel={`Descartar alerta: ${alerta.texto}`}
        dialogLabel="Descartar alerta"
        message="¿Descartar esta alerta? No vuelve a aparecer mientras la situación sea la misma."
        confirmLabel="Descartar"
        tone="primary"
        onConfirm={() => onDismiss(alerta.id)}
      />
    </li>
  );
}

/** The alerts that come from the notes of the quotes of a request. Nothing is drawn when there are none. */
export function AlertasCondiciones({ alertas, onDismiss, titulo = 'Alertas de las condiciones' }: ListaProps) {
  const tituloId = useId();
  if (alertas.length === 0) return null;
  return (
    <section className="gw-cond__alertas" aria-labelledby={tituloId}>
      <h3 id={tituloId} className="gw-cond__title">
        {titulo} <span className="gw-badge gw-badge--warning gw-badge--dot">{alertas.length}</span>
      </h3>
      <ul className="gw-cond__lista">
        {alertas.map((alerta) => (
          <AlertaFila key={alerta.id} alerta={alerta} onDismiss={onDismiss} />
        ))}
      </ul>
    </section>
  );
}

type CambiosProps = {
  monedas: readonly Moneda[];
  ajustes: Ajustes;
  onChange: (moneda: Moneda, valor: number | null) => void;
};

/** The rate of today for each currency a quote used, written by the person. Nothing is asked to any service. */
export function TiposDeCambioDeHoy({ monedas, ajustes, onChange }: CambiosProps) {
  if (monedas.length === 0) return null;
  return (
    <section className="gw-cond__cambios" aria-label="Tipos de cambio de hoy">
      <h3 className="gw-cond__title">Tipos de cambio de hoy</h3>
      <div className="gw-cond__cambios-campos">
        {monedas.map((moneda) => (
          <CampoCambio key={`${moneda}:${ajustes.tiposDeCambio[moneda] ?? ''}`} moneda={moneda} valor={ajustes.tiposDeCambio[moneda] ?? null} onChange={onChange} />
        ))}
      </div>
      <p className="gw-hint">Escríbelos tú: no se consulta ningún servicio. Sin el valor de hoy no se compara con el que usó el proveedor.</p>
    </section>
  );
}

function CampoCambio({ moneda, valor, onChange }: { moneda: Moneda; valor: number | null; onChange: CambiosProps['onChange'] }) {
  const id = useId();
  const errorId = useId();
  return (
    <CampoNumerico
      id={id}
      errorId={errorId}
      label={`${MONEDA_LABEL[moneda]} de hoy`}
      inicial={valor === null ? '' : formatNumero(valor)}
      onCommit={(numero) => onChange(moneda, numero)}
    />
  );
}

function CampoNumerico({ id, errorId, label, inicial, onCommit }: { id: string; errorId: string; label: string; inicial: string; onCommit: (valor: number | null) => void }) {
  const [texto, error, cambiar, confirmar] = useCampo(inicial, onCommit);
  return (
    <div className="gw-field gw-cond__cambio">
      <label className="gw-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        placeholder="Ingresa el valor de hoy"
        className="gw-input gw-input--sm gw-input--num"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        value={texto}
        onChange={(event) => cambiar(event.target.value)}
        onBlur={confirmar}
        onKeyDown={(event) => {
          if (event.key === 'Enter') confirmar();
        }}
      />
      {error && (
        <p id={errorId} className="gw-field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function useCampo(inicial: string, onCommit: (valor: number | null) => void) {
  const [texto, setTexto] = useState(inicial);
  const [error, setError] = useState<string | null>(null);
  function confirmar() {
    const leido = parsePrice(texto);
    if (!leido.ok || (leido.value !== null && !(leido.value > 0))) {
      setError('Escribe un número mayor que 0.');
      return;
    }
    setError(null);
    onCommit(leido.value);
  }
  return [
    texto,
    error,
    (valor: string) => {
      setTexto(valor);
      setError(null);
    },
    confirmar,
  ] as const;
}
