import { useId, useState } from 'react';
import { pricedBy, priceOf } from './board';
import { CondicionesNotas } from './condiciones/CondicionesNotas';
import { formatDay, isDay, todayOf, type Day } from './dates';
import { formatItemQuantity, specText } from './format';
import { STATUS_LABEL, type QuoteRequest } from './model';
import { QuotePriceInput } from './QuotePriceInput';
import { plural } from '../lib/format';

type PricesPanelProps = {
  request: QuoteRequest;
  onPrice: (inviteeId: string, itemId: string, value: number | null) => void;
  onReceivedAt: (inviteeId: string, day: Day | null) => void;
  /** Notes of the quote of an invitee. Without it the notes area is not shown. */
  projectId?: string;
  onNotes?: (inviteeId: string, notes: string) => void;
};

/** The unit prices one invitee gave, item by item, and the day they were received. One invitee at a time. */
export function PricesPanel({ request, onPrice, onReceivedAt, projectId, onNotes }: PricesPanelProps) {
  const pickerId = useId();
  const dateId = useId();
  const [chosen, setChosen] = useState<string | null>(null);
  const invitee = request.invitees.find((candidate) => candidate.id === chosen) ?? request.invitees.find((candidate) => candidate.status !== 'declino') ?? request.invitees[0];

  if (request.invitees.length === 0 || request.items.length === 0) {
    return (
      <div className="gw-card gw-empty gw-empty--compact">
        <div>
          <h2>Todavía no hay precios que anotar</h2>
          <p className="gw-muted">
            {request.items.length === 0 ? 'Agrega los ítems de la solicitud' : 'Invita a alguien'}
            {request.items.length === 0 && request.invitees.length === 0 ? ' y a quienes cotizan' : ''}
            {' '}
            para anotar lo que cotizan.
          </p>
        </div>
      </div>
    );
  }

  const declined = invitee.status === 'declino';
  return (
    <div className="gw-cot__stack">
      <div className="gw-cot__toolbar">
        <div className="gw-field gw-cot__inline-field">
          <label className="gw-label" htmlFor={pickerId}>
            Invitado
          </label>
          <select id={pickerId} className="gw-select" value={invitee.id} onChange={(event) => setChosen(event.target.value)}>
            {request.invitees.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {candidate.name} ({STATUS_LABEL[candidate.status]})
              </option>
            ))}
          </select>
        </div>
        <div className="gw-field gw-cot__inline-field">
          <label className="gw-label" htmlFor={dateId}>
            Fecha de recepción
          </label>
          <input
            id={dateId}
            type="date"
            className="gw-input"
            disabled={declined}
            value={invitee.receivedAt ?? ''}
            onChange={(event) => onReceivedAt(invitee.id, isDay(event.target.value) ? event.target.value : null)}
          />
        </div>
        <span className="gw-muted gw-cot__toolbar-note" role="status">
          {declined ? 'Declinó: no cotiza.' : `${pricedBy(invitee, request.items)} de ${plural(request.items.length, 'ítem', 'ítems')} con precio`}
          {invitee.receivedAt && !declined ? ` · Recibido el ${formatDay(invitee.receivedAt)}` : ''}
        </span>
      </div>

      <div className="gw-card gw-cot__table-card">
        <div className="gw-cot__scroll" role="region" aria-label={`Precios de ${invitee.name}`} tabIndex={0}>
          <table className="gw-cot__table">
            <thead>
              <tr>
                <th scope="col">Ítem</th>
                <th scope="col">Especificación</th>
                <th scope="col">Unidad</th>
                <th scope="col" className="gw-cot__num">
                  Cantidad
                </th>
                <th scope="col" className="gw-cot__num">
                  Precio unitario
                </th>
              </tr>
            </thead>
            <tbody>
              {request.items.map((item) => (
                <tr key={item.id}>
                  <th scope="row">{item.description}</th>
                  <td className={item.spec.trim() === '' ? 'gw-muted' : undefined}>{specText(item)}</td>
                  <td>{item.unit}</td>
                  <td className="gw-cot__num">{formatItemQuantity(item.quantity)}</td>
                  <td className="gw-cot__num">
                    <QuotePriceInput
                      key={`${invitee.id}:${item.id}`}
                      label={`Precio unitario de ${invitee.name} para ${item.description}`}
                      value={priceOf(invitee, item.id) ?? undefined}
                      disabled={declined}
                      onChange={(value) => onPrice(invitee.id, item.id, value)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {projectId !== undefined && onNotes && (
        <div className="gw-card gw-card--pad">
          <CondicionesNotas key={invitee.id} projectId={projectId} invitee={invitee} today={todayOf()} disabled={declined} onNotes={(notes) => onNotes(invitee.id, notes)} />
        </div>
      )}
      <p className="gw-hint">Al escribir el primer precio, el invitado pasa a «Cotizó». Un ítem sin precio queda sin precio, no en cero.</p>
    </div>
  );
}
