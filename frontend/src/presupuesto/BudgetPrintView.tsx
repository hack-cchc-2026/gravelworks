import { Printer, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { UOM_LABEL } from '../domain/quantityMatrix';
import { slug } from '../export/filenames';
import { formatMoney, type Currency } from '../itemizado/money';
import type { Prices } from '../itemizado/prices';
import { subtotalOf, type ItemRow } from '../itemizado/rows';
import { formatDate } from '../lib/format';
import { formatQuantityValue } from '../lib/quantities';
import type { NotasImprimibles } from '../notas/print';
import { rowTitle } from './csv';
import { useCompanyName } from './company';
import { groupSubtotal, startNumbers, subtotalLabel, type BudgetGroup } from './groups';
import { IVA_PERCENT, missingText, totalLabel, type OfferSummary, type Percentages } from './summary';
import './print.css';

const BODY_CLASS = 'gw-print-open';

/** Letter, 15 mm margins and the number of the page, only while this view is open: the rest of the app prints as usual. */
const PAGE_RULE = `@page { size: letter portrait; margin: 15mm; @bottom-right { content: 'Página ' counter(page) ' de ' counter(pages); font-size: 9pt; color: #6b6b6b; } }`;

export type BudgetPrintViewProps = {
  projectName: string;
  groups: readonly BudgetGroup[];
  prices: Prices;
  currency: Currency;
  percentages: Percentages;
  /** Percentage of gastos generales taken from the detail of the Gastos tab; nothing when the flat one is used. */
  ggPercent?: number | null;
  /** The notes of the budget (`notasParaImprimir`). They go after the summary, before the signatures. */
  notas?: NotasImprimibles;
  offer: OfferSummary;
  /** Rows left out of the total (pending or without price). */
  missing: number;
  onClose: () => void;
};

/**
 * The presupuesto as a printable document: a cover, the table grouped with its subtotals, the summary of the offer and
 * the signature lines. It opens over the screen as a preview and prints on its own (`window.print()`, so the person
 * saves it as PDF): `print.css` hides the rest of the page and sets Letter size, 15 mm margins and repeated headings.
 */
export function BudgetPrintView({ projectName, groups, prices, currency, percentages, ggPercent = null, notas = [], offer, missing, onClose }: BudgetPrintViewProps) {
  const [company, setCompany] = useCompanyName();
  // The day the document is made: it does not change while the view is open.
  const [today] = useState(() => formatDate(new Date().toISOString()));
  const titleId = useId();
  const companyId = useId();
  const toolbar = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.body.classList.add(BODY_CLASS);
    // The browser proposes the title of the page as the name of the PDF.
    const title = document.title;
    document.title = `${slug(projectName, 'proyecto')}-presupuesto`;
    input.current?.focus();
    return () => {
      document.body.classList.remove(BODY_CLASS);
      document.title = title;
    };
  }, [projectName]);

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    const stops = Array.from(toolbar.current?.querySelectorAll<HTMLElement>('input, button') ?? []);
    const first = stops[0];
    const last = stops[stops.length - 1];
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  const grouped = groups.length > 1;
  const allRows = groups.flatMap((group) => group.rows);
  const partial = missing > 0;
  const starts = startNumbers(groups);
  const money = (value: number) => formatMoney(value, currency);
  const unitLabel = currency === 'CLP' ? '$' : 'UF';

  return createPortal(
    <div className="gw-print" data-print-root role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={onKeyDown}>
      <style>{PAGE_RULE}</style>
      <div className="gw-print__toolbar" ref={toolbar}>
        <div className="gw-print__toolbar-title">
          <h2 id={titleId}>Vista previa del PDF</h2>
          <p className="gw-muted">Se imprime en tamaño Carta. En la ventana de impresión elige Guardar como PDF.</p>
        </div>
        <div className="gw-print__field">
          <label htmlFor={companyId}>Nombre de la constructora</label>
          <input
            ref={input}
            id={companyId}
            type="text"
            autoComplete="organization"
            className="gw-input gw-input--sm"
            value={company}
            onChange={(event) => setCompany(event.target.value)}
          />
        </div>
        <div className="gw-print__toolbar-actions">
          <button type="button" className="gw-btn" onClick={onClose}>
            <X aria-hidden="true" />
            Cerrar
          </button>
          <button type="button" className="gw-btn gw-btn--primary" onClick={() => window.print()}>
            <Printer aria-hidden="true" />
            Imprimir o guardar como PDF
          </button>
        </div>
      </div>

      <div className="gw-print__pages">
        <article className="gw-print__sheet" aria-label="Documento del presupuesto">
          <section className="gw-print__cover" aria-label="Portada">
            {company.trim() !== '' && <p className="gw-print__company">{company.trim()}</p>}
            <h1>{projectName}</h1>
            <p className="gw-print__kind">Presupuesto de la oferta</p>
            <p className="gw-print__date">{today}</p>
            <dl className="gw-print__figures">
              <div>
                <dt>Total sin IVA</dt>
                <dd>{money(offer.neto)}</dd>
              </div>
              <div>
                <dt>IVA ({IVA_PERCENT} %)</dt>
                <dd>{money(offer.iva)}</dd>
              </div>
              <div className="gw-print__figures-total">
                <dt>{partial ? 'Total parcial con IVA' : 'Total con IVA'}</dt>
                <dd>{money(offer.total)}</dd>
              </div>
            </dl>
            {partial && (
              <p className="gw-print__warning" role="note">
                Este presupuesto es parcial. {missingText(missing)} Un precio que falta no se cuenta como cero.
              </p>
            )}
          </section>

          <section className="gw-print__budget" aria-label="Presupuesto">
            <h2>Presupuesto</h2>
            <table className="gw-print__table">
              <thead>
                <tr>
                  <th scope="col">Ítem</th>
                  <th scope="col">Partida</th>
                  <th scope="col">Unidad</th>
                  <th scope="col" className="gw-print__num">
                    Cantidad
                  </th>
                  <th scope="col" className="gw-print__num">
                    Precio unitario ({unitLabel})
                  </th>
                  <th scope="col" className="gw-print__num">
                    Subtotal ({unitLabel})
                  </th>
                </tr>
              </thead>
              {groups.map((group, groupIndex) => {
                const subtotal = groupSubtotal(group, prices, currency);
                const unpriced = subtotal.missing === group.rows.length;
                return (
                  <tbody key={group.id}>
                    {grouped && (
                      <tr className="gw-print__group">
                        <th scope="colgroup" colSpan={5}>
                          {group.label}
                          {subtotal.missing > 0 && <span className="gw-print__partial"> · {unpriced ? 'sin precio' : subtotalLabel(subtotal.missing).toLowerCase()}</span>}
                        </th>
                        <td className="gw-print__num">{unpriced ? '—' : money(subtotal.amount)}</td>
                      </tr>
                    )}
                    {group.rows.map((row, rowIndex) => (
                      <PrintRow key={row.key} index={starts[groupIndex] + rowIndex + 1} row={row} title={rowTitle(row, allRows)} prices={prices} currency={currency} />
                    ))}
                  </tbody>
                );
              })}
            </table>

            <div className="gw-print__closing">
              <table className="gw-print__summary" aria-label="Resumen de la oferta">
                <tbody>
                  <SummaryLine label="Costo directo" amount={money(offer.directCost)} />
                  <SummaryLine label={ggPercent === null ? `Gastos generales (${percent(percentages.gg)} %)` : `Gastos generales (GG detallado: ${percent(ggPercent)} %)`} amount={money(offer.gg)} />
                  <SummaryLine label={`Utilidades (${percent(percentages.utilidades)} %)`} amount={money(offer.utilidades)} />
                  <SummaryLine label={`Imprevistos (${percent(percentages.imprevistos)} %)`} amount={money(offer.imprevistos)} />
                  <SummaryLine label="Neto" amount={money(offer.neto)} strong />
                  <SummaryLine label={`IVA (${IVA_PERCENT} %)`} amount={money(offer.iva)} />
                  <SummaryLine label={totalLabel(missing)} amount={money(offer.total)} total />
                </tbody>
              </table>
              {partial && <p className="gw-print__note">{missingText(missing)} Un precio que falta no se cuenta como cero.</p>}
            </div>

            {notas.length > 0 && (
              <section className="gw-print__notas" aria-label="Notas al presupuesto">
                <h2>Notas al presupuesto</h2>
                {notas.map((section) => (
                  <div key={section.heading}>
                    <h3>{section.heading}</h3>
                    <ol>
                      {section.items.map((nota) => (
                        <li key={nota.code}>
                          <span className="gw-print__notas-code">{nota.code}</span>
                          <p>
                            <strong>{nota.title}.</strong> {nota.text}
                            {nota.reference && <span className="gw-print__notas-ref"> Ver: {nota.reference}.</span>}
                          </p>
                        </li>
                      ))}
                    </ol>
                  </div>
                ))}
              </section>
            )}

            <div className="gw-print__signatures">
              <div>
                <span className="gw-print__line" aria-hidden="true" />
                <p>Preparado por</p>
              </div>
              <div>
                <span className="gw-print__line" aria-hidden="true" />
                <p>Revisado por</p>
              </div>
            </div>
          </section>
        </article>
      </div>
    </div>,
    document.body,
  );
}

const percentFormat = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2 });
const percent = (value: number) => percentFormat.format(value);

function SummaryLine({ label, amount, strong, total }: { label: string; amount: string; strong?: boolean; total?: boolean }) {
  return (
    <tr className={total ? 'gw-print__summary-total' : strong ? 'gw-print__summary-strong' : undefined}>
      <th scope="row">{label}</th>
      <td className="gw-print__num">{amount}</td>
    </tr>
  );
}

type PrintRowProps = { index: number; row: ItemRow; title: string; prices: Prices; currency: Currency };

function PrintRow({ index, row, title, prices, currency }: PrintRowProps) {
  const price = prices[row.key];
  const subtotal = subtotalOf(row, prices);
  const pending = row.pending !== null;
  return (
    <tr>
      <td className="gw-print__index">{index}</td>
      <th scope="row">
        {title}
        {pending && <span className="gw-print__pending">{row.pending}</span>}
      </th>
      <td>{UOM_LABEL[row.uom] ?? row.uom}</td>
      <td className="gw-print__num">{formatQuantityValue(row.value, row.uom)}</td>
      <td className="gw-print__num">{price === undefined ? 'Sin precio' : formatMoney(price, currency)}</td>
      <td className="gw-print__num">{subtotal === null ? (pending ? 'Pendiente' : 'Sin precio') : formatMoney(subtotal, currency)}</td>
    </tr>
  );
}
