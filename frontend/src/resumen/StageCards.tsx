import { Link } from 'react-router-dom';
import { KIND_LABEL } from '../conditions/catalog';
import { formatMoney } from '../itemizado/money';
import { plural } from '../lib/format';
import { resumenLinks } from './links';
import { MeterLine } from './Meter';
import type { LicitarProgress, MedirProgress, PresupuestarProgress } from './progress';

export function CardHead({ title, to, action }: { title: string; to: string; action: string }) {
  return (
    <div className="gw-resumen__head">
      <h2>{title}</h2>
      <Link to={to} className="gw-btn gw-btn--text gw-btn--sm">
        {action}
      </Link>
    </div>
  );
}

export function MedirCard({ projectId, medir }: { projectId: string; medir: MedirProgress }) {
  return (
    <section className="gw-card gw-card--pad gw-resumen__card" aria-label="Avance de Medir">
      <CardHead title="Medir" to={resumenLinks.hojas(projectId)} action="Ver hojas" />
      <MeterLine bar={medir.sheets} label="Hojas con al menos una medición" unit={medir.sheets.total === 1 ? 'hoja con medición' : 'hojas con medición'} />
      {medir.byKind.length > 0 && (
        <ul className="gw-resumen__chips" aria-label="Mediciones por tipo">
          {medir.byKind.map(({ kind, count }) => (
            <li key={kind} className="gw-chip">
              <span className="gw-chip__value">{count}</span>
              <span className="gw-chip__unit">{KIND_LABEL[kind]}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function PresupuestarCard({ projectId, presupuestar }: { projectId: string; presupuestar: PresupuestarProgress }) {
  const { total, apuRows, offer } = presupuestar;
  return (
    <section className="gw-card gw-card--pad gw-resumen__card" aria-label="Avance de Presupuestar">
      <CardHead title="Presupuestar" to={resumenLinks.itemizado(projectId)} action="Ver itemizado" />
      <MeterLine bar={presupuestar.priced} label="Filas del itemizado con precio" unit={presupuestar.priced.total === 1 ? 'fila con precio' : 'filas con precio'} />
      {total && (
        <p className="gw-resumen__line">
          <span className="gw-muted">Costo directo</span>
          <span className="gw-num gw-resumen__amount">{formatMoney(total.amount, total.currency)}</span>
          {total.partial && <span className="gw-badge gw-badge--warning">parcial</span>}
        </p>
      )}
      {offer && (
        <p className="gw-resumen__line">
          <span className="gw-muted">Oferta con IVA</span>
          <span className="gw-num gw-resumen__amount">{formatMoney(offer.total, offer.currency)}</span>
          {offer.partial && <span className="gw-badge gw-badge--warning">parcial</span>}
        </p>
      )}
      {apuRows !== null && <p className="gw-resumen__line gw-muted">{plural(apuRows, 'partida con APU', 'partidas con APU')}</p>}
    </section>
  );
}

export function LicitarCard({ projectId, licitar }: { projectId: string; licitar: LicitarProgress }) {
  const { cotizaciones, aclaracionesAbiertas, tareas, licitacion } = licitar;
  const to = tareas ? resumenLinks.gestion(projectId) : cotizaciones ? resumenLinks.cotizaciones(projectId) : resumenLinks.licitacion(projectId);
  const action = tareas ? 'Ver gestión' : cotizaciones ? 'Ver cotizaciones' : 'Ver licitación';
  return (
    <section className="gw-card gw-card--pad gw-resumen__card" aria-label="Avance de Licitar">
      <CardHead title="Licitar" to={to} action={action} />
      {tareas && <MeterLine label="Tareas entregadas" bar={tareas} unit="tareas" />}
      {cotizaciones && <MeterLine label="Cotizaciones con precio" bar={cotizaciones} unit="cotizaciones con precio" />}
      {licitacion && <MeterLine label="Filas del mandante con subtotal" bar={licitacion} unit="filas del mandante con subtotal" />}
      {aclaracionesAbiertas !== null && (
        <p className="gw-resumen__line">
          <span className="gw-num gw-resumen__big">{aclaracionesAbiertas}</span>
          <span className="gw-muted">{aclaracionesAbiertas === 1 ? 'aclaración abierta' : 'aclaraciones abiertas'}</span>
        </p>
      )}
    </section>
  );
}
