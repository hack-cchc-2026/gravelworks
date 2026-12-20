import { Link } from 'react-router-dom';
import type { RevisionStatus } from '../api/cubicacion';
import { KIND_LABEL } from '../conditions/catalog';
import { formatMoney } from '../itemizado/money';
import { plural } from '../lib/format';
import { resumenLinks } from './links';
import { MeterLine } from './Meter';
import type { LicitarProgress, MedirProgress, PresupuestarProgress } from './progress';

const REVISION_BADGE: Partial<Record<RevisionStatus, { label: string; className: string }>> = {
  pending: { label: 'en curso', className: 'gw-badge' },
  running: { label: 'en curso', className: 'gw-badge' },
  draft: { label: 'borrador', className: 'gw-badge gw-badge--warning' },
  failed: { label: 'con error', className: 'gw-badge gw-badge--danger' },
};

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
  if (medir.source === 'study' && medir.study) {
    const { quantified, approved, latestRevision, readyDrawings } = medir.study;
    const revBadge = latestRevision ? REVISION_BADGE[latestRevision.status] : undefined;
    return (
      <section className="gw-card gw-card--pad gw-resumen__card" aria-label="Avance de Medir">
        <CardHead title="Medir" to={resumenLinks.cubicacion(projectId)} action="Ver cubicación" />
        <MeterLine
          bar={quantified}
          label="Partidas cubicadas"
          unit={quantified.total === 1 ? 'partida con cantidad' : 'partidas con cantidad'}
        />
        {latestRevision && (
          <p className="gw-resumen__line">
            <span className="gw-muted">Última revisión</span>
            <span className="gw-num gw-resumen__amount">Revisión {latestRevision.number}</span>
            {revBadge && <span className={revBadge.className}>{revBadge.label}</span>}
          </p>
        )}
        {approved > 0 && <p className="gw-resumen__line gw-muted">{plural(approved, 'partida aprobada', 'partidas aprobadas')}</p>}
        {readyDrawings > 0 && <p className="gw-resumen__line gw-muted">{plural(readyDrawings, 'plano listo en antecedentes', 'planos listos en antecedentes')}</p>}
      </section>
    );
  }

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
  const { total, apuRows, offer, source } = presupuestar;
  const fromStudy = source === 'study';
  return (
    <section className="gw-card gw-card--pad gw-resumen__card" aria-label="Avance de Presupuestar">
      <CardHead
        title="Presupuestar"
        to={fromStudy ? resumenLinks.propuesta(projectId) : resumenLinks.itemizado(projectId)}
        action={fromStudy ? 'Ver presupuesto' : 'Ver itemizado'}
      />
      <MeterLine
        bar={presupuestar.priced}
        label={fromStudy ? 'Partidas valorizadas' : 'Filas del itemizado con precio'}
        unit={
          fromStudy
            ? presupuestar.priced.total === 1
              ? 'partida valorizada'
              : 'partidas valorizadas'
            : presupuestar.priced.total === 1
              ? 'fila con precio'
              : 'filas con precio'
        }
      />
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
