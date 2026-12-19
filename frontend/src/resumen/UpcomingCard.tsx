import { Link } from 'react-router-dom';
import { formatDayShort, relativeDay, type Day } from './days';
import type { UpcomingItem } from './upcoming';

/** The nearest dates and tasks of the tender, each one with who is in charge and its state. */
export function UpcomingCard({ items, today }: { items: readonly UpcomingItem[]; today: Day }) {
  return (
    <section className="gw-card gw-card--pad gw-resumen__card gw-resumen__card--wide" aria-label="Próximas fechas y tareas">
      <div className="gw-resumen__head">
        <h2>Próximas fechas y tareas</h2>
      </div>
      <ul className="gw-resumen__rows">
        {items.map((item) => (
          <li key={item.id}>
            <Link to={item.to ?? '#'} className="gw-resumen__row">
              <span className="gw-resumen__when">
                <span className="gw-num">{formatDayShort(item.day)}</span>
                <span className="gw-muted">{relativeDay(today, item.day)}</span>
              </span>
              <span className="gw-resumen__what">
                <span className="gw-truncate">{item.label}</span>
                {item.who && <span className="gw-muted gw-truncate">{item.who}</span>}
              </span>
              {item.overdue && <span className="gw-badge gw-badge--danger">Vencida</span>}
              {item.estado && <span className="gw-badge">{item.estado}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
