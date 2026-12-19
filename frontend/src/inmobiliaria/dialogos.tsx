import { useState, type FormEvent } from 'react';
import { todayDay } from '../gestion/dates';
import { Modal } from '../gestion/Modal';
import { formatMoney } from '../itemizado/money';
import { Field } from './common';
import { parseAmount, pesos } from './format';
import { DEFAULT_SUPUESTOS, type Cadena, type Supuestos } from './types';
import { crearCadena } from './plantilla';

export type Estudio = {
  /** The contract of the study without IVA, in the currency of the budget; 0 when there is none. */
  monto: number;
  currency: 'CLP' | 'UF';
  fromBudget: boolean;
  /** Months of the work, from the Flujo de caja of the study. */
  plazoMeses: number;
  /** The study is marked «Adjudicada» in the portfolio. */
  adjudicada: boolean;
};

/**
 * «Crear cadena desde la adjudicación»: carries the contract and the term of the study into a new chain and asks for what
 * the study does not have (the day of the award and the contractor). Nothing is saved until the person confirms.
 */
export function CrearCadenaDialog({ estudio, onCreate, onClose }: { estudio: Estudio; onCreate: (cadena: Cadena) => void; onClose: () => void }) {
  const valorUf = DEFAULT_SUPUESTOS.valorUf;
  const sugerido = estudio.currency === 'UF' ? Math.round(estudio.monto * valorUf) : estudio.monto;
  const [fecha, setFecha] = useState(todayDay());
  const [contratista, setContratista] = useState('');
  // What the study has fills these until the person types: the budget may still be loading when the dialog opens.
  const [montoTyped, setMonto] = useState<string | null>(null);
  const [plazoTyped, setPlazo] = useState<string | null>(null);
  const monto = montoTyped ?? (sugerido > 0 ? String(sugerido) : '');
  const plazo = plazoTyped ?? String(estudio.plazoMeses);
  const [errors, setErrors] = useState<Record<string, string>>({});

  function submit(event: FormEvent) {
    event.preventDefault();
    const found: Record<string, string> = {};
    const value = parseAmount(monto);
    const months = Number(plazo);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) found.fecha = 'Escribe el día de la adjudicación.';
    if (contratista.trim() === '') found.contratista = 'Escribe quién se adjudicó la obra.';
    if (value === null || value <= 0) found.monto = 'Escribe un monto mayor que 0, sin IVA.';
    if (!Number.isInteger(months) || months < 1 || months > 120) found.plazo = 'Escribe un número de meses entre 1 y 120.';
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    onCreate(
      crearCadena({
        fecha,
        contratista: contratista.trim(),
        monto: value as number,
        plazoMeses: months,
        origen: estudio.fromBudget && Number(value) === sugerido ? 'estudio' : 'manual',
        supuestos: { valorUf },
      }),
    );
  }

  return (
    <Modal
      title="Crear cadena desde la adjudicación"
      onClose={onClose}
      foot={
        <>
          <button type="button" className="gw-btn gw-btn--text" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form="gw-inm-crear" className="gw-btn gw-btn--primary">
            Crear cadena
          </button>
        </>
      }
    >
      <form id="gw-inm-crear" className="gw-inm__form" onSubmit={submit} noValidate>
        <ul className="gw-inm__carry" aria-label="Lo que pasa a la cadena">
          <li>
            <strong>Presupuesto adjudicado:</strong>{' '}
            {estudio.monto > 0 ? `${formatMoney(estudio.monto, estudio.currency)}, sin IVA${estudio.fromBudget ? ', del Presupuesto' : ', escrito a mano en Flujo de caja'}.` : 'el estudio no tiene un total todavía; escríbelo abajo.'}
          </li>
          <li>
            <strong>Plazo:</strong> {estudio.plazoMeses} {estudio.plazoMeses === 1 ? 'mes' : 'meses'}, del Flujo de caja.
          </li>
          <li>
            <strong>Carta Gantt:</strong> la aplicación no tiene una carta Gantt de obra. La cadena arma sus fechas desde el plazo y las puedes ajustar hito por hito.
          </li>
        </ul>
        {!estudio.adjudicada && <p className="gw-hint">Este estudio aún no está marcado como Adjudicada en Proyectos. Puedes crear la cadena igual.</p>}
        {estudio.currency === 'UF' && <p className="gw-hint">El presupuesto está en UF: se convierte a pesos con {pesos(valorUf)} por UF, un supuesto que puedes cambiar después.</p>}
        <Field label="Día de la adjudicación" error={errors.fecha}>
          {(props) => <input {...props} type="date" className="gw-input" value={fecha} onChange={(event) => setFecha(event.target.value)} />}
        </Field>
        <Field label="Constructora adjudicada" error={errors.contratista}>
          {(props) => <input {...props} className="gw-input" value={contratista} onChange={(event) => setContratista(event.target.value)} autoComplete="off" />}
        </Field>
        <Field label="Monto del contrato, sin IVA ($)" error={errors.monto}>
          {(props) => <input {...props} className="gw-input gw-input--num" inputMode="numeric" value={monto} onChange={(event) => setMonto(event.target.value)} />}
        </Field>
        <Field label="Plazo de la obra (meses)" error={errors.plazo}>
          {(props) => <input {...props} className="gw-input gw-input--num" inputMode="numeric" value={plazo} onChange={(event) => setPlazo(event.target.value)} />}
        </Field>
      </form>
    </Modal>
  );
}

type SupuestoField = { key: keyof Supuestos; label: string; hint?: string; percent?: boolean; years?: boolean };

const SUPUESTO_FIELDS: readonly SupuestoField[] = [
  { key: 'valorUf', label: 'Valor de la UF ($)', hint: 'Las ventas están en UF y el contrato en pesos.' },
  { key: 'anticipoPct', label: 'Anticipo (% del contrato)', percent: true },
  { key: 'retencionPct', label: 'Retención por estado de pago (%)', percent: true },
  { key: 'retencionTopePct', label: 'Tope de la retención (% del contrato)', percent: true },
  { key: 'costosMandante', label: 'Otros costos del mandante ($)', hint: 'Terreno, proyectos, impuestos y ventas. Sin ellos el margen se ve más alto.' },
  { key: 'anosEstructura', label: 'Garantía de estructura (años)', years: true, hint: 'Art. 18 de la LGUC: 10 años desde la recepción definitiva.' },
  { key: 'anosInstalaciones', label: 'Garantía de instalaciones (años)', years: true, hint: 'Art. 18 de la LGUC: 5 años desde la recepción definitiva.' },
  { key: 'anosTerminaciones', label: 'Garantía de terminaciones (años)', years: true, hint: 'Art. 18 de la LGUC: 3 años desde la inscripción de cada unidad a nombre del comprador.' },
];

/** The assumptions of the chain: each one is a number the app had to choose, so each one can be changed here. */
export function SupuestosDialog({ supuestos, onSave, onClose }: { supuestos: Supuestos; onSave: (supuestos: Supuestos) => void; onClose: () => void }) {
  const [draft, setDraft] = useState<Record<string, string>>(() => Object.fromEntries(SUPUESTO_FIELDS.map((field) => [field.key, String(supuestos[field.key])])));
  const [errors, setErrors] = useState<Record<string, string>>({});

  function submit(event: FormEvent) {
    event.preventDefault();
    const found: Record<string, string> = {};
    const next: Record<string, number> = {};
    for (const field of SUPUESTO_FIELDS) {
      const value = parseAmount(draft[field.key]);
      const bad = value === null || (field.percent && value > 100) || (field.years && (!Number.isInteger(value) || value < 1 || value > 30)) || (field.key === 'valorUf' && value <= 0);
      if (bad) found[field.key] = field.percent ? 'Escribe un porcentaje entre 0 y 100.' : field.years ? 'Escribe un número entero de años entre 1 y 30.' : 'Escribe un monto válido.';
      else next[field.key] = value;
    }
    setErrors(found);
    if (Object.keys(found).length === 0) onSave(next as unknown as Supuestos);
  }

  return (
    <Modal
      title="Supuestos de la cadena"
      wide
      onClose={onClose}
      foot={
        <>
          <button type="button" className="gw-btn gw-btn--text" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form="gw-inm-supuestos" className="gw-btn gw-btn--primary">
            Guardar supuestos
          </button>
        </>
      }
    >
      <form id="gw-inm-supuestos" className="gw-inm__form gw-inm__form--grid" onSubmit={submit} noValidate>
        {SUPUESTO_FIELDS.map((field) => (
          <Field key={field.key} label={field.label} hint={field.hint} error={errors[field.key]}>
            {(props) => <input {...props} className="gw-input gw-input--num" inputMode="decimal" value={draft[field.key]} onChange={(event) => setDraft({ ...draft, [field.key]: event.target.value })} />}
          </Field>
        ))}
      </form>
    </Modal>
  );
}
