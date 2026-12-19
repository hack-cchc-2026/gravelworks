import { useId, useState } from 'react';
import { formatQuantityValue } from '../../lib/quantities';
import { formatMoney, type Currency } from '../money';
import { PriceInput } from '../PriceInput';
import type { Line, TenderLink, Totals } from './compute';
import type { Candidate } from './match';
import { parseQuantity } from './parse';

const NONE = '';
const MANUAL = '__manual__';

const numberFormat = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2 });
const signedFormat = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const shareFormat = new Intl.NumberFormat('es-CL', { style: 'percent', maximumFractionDigits: 0, signDisplay: 'exceptZero' });

const NOT_AVAILABLE = <span className="gw-muted">—</span>;

type LicitacionTableProps = {
  lines: readonly Line[];
  candidates: readonly Candidate[];
  currency: Currency;
  totals: Totals;
  /** True when a filter hides rows: the foot then says so. */
  filtered: boolean;
  onLink: (rowId: string, link: TenderLink | null) => void;
  /** Sets the unit price of the partida a row is linked to. */
  onItemPrice: (line: Line, value: number | null) => void;
  onManualPrice: (rowId: string, value: number | null) => void;
};

function quantityText(line: Line): string {
  if (line.quantity === null) return '—';
  if (line.linked) return formatQuantityValue(line.quantity, line.linked.uom);
  return numberFormat.format(line.quantity);
}

function differenceText(line: Line): string | null {
  if (line.difference === null) return null;
  const amount = signedFormat.format(line.difference);
  return line.differenceShare === null ? amount : `${amount} (${shareFormat.format(line.differenceShare)})`;
}

/** The measured quantity of a row with its own number, written by the person. */
function ManualQuantity({ label, value, onChange }: { label: string; value: number | null; onChange: (value: number | null) => void }) {
  const errorId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const invalid = draft !== null && draft.trim() !== '' && parseQuantity(draft) === null;
  const shown = draft ?? (value === null ? '' : numberFormat.format(value));

  function change(text: string) {
    setDraft(text);
    if (text.trim() === '') onChange(null);
    else {
      const parsed = parseQuantity(text);
      if (parsed !== null) onChange(parsed);
    }
  }

  return (
    <div className="gw-licitacion__manual">
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        className={`gw-input gw-input--sm gw-input--num${invalid ? ' gw-input--error' : ''}`}
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? errorId : undefined}
        value={shown}
        onChange={(event) => change(event.target.value)}
        onBlur={() => {
          if (!invalid) setDraft(null);
        }}
      />
      {invalid && (
        <p id={errorId} className="gw-field-error" role="alert">
          Escribe un número igual o mayor que 0.
        </p>
      )}
    </div>
  );
}

function LinkCell({ line, candidates, onLink }: { line: Line; candidates: readonly Candidate[]; onLink: LicitacionTableProps['onLink'] }) {
  const link = line.row.id;
  const value = line.linked ? line.linked.key : line.manual ? MANUAL : NONE;
  const auto = line.linked !== null && line.autoLink;
  return (
    <div className="gw-licitacion__link">
      <select
        className="gw-select gw-input--sm"
        aria-label={`Enlace de ${line.row.item} ${line.row.description}`.trim()}
        value={value}
        onChange={(event) => {
          const next = event.target.value;
          if (next === NONE) onLink(link, null);
          else if (next === MANUAL) onLink(link, { kind: 'manual', value: null });
          else onLink(link, { kind: 'row', key: next });
        }}
      >
        <option value={NONE}>Sin enlazar</option>
        <option value={MANUAL}>Cantidad manual</option>
        {candidates.map((candidate) => (
          <option key={candidate.key} value={candidate.key}>
            {candidate.label}
          </option>
        ))}
      </select>
      {auto && <span className="gw-badge gw-badge--info">Propuesto</span>}
    </div>
  );
}

/** The rows of the mandante's itemizado with what the plan measured for each, and the direct cost at the foot. */
export function LicitacionTable({ lines, candidates, currency, totals, filtered, onLink, onItemPrice, onManualPrice }: LicitacionTableProps) {
  return (
    <div className="gw-card gw-licitacion__card">
      <div className="gw-licitacion__scroll" role="region" aria-label="Tabla de la licitación" tabIndex={0}>
        <table className="gw-licitacion__table">
          <thead>
            <tr>
              <th scope="col">Ítem</th>
              <th scope="col">Descripción</th>
              <th scope="col">Unidad</th>
              <th scope="col">Enlace</th>
              <th scope="col" className="gw-licitacion__num">
                Cantidad
              </th>
              <th scope="col" className="gw-licitacion__num">
                Referencial
              </th>
              <th scope="col" className="gw-licitacion__num">
                Diferencia
              </th>
              <th scope="col" className="gw-licitacion__num">
                Precio unitario
              </th>
              <th scope="col" className="gw-licitacion__num">
                Subtotal
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => {
              const { row } = line;
              if (row.title) {
                return (
                  <tr key={row.id} className="gw-licitacion__title-row">
                    <th scope="row">{row.item}</th>
                    <th scope="colgroup" colSpan={8}>
                      {row.description}
                    </th>
                  </tr>
                );
              }
              const difference = differenceText(line);
              const name = `${row.item} ${row.description}`.trim();
              return (
                <tr key={row.id} className={line.unlinked ? 'gw-licitacion__row-item is-unlinked' : 'gw-licitacion__row-item'}>
                  <th scope="row" className="gw-licitacion__item">
                    {row.item}
                  </th>
                  <td className="gw-licitacion__description">
                    <div className="gw-licitacion__desc-box">
                    <span>{row.description}</span>
                    <span className="gw-licitacion__flags">
                      {line.unlinked && <span className="gw-badge gw-badge--warning">Sin enlazar</span>}
                      {line.unitMismatch && (
                        <span className="gw-badge gw-badge--warning" title={`El itemizado pide ${row.unit} y la cantidad enlazada está en ${line.quantityUnit}.`}>
                          Unidad distinta
                        </span>
                      )}
                      {line.pending !== null && (
                        <span className="gw-badge gw-badge--warning" title={line.pending}>
                          Falta medir
                        </span>
                      )}
                      {line.bigDifference && (
                        <span className="gw-badge gw-badge--warning" title="La cantidad medida difiere más de 10 % de la referencial.">
                          Diferencia alta
                        </span>
                      )}
                    </span>
                    </div>
                  </td>
                  <td>{row.unit}</td>
                  <td className="gw-licitacion__link-cell">
                    <LinkCell line={line} candidates={candidates} onLink={onLink} />
                  </td>
                  <td className="gw-licitacion__num">
                    {line.manual ? (
                      <ManualQuantity
                        label={`Cantidad manual de ${name}`}
                        value={line.quantity}
                        onChange={(value) => onLink(row.id, { kind: 'manual', value })}
                      />
                    ) : (
                      quantityText(line)
                    )}
                  </td>
                  <td className="gw-licitacion__num">{row.reference === null ? NOT_AVAILABLE : numberFormat.format(row.reference)}</td>
                  <td className={line.bigDifference ? 'gw-licitacion__num gw-licitacion__diff is-big' : 'gw-licitacion__num gw-licitacion__diff'}>
                    {difference ?? NOT_AVAILABLE}
                  </td>
                  <td className="gw-licitacion__num">
                    {line.unlinked ? (
                      NOT_AVAILABLE
                    ) : line.linked ? (
                      <PriceInput label={`Precio unitario de ${name}`} value={line.price} onChange={(value) => onItemPrice(line, value)} />
                    ) : (
                      <PriceInput label={`Precio unitario de ${name}`} value={line.price} onChange={(value) => onManualPrice(row.id, value)} />
                    )}
                  </td>
                  <td className="gw-licitacion__num">
                    {line.unlinked || line.quantity === null ? (
                      NOT_AVAILABLE
                    ) : line.subtotal === null ? (
                      <span className="gw-muted">Sin precio</span>
                    ) : (
                      formatMoney(line.subtotal, currency)
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" colSpan={8}>
                Costo directo
              </th>
              <td className="gw-licitacion__num gw-licitacion__total">{formatMoney(totals.directCost, currency)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="gw-licitacion__note gw-muted" aria-live="polite">
        {totals.unlinked > 0 && <span>{totals.unlinked === 1 ? '1 fila sin enlazar no suma.' : `${totals.unlinked} filas sin enlazar no suman.`} </span>}
        {totals.incomplete > 0 && (
          <span>{totals.incomplete === 1 ? '1 fila enlazada aún no tiene cantidad o precio y no suma.' : `${totals.incomplete} filas enlazadas aún no tienen cantidad o precio y no suman.`} </span>
        )}
        {filtered && <span>El total incluye las filas ocultas por el filtro.</span>}
      </p>
    </div>
  );
}
