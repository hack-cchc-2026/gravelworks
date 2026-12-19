import { Copy, Plus, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { formatAmount, formatMoney, priceToText, type Currency } from '../itemizado/money';
import {
  APU_LINE_TYPES,
  APU_TYPE_LABEL,
  apuTotal,
  apuTotalsByType,
  lineSubtotal,
  newLine,
  type Apu,
  type ApuLine,
  type ApuLineType,
} from './apu';
import { AMOUNT_ERROR, parseAmount } from './amounts';
import type { Reference } from './examples';
import { NumberInput } from './NumberInput';

/** A row the APU can be copied to: same unit as this one. */
export type CopyTarget = { key: string; title: string; hasApu: boolean };

type ApuEditorProps = {
  title: string;
  /** Unit of the partida, as shown ("m³"). The APU is the cost of one of them. */
  unit: string;
  apu: Apu | undefined;
  currency: Currency;
  copyTargets: readonly CopyTarget[];
  /** References for the unit of this row. They are offered only while the APU has no lines. */
  references: readonly Reference[];
  makeId: () => string;
  /** The new APU, or `null` when its last line is gone. */
  onChange: (apu: Apu | null) => void;
  onCopy: (targetKey: string) => void;
  /** Starts the APU from a reference. Only called when the person asks for it. */
  onUseReference: (referenceId: string) => void;
};

/** The lines of the APU of one row, in four groups, with the total that becomes the unit price. */
export function ApuEditor({ title, unit, apu, currency, copyTargets, references, makeId, onChange, onCopy, onUseReference }: ApuEditorProps) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const [target, setTarget] = useState('');
  const [copied, setCopied] = useState<string | null>(null);
  const [reference, setReference] = useState('');
  const lines = apu?.lines ?? [];
  const totals = apuTotalsByType(apu, currency);
  const chosen = copyTargets.find((candidate) => candidate.key === target);

  function update(id: string, patch: Partial<ApuLine>) {
    onChange({ ...apu, lines: lines.map((line) => (line.id === id ? { ...line, ...patch } : line)) });
  }

  function remove(id: string) {
    setConfirming(null);
    const left = lines.filter((line) => line.id !== id);
    onChange(left.length > 0 ? { ...apu, lines: left } : null);
  }

  function copy() {
    if (!chosen) return;
    onCopy(chosen.key);
    setCopied(chosen.title);
  }

  return (
    <section className="gw-presupuesto__apu" aria-label={`APU de ${title}`}>
      <div className="gw-presupuesto__apu-head">
        <div>
          <h3>APU de {title}</h3>
          <p className="gw-muted">Lo que cuesta producir 1 {unit}. El total es el precio unitario de la fila.</p>
          {apu?.origin && <p className="gw-presupuesto__origin">{apu.origin}</p>}
        </div>
        <div className="gw-presupuesto__copy">
          <select
            className="gw-select gw-input--sm"
            aria-label="Copiar a la fila"
            value={target}
            disabled={copyTargets.length === 0 || lines.length === 0}
            onChange={(event) => {
              setTarget(event.target.value);
              setCopied(null);
            }}
          >
            <option value="">{copyTargets.length === 0 ? `No hay otra fila en ${unit}` : 'Elige una fila'}</option>
            {copyTargets.map((candidate) => (
              <option key={candidate.key} value={candidate.key}>
                {candidate.title}
                {candidate.hasApu ? ' (reemplaza su APU)' : ''}
              </option>
            ))}
          </select>
          <button type="button" className="gw-btn gw-btn--sm" disabled={!chosen} onClick={copy}>
            <Copy aria-hidden="true" />
            Duplicar APU
          </button>
        </div>
      </div>
      <p className="gw-presupuesto__copied gw-muted" role="status">
        {copied !== null && `APU copiado a ${copied}.`}
      </p>

      {lines.length === 0 && references.length > 0 && (
        <div className="gw-presupuesto__reference">
          <select className="gw-select gw-input--sm" aria-label="Partir de una referencia" value={reference} onChange={(event) => setReference(event.target.value)}>
            <option value="">Partir de una referencia</option>
            {references.map((option) => (
              <option key={option.id} value={option.id}>
                {option.title} (ejemplo)
              </option>
            ))}
          </select>
          <button type="button" className="gw-btn gw-btn--sm" disabled={reference === ''} onClick={() => onUseReference(reference)}>
            Usar referencia
          </button>
          <span className="gw-muted">Son valores de ejemplo: ajústalos antes de usarlos.</span>
        </div>
      )}

      {APU_LINE_TYPES.map((type) => (
        <LineGroup
          key={type}
          type={type}
          lines={lines.filter((line) => line.type === type)}
          subtotal={totals[type]}
          currency={currency}
          confirming={confirming}
          onAdd={() => onChange({ ...apu, lines: [...lines, newLine(makeId(), type)] })}
          onUpdate={update}
          onAskRemove={setConfirming}
          onCancelRemove={() => setConfirming(null)}
          onRemove={remove}
        />
      ))}

      <p className="gw-presupuesto__apu-total">
        <span>Precio unitario</span>
        <strong className="gw-num">
          {formatMoney(apuTotal(apu, currency), currency)} por {unit}
        </strong>
      </p>
    </section>
  );
}

type LineGroupProps = {
  type: ApuLineType;
  lines: ApuLine[];
  subtotal: number;
  currency: Currency;
  confirming: string | null;
  onAdd: () => void;
  onUpdate: (id: string, patch: Partial<ApuLine>) => void;
  onAskRemove: (id: string) => void;
  onCancelRemove: () => void;
  onRemove: (id: string) => void;
};

function LineGroup({ type, lines, subtotal, currency, confirming, onAdd, onUpdate, onAskRemove, onCancelRemove, onRemove }: LineGroupProps) {
  const label = APU_TYPE_LABEL[type];
  return (
    <div className="gw-presupuesto__group">
      <div className="gw-presupuesto__group-head">
        <h4>{label}</h4>
        <span className="gw-num gw-muted">{formatMoney(subtotal, currency)}</span>
        <button type="button" className="gw-btn gw-btn--text gw-btn--sm" onClick={onAdd} aria-label={`Agregar línea de ${label}`}>
          <Plus aria-hidden="true" />
          Agregar línea
        </button>
      </div>
      {lines.length > 0 && (
        <table className="gw-presupuesto__lines">
          <caption className="gw-sr-only">{label}</caption>
          <thead>
            <tr>
              <th scope="col">Descripción</th>
              <th scope="col">Unidad</th>
              <th scope="col" className="gw-presupuesto__num">
                Rendimiento
              </th>
              <th scope="col" className="gw-presupuesto__num">
                Precio unitario
              </th>
              <th scope="col" className="gw-presupuesto__num">
                Subtotal
              </th>
              <th scope="col">
                <span className="gw-sr-only">Acciones</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => (
              <LineRow
                key={line.id}
                line={line}
                label={label}
                currency={currency}
                asking={confirming === line.id}
                onUpdate={(patch) => onUpdate(line.id, patch)}
                onAskRemove={() => onAskRemove(line.id)}
                onCancelRemove={onCancelRemove}
                onRemove={() => onRemove(line.id)}
              />
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

type LineRowProps = {
  line: ApuLine;
  label: string;
  currency: Currency;
  asking: boolean;
  onUpdate: (patch: Partial<ApuLine>) => void;
  onAskRemove: () => void;
  onCancelRemove: () => void;
  onRemove: () => void;
};

function LineRow({ line, label, currency, asking, onUpdate, onAskRemove, onCancelRemove, onRemove }: LineRowProps) {
  const questionId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const name = line.description.trim() === '' ? `la línea de ${label}` : `«${line.description.trim()}»`;
  const described = line.description.trim() === '' ? label : line.description.trim();

  useEffect(() => {
    if (asking) cancelRef.current?.focus();
  }, [asking]);

  return (
    <>
      <tr>
        <td>
          <input
            type="text"
            className="gw-input gw-input--sm"
            aria-label={`Descripción de la línea de ${label}`}
            autoComplete="off"
            value={line.description}
            onChange={(event) => onUpdate({ description: event.target.value })}
          />
        </td>
        <td>
          <input
            type="text"
            className="gw-input gw-input--sm gw-presupuesto__unit-input"
            aria-label={`Unidad de ${described}`}
            autoComplete="off"
            value={line.unit}
            onChange={(event) => onUpdate({ unit: event.target.value })}
          />
        </td>
        <td className="gw-presupuesto__num">
          <NumberInput
            label={`Rendimiento de ${described}`}
            value={line.yield}
            parse={parseAmount}
            format={priceToText}
            error={AMOUNT_ERROR}
            onChange={(value) => onUpdate({ yield: value })}
          />
        </td>
        <td className="gw-presupuesto__num">
          <NumberInput
            label={`Precio unitario de ${described}`}
            value={line.price}
            parse={parseAmount}
            format={priceToText}
            error={AMOUNT_ERROR}
            onChange={(value) => onUpdate({ price: value })}
          />
        </td>
        <td className="gw-presupuesto__num gw-presupuesto__subtotal">{formatAmount(lineSubtotal(line, currency), currency)}</td>
        <td className="gw-presupuesto__line-action">
          <button
            type="button"
            className="gw-icon-btn gw-icon-btn--sm"
            aria-label={`Borrar ${described}`}
            aria-expanded={asking}
            onClick={onAskRemove}
          >
            <Trash2 aria-hidden="true" />
          </button>
        </td>
      </tr>
      {asking && (
        <tr className="gw-presupuesto__confirm-row">
          <td colSpan={6}>
            <div
              role="alertdialog"
              aria-label="Borrar línea"
              aria-describedby={questionId}
              className="gw-presupuesto__confirm"
              onKeyDown={(event) => {
                if (event.key !== 'Escape') return;
                event.stopPropagation();
                onCancelRemove();
              }}
            >
              <p id={questionId}>¿Borrar {name}? No se puede deshacer.</p>
              <div className="gw-presupuesto__confirm-actions">
                <button ref={cancelRef} type="button" className="gw-btn gw-btn--sm" onClick={onCancelRemove}>
                  Cancelar
                </button>
                <button type="button" className="gw-btn gw-btn--sm gw-btn--danger-solid" onClick={onRemove}>
                  Borrar línea
                </button>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
