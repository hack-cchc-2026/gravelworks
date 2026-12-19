import { formatQuantity, NOT_MEASURED } from '../../lib/quantities';
import type { Currency } from '../../itemizado/money';
import type { EffectRow } from './effect';
import { formatPercent, formatSignedMoney, formatSignedQuantity } from './format';
import { UOM_LABEL } from '../../domain/quantityMatrix';

/** Before and after of each quantity of a partida, with the difference and what it does to the direct cost. */
export function EffectTable({ rows, currency, label }: { rows: readonly EffectRow[]; currency: Currency; label: string }) {
  return (
    <div className="gw-acl__scroll" role="region" aria-label={label} tabIndex={0}>
      <table className="gw-acl__table">
        <thead>
          <tr>
            <th scope="col">Cantidad</th>
            <th scope="col" className="gw-acl__num">
              Antes
            </th>
            <th scope="col" className="gw-acl__num">
              Después
            </th>
            <th scope="col" className="gw-acl__num">
              Diferencia
            </th>
            <th scope="col" className="gw-acl__num">
              Costo directo
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.qkey}>
              <th scope="row">
                {row.quantityName} <span className="gw-muted">({UOM_LABEL[row.uom] ?? row.uom})</span>
              </th>
              <td className="gw-acl__num">{formatQuantity(row.before, row.uom)}</td>
              <td className="gw-acl__num">{formatQuantity(row.after, row.uom)}</td>
              <td className="gw-acl__num">
                {row.diff === null ? (
                  NOT_MEASURED
                ) : (
                  <>
                    {formatSignedQuantity(row.diff, row.uom)} {UOM_LABEL[row.uom] ?? row.uom}
                    {row.percent !== null && row.diff !== 0 && <span className="gw-muted gw-acl__percent"> {formatPercent(row.percent)}</span>}
                  </>
                )}
              </td>
              <td className="gw-acl__num">
                {row.costDelta !== null ? (
                  formatSignedMoney(row.costDelta, currency)
                ) : row.diff !== null && row.price === null ? (
                  <span className="gw-muted">Sin precio</span>
                ) : (
                  NOT_MEASURED
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
