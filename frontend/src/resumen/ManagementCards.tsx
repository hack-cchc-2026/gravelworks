import type { Cifras } from '../entregables/model';
import { formatMoney } from '../itemizado/money';
import { plural } from '../lib/format';
import type { FlujoFigures } from './flujoFigures';
import { resumenLinks } from './links';
import { MeterLine } from './Meter';
import { CardHead } from './StageCards';
import { makeBar } from './types';

/** Ready out of the total and the overdue ones, as the head of the Entregables tab counts them. */
export function EntregablesCard({ projectId, cifras }: { projectId: string; cifras: Cifras | null }) {
  const to = resumenLinks.entregables(projectId);
  const bar = cifras ? makeBar(cifras.listos, cifras.total) : null;
  return (
    <section className="gw-card gw-card--pad gw-resumen__card" aria-label="Entregables">
      <CardHead title="Entregables" to={to} action={bar ? 'Ver entregables' : 'Cargar entregables'} />
      {cifras && bar ? (
        <>
          <MeterLine bar={bar} label="Entregables listos" unit={bar.total === 1 ? 'entregable listo' : 'entregables listos'} />
          {cifras.vencidos > 0 ? (
            <p className="gw-resumen__line">
              <span className="gw-badge gw-badge--danger">{plural(cifras.vencidos, 'vencido', 'vencidos')}</span>
            </p>
          ) : (
            <p className="gw-resumen__line gw-muted">Ninguno vencido</p>
          )}
        </>
      ) : (
        <p className="gw-muted">Sin entregables todavía. Carga lo que piden las bases en cada sobre.</p>
      )}
    </section>
  );
}

/** The contract, the next estado de pago and the month half of the contract is in, from the plan of the Flujo de caja tab. */
export function FlujoCard({ projectId, flujo }: { projectId: string; flujo: FlujoFigures | null }) {
  const to = resumenLinks.flujo(projectId);
  return (
    <section className="gw-card gw-card--pad gw-resumen__card" aria-label="Flujo de caja">
      <CardHead title="Flujo de caja" to={to} action={flujo ? 'Ver flujo' : 'Ir a flujo de caja'} />
      {flujo ? (
        <>
          <p className="gw-resumen__line">
            <span className="gw-muted">Contrato, sin IVA</span>
            <span className="gw-num gw-resumen__amount">{formatMoney(flujo.contract, flujo.currency)}</span>
            {flujo.partial && <span className="gw-badge gw-badge--warning">parcial</span>}
            {!flujo.fromBudget && <span className="gw-badge">escrito a mano</span>}
          </p>
          {flujo.next && (
            <p className="gw-resumen__line">
              <span className="gw-muted">Próximo estado de pago</span>
              <span className="gw-resumen__amount">{flujo.next.label}</span>
              <span className="gw-num">{formatMoney(flujo.next.net, flujo.currency)} neto</span>
            </p>
          )}
          {flujo.half && (
            <p className="gw-resumen__line">
              <span className="gw-muted">El acumulado llega al 50 %</span>
              <span className="gw-resumen__amount">{flujo.half}</span>
            </p>
          )}
        </>
      ) : (
        <p className="gw-muted">Falta el monto del contrato. Pon precio a las partidas o escríbelo en Flujo de caja.</p>
      )}
    </section>
  );
}
