import { daysLeftText, progressText, urgentText, type Board } from './board';
import { daysBetween, formatDay } from './dates';
import { specText } from './format';
import { INVITEE_NOUN, STATUS_LABEL, type Invitee, type QuoteRequest } from './model';
import { plural } from '../lib/format';

/** Per request: how many items have a price, what is missing, who has not answered and how many days are left. */
export function BoardPanel({ request, board }: { request: QuoteRequest; board: Board }) {
  const noun = INVITEE_NOUN[request.kind];
  const overdue = board.daysLeft < 0;
  const reviewDays = daysBetween(request.responseDeadline, request.closingDate);

  return (
    <div className="gw-cot__board">
      {board.nobodyCanQuote && (
        <div className="gw-alert gw-alert--warning" role="alert">
          <span>Nadie puede cotizar: todos los {noun.plural} declinaron o no respondieron. Invita a otros.</span>
        </div>
      )}
      {board.urgent && (
        <div className="gw-alert gw-alert--warning" role="alert">
          <span>{urgentText(board)}</span>
        </div>
      )}
      {request.invitees.length === 0 && (
        <div className="gw-alert gw-alert--info">
          <span>Todavía no invitas a nadie. Agrega {noun.plural} en la sección Invitados.</span>
        </div>
      )}

      <section className="gw-card gw-card--pad gw-cot__stats" aria-label="Resumen">
        <div className="gw-cot__stat">
          <span className="gw-muted">Con precio</span>
          <strong className="gw-num">{progressText(board)}</strong>
        </div>
        <div className="gw-cot__stat">
          <span className="gw-muted">Plazo de respuesta</span>
          <strong className={overdue ? 'gw-cot__late' : undefined}>{daysLeftText(board.daysLeft)}</strong>
          <span className="gw-muted gw-cot__stat-sub">{formatDay(request.responseDeadline)}</span>
        </div>
        <div className="gw-cot__stat">
          <span className="gw-muted">Confirmación</span>
          <strong>{formatDay(request.confirmBy)}</strong>
        </div>
        <div className="gw-cot__stat">
          <span className="gw-muted">Cierre de la licitación</span>
          <strong>{formatDay(request.closingDate)}</strong>
          <span className="gw-muted gw-cot__stat-sub">{plural(reviewDays, 'día', 'días')} para revisar</span>
        </div>
      </section>

      <div className="gw-cot__columns">
        <section className="gw-card gw-card--pad" aria-labelledby="gw-cot-missing">
          <h2 id="gw-cot-missing">Falta precio</h2>
          {board.totalItems === 0 ? (
            <p className="gw-muted">La solicitud no tiene ítems. Agrégalos en la sección Ítems.</p>
          ) : board.missing.length === 0 ? (
            <p className="gw-muted">Todos los ítems tienen precio de al menos un invitado.</p>
          ) : (
            <ul className="gw-cot__plain" aria-label="Ítems sin precio">
              {board.missing.map((item) => (
                <li key={item.id}>
                  <span>{item.description}</span>
                  <span className="gw-muted"> · {specText(item)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="gw-card gw-card--pad" aria-labelledby="gw-cot-people">
          <h2 id="gw-cot-people">Invitados</h2>
          <PeopleGroup title="Sin respuesta" people={board.unanswered} empty="Todos respondieron." show={request.invitees.length > 0} />
          <PeopleGroup title="Confirmaron y falta su cotización" people={board.awaiting} empty="Ninguno." show={request.invitees.length > 0} />
          <PeopleGroup title="Declinaron" people={board.declined} empty="Ninguno." show={request.invitees.length > 0} />
        </section>
      </div>
    </div>
  );
}

function PeopleGroup({ title, people, empty, show }: { title: string; people: Invitee[]; empty: string; show: boolean }) {
  if (!show) return null;
  return (
    <div className="gw-cot__group">
      <h3>
        {title} <span className="gw-badge">{people.length}</span>
      </h3>
      {people.length === 0 ? (
        <p className="gw-muted">{empty}</p>
      ) : (
        <ul className="gw-cot__plain" aria-label={title}>
          {people.map((invitee) => (
            <li key={invitee.id}>
              <span>{invitee.name}</span>
              <span className="gw-muted">
                {' '}
                · {STATUS_LABEL[invitee.status]}
                {invitee.contact ? ` · ${invitee.contact}` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
