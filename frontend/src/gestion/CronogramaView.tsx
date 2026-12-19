import type { CSSProperties } from 'react';
import { formatDay, type Day } from './dates';
import { ESTADO_LABEL, type GestionState } from './types';
import { armarCronograma } from './vistas';

/** Grid positions are data, so they go in as custom properties; the CSS reads them. */
const at = (vars: Record<string, number>) => vars as unknown as CSSProperties;

/** A bar and a point per task on the time line until the cierre, with today and the key dates as vertical lines. */
export function CronogramaView({ state, today }: { state: GestionState; today: Day }) {
  const crono = armarCronograma(state, today);

  return (
    <div className="gw-gest__view">
      <div className="gw-card gw-gest__crono-scroll">
        <div className="gw-gest__crono" role="group" aria-label="Cronograma" style={at({ '--crono-days': crono.dias, '--crono-rows': crono.filas })}>
          {crono.ticks.map((tick) => (
            <span key={tick.col} className="gw-gest__crono-tick gw-num" style={at({ '--col': tick.col, '--span': tick.span })} aria-hidden="true">
              {tick.label}
            </span>
          ))}

          {crono.lineas.map((linea) => (
            <span key={linea.id} className={`gw-gest__crono-line is-${linea.id}`} style={at({ '--col': linea.col })} aria-hidden="true" title={`${linea.label}: ${formatDay(linea.day)}`} />
          ))}

          {crono.marcas.map((marca) => {
            const open = marca.tarea.estado !== 'entregada';
            const persona = state.equipo.find((item) => item.id === marca.tarea.responsableId);
            return (
              <div key={marca.tarea.id} className="gw-gest__crono-row" style={at({ '--row': marca.row })}>
                <span className="gw-gest__crono-label" title={marca.tarea.titulo}>
                  <span className="gw-gest__crono-name">{marca.tarea.titulo}</span>
                  <span className="gw-muted gw-gest__crono-who">{persona?.nombre ?? marca.tarea.area}</span>
                </span>
                {open && marca.desde !== marca.hasta && (
                  <span className={marca.atrasada ? 'gw-gest__crono-bar is-late' : 'gw-gest__crono-bar'} style={at({ '--from': marca.desde, '--to': marca.hasta + 1 })} aria-hidden="true" />
                )}
                <span
                  className={`gw-gest__crono-mark is-${marca.tarea.estado}${marca.atrasada ? ' is-late' : ''}`}
                  style={at({ '--col': marca.col })}
                  role="img"
                  aria-label={`${marca.tarea.titulo}: ${ESTADO_LABEL[marca.tarea.estado]}, ${marca.atrasada ? 'vencida el' : 'fecha límite'} ${formatDay(marca.tarea.fecha)}`}
                />
              </div>
            );
          })}
        </div>
      </div>

      {crono.marcas.length === 0 && <p className="gw-muted">Ninguna tarea tiene fecha límite todavía.</p>}

      <ul className="gw-gest__legend" aria-label="Fechas clave">
        {crono.lineas.map((linea) => (
          <li key={linea.id}>
            <span className={`gw-gest__legend-line is-${linea.id}`} aria-hidden="true" />
            {linea.label}: <span className="gw-num">{formatDay(linea.day)}</span>
          </li>
        ))}
      </ul>

      {crono.sinFecha.length > 0 && (
        <section aria-label="Tareas sin fecha límite">
          <h3 className="gw-gest__group-title">Sin fecha límite</h3>
          <ul className="gw-gest__nodate">
            {crono.sinFecha.map((tarea) => (
              <li key={tarea.id}>
                {tarea.titulo} <span className="gw-muted">· {ESTADO_LABEL[tarea.estado]}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
