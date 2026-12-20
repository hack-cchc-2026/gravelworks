import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import type { ItemOut } from '../api/estudio';
import { valuationGap, VALUATION_GAP_LABEL, type BudgetOut, type Currency, type ValuedItem } from '../api/propuesta';
import { paths } from '../app/paths';
import { formatMoney, formatPct, formatQuantity, formatUnitPrice, NO_FIGURE, STUDY_STATUS_LABEL, STUDY_STATUS_TONE } from '../propuesta/format';

type Props = {
  projectId: string;
  /** Every partida of the study, in order. */
  items: ItemOut[];
  /** The working budget valued by the server; `null` while none was saved (no unit price assigned yet). */
  budget: BudgetOut | null;
};

/** A partida with the valuation the server gave it, or with none when there is no budget yet. */
const rowsOf = (items: ItemOut[], budget: BudgetOut | null): ValuedItem[] =>
  budget
    ? budget.items
    : items.map((item) => ({ item, pricing: null, price: null, unit_price: null, subtotal: null, issue: null }));

/** Partidas grouped by chapter, in the order of the itemizado. */
function byChapter(rows: ValuedItem[]): { chapter: string | null; rows: ValuedItem[] }[] {
  const groups: { chapter: string | null; rows: ValuedItem[] }[] = [];
  for (const row of rows) {
    const chapter = row.item.chapter ?? null;
    const last = groups.at(-1);
    if (last && last.chapter === chapter) last.rows.push(row);
    else groups.push({ chapter, rows: [row] });
  }
  return groups;
}

/**
 * The itemizado of the study as the backend values it (`GET /study/budget`): each partida of the mandante with its
 * quantity, its state, its unit price and its subtotal, and the totals at the foot. Prices and amounts come from the
 * server; this screen only shows them. What has no figure reads «—», never 0.
 */
export function EstudioItemizado({ projectId, items, budget }: Props) {
  const rows = rowsOf(items, budget);
  const currency: Currency = budget?.currency ?? 'UF';
  const valued = rows.filter((row) => row.subtotal !== null).length;
  const unapproved = rows.some((row) => row.subtotal !== null && row.item.review.approval !== 'aprobado');
  const groups = byChapter(rows);

  return (
    <>
      <p className="gw-muted gw-itemizado__summary">
        {valued} de {rows.length} partidas valorizadas · precios en {currency}.
        {unapproved && ' Cantidades propuestas, sin aprobación profesional: el presupuesto es un borrador.'}{' '}
        <Link to={paths.propuesta(projectId)}>Ver la propuesta</Link>
      </p>
      <div className="gw-card gw-itemizado">
        <div className="gw-itemizado__scroll gw-itemizado__scroll--page" role="region" aria-label="Tabla del itemizado" tabIndex={0}>
          <table className="gw-itemizado__table gw-itemizado__table--compact">
            <thead>
              <tr>
                <th scope="col" className="gw-itemizado__fit">
                  Ítem
                </th>
                <th scope="col" className="gw-itemizado__name">
                  Partida
                </th>
                <th scope="col" className="gw-itemizado__fit">
                  Unidad
                </th>
                <th scope="col" className="gw-itemizado__num gw-itemizado__fit">
                  Cantidad
                </th>
                <th scope="col" className="gw-itemizado__fit">
                  Estado
                </th>
                <th scope="col" className="gw-itemizado__num gw-itemizado__fit">
                  Precio unitario ({currency})
                </th>
                <th scope="col" className="gw-itemizado__num gw-itemizado__subtotal-col">
                  Subtotal ({currency})
                </th>
              </tr>
            </thead>
            <tbody>
              {groups.map((group, index) => (
                <Fragment key={`${index}-${group.chapter ?? 'sin'}`}>
                  {group.chapter && (
                    <tr className="gw-itemizado__group">
                      <th scope="colgroup" colSpan={7}>
                        {group.chapter}
                      </th>
                    </tr>
                  )}
                  {group.rows.map((row) => (
                    <PartidaRow key={row.item.id} row={row} budget={budget} currency={currency} />
                  ))}
                </Fragment>
              ))}
            </tbody>
            <tfoot>
              <Total label="Costo directo" value={budget?.direct_cost ?? null} currency={currency} strong />
              {budget && (
                <>
                  <Total label={`Gastos generales (${formatPct(budget.general_expenses_pct)})`} value={budget.general_expenses} currency={currency} />
                  <Total label={`Utilidades (${formatPct(budget.profit_pct)})`} value={budget.profit} currency={currency} />
                  <Total label="Total neto" value={budget.net} currency={currency} />
                  <Total label={`IVA (${formatPct(budget.vat_pct)})`} value={budget.vat} currency={currency} />
                  <Total label="Total con IVA" value={budget.total} currency={currency} strong />
                </>
              )}
            </tfoot>
          </table>
        </div>
      </div>
    </>
  );
}

function PartidaRow({ row, budget, currency }: { row: ValuedItem; budget: BudgetOut | null; currency: Currency }) {
  const { item } = row;
  const quantity = item.review.quantity;
  const gap = budget ? valuationGap(row, budget) : 'needs_price';
  return (
    <tr className={quantity === null ? 'gw-itemizado__row is-pending' : 'gw-itemizado__row'}>
      <td className="gw-itemizado__fit">{item.code}</td>
      <th scope="row" className="gw-itemizado__name">
        <div className="gw-itemizado__cell">
          <span className="gw-itemizado__title">{item.description}</span>
        </div>
      </th>
      <td className="gw-itemizado__fit">{item.unit}</td>
      <td className="gw-itemizado__num gw-itemizado__fit">{quantity === null ? NO_FIGURE : formatQuantity(quantity)}</td>
      <td className="gw-itemizado__fit">
        <span className={`gw-badge ${STUDY_STATUS_TONE[item.review.status]}`}>{STUDY_STATUS_LABEL[item.review.status]}</span>
      </td>
      <td className="gw-itemizado__num gw-itemizado__fit">{formatUnitPrice(row.unit_price, currency)}</td>
      <td className="gw-itemizado__num">
        {row.subtotal !== null ? (
          formatMoney(row.subtotal, currency)
        ) : quantity === null ? (
          <span className="gw-muted">{NO_FIGURE}</span>
        ) : (
          <span className="gw-muted">{gap ? VALUATION_GAP_LABEL[gap] : NO_FIGURE}</span>
        )}
      </td>
    </tr>
  );
}

function Total({ label, value, currency, strong = false }: { label: string; value: string | null; currency: Currency; strong?: boolean }) {
  return (
    <tr className={strong ? 'gw-itemizado__total-row' : 'gw-itemizado__row'}>
      <th scope="row" colSpan={6}>
        {label}
      </th>
      <td className={strong ? 'gw-itemizado__num gw-itemizado__total' : 'gw-itemizado__num'}>{formatMoney(value, currency)}</td>
    </tr>
  );
}
