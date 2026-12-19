import { useState } from 'react';
import { buildComparison, pricedBy, type ComparisonCell } from './board';
import { AlertasCondiciones } from './condiciones/AlertasCondiciones';
import { alertasDeInvitado, alertasGenerales, type AlertaCondicion } from './condiciones/alertas';
import { IconoDeAlertas } from './condiciones/ComparativoAlertas';
import { ConfirmAction } from './ConfirmAction';
import { formatItemQuantity, specText } from './format';
import { formatMoney, type Currency } from '../itemizado/money';
import { priceKey, type Prices } from '../itemizado/prices';
import { rentalText, type QuoteItem, type QuoteRequest } from './model';

type ComparisonPanelProps = {
  request: QuoteRequest;
  currency: Currency;
  /** Prices of the itemizado, to say what a price would replace. */
  prices: Prices;
  /** Writes the unit price of a quantity in the itemizado. Called only after the confirmation. */
  onUsePrice: (item: QuoteItem, price: number, inviteeName: string) => void;
  /** What happened the last time a price went to the itemizado. */
  notice: string | null;
  /** Alerts from the notes of the quotes: each one shows next to its supplier, the general ones above the table. */
  alertas?: readonly AlertaCondicion[];
  onDismissAlerta?: (alertaId: string) => void;
};

/** Items as rows, invitees as columns. The lowest price of each row is marked; no price is written «Sin precio», never 0. */
export function ComparisonPanel({ request, currency, prices, onUsePrice, notice, alertas = [], onDismissAlerta }: ComparisonPanelProps) {
  const comparison = buildComparison(request);
  const [abierto, setAbierto] = useState<string | null>(null);
  const delAbierto = abierto === null ? [] : alertasDeInvitado(alertas, abierto);
  const aMostrar = [...alertasGenerales(alertas), ...delAbierto];

  if (request.items.length === 0 || comparison.columns.length === 0) {
    return (
      <div className="gw-card gw-empty gw-empty--compact">
        <div>
          <h2>No hay nada que comparar</h2>
          <p className="gw-muted">{request.items.length === 0 ? 'Agrega ítems a la solicitud.' : 'Todos los invitados declinaron o todavía no hay invitados.'}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="gw-cot__stack">
      {notice && (
        <div className="gw-alert gw-alert--info" role="status">
          <span>{notice}</span>
        </div>
      )}
      {aMostrar.length > 0 && onDismissAlerta && (
        <AlertasCondiciones alertas={aMostrar} onDismiss={onDismissAlerta} titulo="Condiciones de las cotizaciones" />
      )}
      <div className="gw-card gw-cot__table-card">
        <div className="gw-cot__scroll" role="region" aria-label="Cuadro comparativo" tabIndex={0}>
          <table className="gw-cot__table gw-cot__compare">
            <thead>
              <tr>
                <th scope="col">Ítem</th>
                <th scope="col" className="gw-cot__num">
                  Cantidad
                </th>
                {comparison.columns.map((invitee) => (
                  <th key={invitee.id} scope="col" className="gw-cot__num">
                    <span>{invitee.name}</span>
                    <IconoDeAlertas
                      nombre={invitee.name}
                      alertas={alertasDeInvitado(alertas, invitee.id)}
                      abierto={abierto === invitee.id}
                      onToggle={() => setAbierto((actual) => (actual === invitee.id ? null : invitee.id))}
                    />
                    <span className="gw-cot__col-sub">{pricedBy(invitee, request.items)} de {request.items.length} con precio</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {comparison.rows.map(({ item, cells }) => (
                <tr key={item.id}>
                  <th scope="row">
                    {item.description}
                    <span className={item.spec.trim() === '' ? 'gw-muted gw-cot__col-sub' : 'gw-cot__col-sub'}>{specText(item)}</span>
                    {item.rental && <span className="gw-cot__col-sub">{rentalText(item.rental)}</span>}
                  </th>
                  <td className="gw-cot__num">
                    {formatItemQuantity(item.quantity)} <span className="gw-muted">{item.unit}</span>
                  </td>
                  {cells.map((cell) => (
                    <td key={cell.invitee.id} className={cell.lowest ? 'gw-cot__num is-lowest' : 'gw-cot__num'}>
                      <PriceCell cell={cell} item={item} currency={currency} current={item.link ? prices[priceKey(item.link.conditionId, item.link.qkey)] : undefined} onUse={onUsePrice} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {comparison.declined.length > 0 && <p className="gw-hint">Declinaron: {comparison.declined.map((invitee) => invitee.name).join(', ')}.</p>}
      <p className="gw-hint">Los precios están en {currency === 'CLP' ? 'pesos' : 'UF'}, la moneda del itemizado. No hay total por invitado: lo que falta no se suma como cero.</p>
    </div>
  );
}

type PriceCellProps = {
  cell: ComparisonCell;
  item: QuoteItem;
  currency: Currency;
  /** Unit price the itemizado already has for the linked quantity. */
  current: number | undefined;
  onUse: (item: QuoteItem, price: number, inviteeName: string) => void;
};

function PriceCell({ cell, item, currency, current, onUse }: PriceCellProps) {
  if (cell.price === null) return <span className="gw-muted">Sin precio</span>;
  const price = cell.price;
  const label = `${item.description}, ${cell.invitee.name}`;
  return (
    <div className="gw-cot__cell">
      <span className="gw-cot__amount">
        {formatMoney(price, currency)}
        {item.rental && <span className="gw-muted gw-cot__unit"> por {item.unit}</span>}
        {cell.lowest && <span className="gw-badge gw-badge--success gw-cot__lowest">Menor</span>}
      </span>
      {item.link && (
        <ConfirmAction
          triggerLabel="Usar este precio"
          triggerAriaLabel={`Usar este precio: ${label}`}
          dialogLabel={`Usar precio: ${label}`}
          tone="primary"
          message={
            current === undefined
              ? `¿Escribir ${formatMoney(price, currency)} como precio unitario de ${item.link.partida} en el itemizado?`
              : `¿Escribir ${formatMoney(price, currency)} como precio unitario de ${item.link.partida}? Reemplaza ${formatMoney(current, currency)} en el itemizado.`
          }
          confirmLabel="Usar precio"
          onConfirm={() => onUse(item, price, cell.invitee.name)}
        />
      )}
    </div>
  );
}
