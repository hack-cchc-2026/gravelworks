import { ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDay, relativeDay, type Day } from '../gestion/dates';
import { Modal } from '../gestion/Modal';
import { DIAS_CORTOS, DIAS_LARGOS, eventosDelMes, eventosPorDia, primeroDelMes, semanasDelMes, sumarMeses, tituloDelDia, tituloDelMes } from './eventos';
import { construirIcs } from './ics';
import { KIND_META, KIND_ORDER } from './tipos';
import type { EventKind, TableroEvent } from './types';

/** Events shown inside a day before «N más». */
const POR_DIA = 3;

type Props = {
  events: readonly TableroEvent[];
  today: Day;
  /** The name of the calendar in the file, and the start of its file name. */
  nombre: string;
  /** In the board of all the projects, each event says which project it belongs to. */
  mostrarProyecto?: boolean;
};

/** The saved file, built in the browser: nothing is sent anywhere. */
function descargar(events: readonly TableroEvent[], nombre: string, mes: Day) {
  const ics = construirIcs(events, { now: new Date(), nombre });
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${nombre.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'calendario'}-${mes.slice(0, 7)}.ics`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * A month of dates, Monday first. Each date has its kind written (a word and an icon, besides its color), and a click
 * opens its detail with a link to where it lives. On a phone the days only show small marks; the day chosen lists its
 * dates underneath, one per row.
 */
export function Calendario({ events, today, nombre, mostrarProyecto = true }: Props) {
  const [mes, setMes] = useState<Day>(primeroDelMes(today));
  const [dia, setDia] = useState<Day>(today);
  const [detalle, setDetalle] = useState<TableroEvent | null>(null);

  const semanas = semanasDelMes(mes);
  const visibles = eventosDelMes(events, mes);
  const porDia = eventosPorDia(visibles);
  const delDia = porDia.get(dia) ?? [];

  const ir = (nuevo: Day) => {
    setMes(primeroDelMes(nuevo));
    // The day chosen follows the month: today if it is there, otherwise its first day.
    setDia(primeroDelMes(nuevo) === primeroDelMes(today) ? today : primeroDelMes(nuevo));
  };

  return (
    <section className="gw-cal" aria-label="Calendario">
      <div className="gw-cal__bar">
        <h2 className="gw-cal__title" aria-live="polite">
          {tituloDelMes(mes)}
        </h2>
        <div className="gw-cal__nav">
          <button type="button" className="gw-btn gw-btn--sm" onClick={() => ir(today)}>
            Hoy
          </button>
          <button type="button" className="gw-icon-btn" aria-label="Mes anterior" onClick={() => ir(sumarMeses(mes, -1))}>
            <ChevronLeft aria-hidden="true" />
          </button>
          <button type="button" className="gw-icon-btn" aria-label="Mes siguiente" onClick={() => ir(sumarMeses(mes, 1))}>
            <ChevronRight aria-hidden="true" />
          </button>
        </div>
        <button type="button" className="gw-btn gw-btn--sm gw-cal__download" disabled={visibles.length === 0} onClick={() => descargar(visibles, nombre, mes)}>
          <Download aria-hidden="true" />
          Descargar .ics
        </button>
      </div>

      <ul className="gw-cal__legend" aria-label="Tipos de fecha">
        {KIND_ORDER.map((kind) => (
          <li key={kind} className={`gw-ev gw-ev--${kind}`}>
            <Marca kind={kind} />
            {KIND_META[kind].label}
          </li>
        ))}
      </ul>

      <table className="gw-cal__grid">
        <caption className="gw-sr-only">{`Fechas de ${tituloDelMes(mes)}`}</caption>
        <thead>
          <tr>
            {DIAS_CORTOS.map((corto, index) => (
              <th key={corto} scope="col" abbr={DIAS_LARGOS[index]}>
                {corto}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {semanas.map((semana) => (
            <tr key={semana[0]}>
              {semana.map((day) => {
                const lista = porDia.get(day) ?? [];
                const fuera = primeroDelMes(day) !== mes;
                return (
                  <td key={day} className={['gw-cal__day', fuera ? 'is-outside' : '', day === today ? 'is-today' : '', day === dia ? 'is-selected' : ''].filter(Boolean).join(' ')}>
                    <button
                      type="button"
                      className="gw-cal__num"
                      aria-pressed={day === dia}
                      aria-current={day === today ? 'date' : undefined}
                      aria-label={`${tituloDelDia(day)}${day === today ? ', hoy' : ''}, ${lista.length === 0 ? 'sin fechas' : lista.length === 1 ? '1 fecha' : `${lista.length} fechas`}`}
                      onClick={() => setDia(day)}
                    >
                      {Number(day.slice(8, 10))}
                    </button>
                    <ul className="gw-cal__chips">
                      {lista.slice(0, POR_DIA).map((event) => (
                        <li key={event.id}>
                          <button
                            type="button"
                            className={`gw-ev gw-ev--${event.kind} gw-cal__chip${event.done ? ' is-done' : ''}`}
                            aria-label={`${KIND_META[event.kind].label}${event.done ? ' (hecha)' : ''}: ${event.title}`}
                            title={event.title}
                            onClick={() => setDetalle(event)}
                          >
                            <Marca kind={event.kind} />
                            <span className="gw-cal__chip-text">{event.title}</span>
                          </button>
                        </li>
                      ))}
                      {lista.length > POR_DIA && (
                        <li>
                          <button type="button" className="gw-cal__more" onClick={() => setDia(day)}>
                            {`${lista.length - POR_DIA} más`}
                          </button>
                        </li>
                      )}
                    </ul>
                    {lista.length > 0 && (
                      <span className="gw-cal__marks" aria-hidden="true">
                        {lista.slice(0, 4).map((event) => (
                          <span key={event.id} className={`gw-ev gw-ev--${event.kind} gw-cal__mark`}>
                            <Marca kind={event.kind} />
                          </span>
                        ))}
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <div className="gw-card gw-card--pad gw-cal__agenda" aria-live="polite">
        <h3>
          {tituloDelDia(dia)} <span className="gw-muted">{relativeDay(today, dia)}</span>
        </h3>
        {delDia.length === 0 ? (
          <p className="gw-muted">No hay fechas este día.</p>
        ) : (
          <ul className="gw-cal__agenda-list">
            {delDia.map((event) => (
              <li key={event.id}>
                <button type="button" className={`gw-cal__agenda-item${event.done ? ' is-done' : ''}`} onClick={() => setDetalle(event)}>
                  <span className={`gw-ev gw-ev--${event.kind} gw-cal__kind`}>
                    <Marca kind={event.kind} />
                    {KIND_META[event.kind].label}
                  </span>
                  <span className="gw-cal__agenda-title">{event.title}</span>
                  {mostrarProyecto && <span className="gw-muted gw-cal__agenda-project">{event.projectName}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {detalle && <Detalle event={detalle} today={today} mostrarProyecto={mostrarProyecto} onClose={() => setDetalle(null)} />}
    </section>
  );
}

function Marca({ kind }: { kind: EventKind }) {
  const Icon = KIND_META[kind].icon;
  return <Icon className="gw-ev__icon" aria-hidden="true" />;
}

function Detalle({ event, today, mostrarProyecto, onClose }: { event: TableroEvent; today: Day; mostrarProyecto: boolean; onClose: () => void }) {
  return (
    <Modal
      title={event.title}
      onClose={onClose}
      foot={
        <>
          <button type="button" className="gw-btn gw-btn--text" onClick={onClose}>
            Cerrar
          </button>
          <Link to={event.to} className="gw-btn gw-btn--primary" onClick={onClose}>
            {destino(event.kind)}
          </Link>
        </>
      }
    >
      <div className="gw-cal__detail">
        <span className={`gw-ev gw-ev--${event.kind} gw-cal__kind`}>
          <Marca kind={event.kind} />
          {KIND_META[event.kind].label}
          {event.done ? ', hecha' : ''}
        </span>
        <p>
          <strong>{tituloDelDia(event.day)}</strong> <span className="gw-muted">({formatDay(event.day)}, {relativeDay(today, event.day)})</span>
        </p>
        {mostrarProyecto && <p>Proyecto: {event.projectName}</p>}
        {event.lines.map((line) => (
          <p key={line} className="gw-muted">
            {line}
          </p>
        ))}
      </div>
    </Modal>
  );
}

function destino(kind: EventKind): string {
  switch (kind) {
    case 'tarea':
      return 'Abrir la tarea en Gestión';
    case 'entregable':
      return 'Abrir en Entregables';
    case 'cotizacion':
      return 'Abrir en Cotizaciones';
    default:
      return 'Abrir en Gestión';
  }
}

