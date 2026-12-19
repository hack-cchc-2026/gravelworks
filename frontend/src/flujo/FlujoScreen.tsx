import { Calculator, Download, RotateCcw, Wallet } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage } from '../api';
import { useProject } from '../api/queries';
import { paths } from '../app/paths';
import { downloadCsv } from '../itemizado/csv';
import { formatMoney, parsePrice, priceToText, type Currency } from '../itemizado/money';
import { plural } from '../lib/format';
import { roundMoney } from '../presupuesto/apu';
import { PERCENT_ERROR, type ParsedNumber } from '../presupuesto/amounts';
import { NumberInput } from '../presupuesto/NumberInput';
import '../presupuesto/presupuesto.css';
import { formatPercent, IVA_PERCENT, missingText, parsePercent, percentToText } from '../presupuesto/summary';
import { ProjectActions, ProjectNote } from '../project/ProjectLayout';
import { OverflowMenu, type OverflowMenuItem } from '../ui/OverflowMenu';
import { flujoContractOf } from './contract';
import { buildFlujoCsv, flujoFileName } from './csv';
import { FlujoChart } from './FlujoChart';
import {
  buildFlujo,
  CURVE_LABEL,
  CURVES,
  DEFAULT_PARAMS,
  DEFAULT_RETURN_AFTER,
  MAX_MONTHS,
  MAX_RETURN_AFTER,
  monthLabel,
  parseWhole,
  returnMonthOf,
  type FlujoParams,
  type FlujoPlan,
} from './model';
import { useFlujoParams } from './store';
import { useBudgetTotal } from './useContract';
import './flujo.css';
import { useViewAgent } from '../assistant/viewAgent/registry';
import { useFlujoView } from '../assistant/views/flujo';

const parseMonths = (text: string): ParsedNumber => parseWhole(text, 1, MAX_MONTHS);
const parseReturnAfter = (text: string): ParsedNumber => parseWhole(text, 0, MAX_RETURN_AFTER);
const parseManual = (text: string): ParsedNumber => {
  const parsed = parsePrice(text);
  return parsed.ok && parsed.value !== null && parsed.value > 0 ? { ok: true, value: parsed.value } : { ok: false };
};
const wholeText = (value: number) => String(value);
const manualText = (value: number) => (value > 0 ? priceToText(value) : '');

/**
 * Cash flow of the offer: how much money comes in and when. The mandante pays monthly estados de pago by progress,
 * gives an advance at the start (given back little by little), and holds a retention that it pays back at the end.
 * The amount is the offer of Presupuesto without IVA; the screen has no head of its own.
 */
export function FlujoScreen() {
  const { projectId = '' } = useParams();
  useViewAgent(useFlujoView(projectId));
  const project = useProject(projectId);
  const { itemizado, currency, offer, missing } = useBudgetTotal(projectId);
  const { params, update } = useFlujoParams(projectId);

  const loaded = !itemizado.isLoading && itemizado.error === null;
  // Without a total (no row has a price) the amount is typed by hand. With one, the budget decides unless the person
  // turns on «Usar otro monto»; turning it off brings the budget back (what was typed stays saved). The rule is
  // `flujoContract`, shared with the Resumen.
  const hasBudget = offer !== null;
  const { amount: contract, fromBudget } = flujoContractOf(offer, params);
  const manual = !fromBudget;
  const ready = loaded && contract > 0;
  const iva = offer && fromBudget ? offer.iva : roundMoney((contract * IVA_PERCENT) / 100, currency);
  const partial = !manual && missing > 0;
  const plan = buildFlujo(contract, params, currency);

  function download() {
    downloadCsv(buildFlujoCsv({ plan, params, currency, iva, ivaPercent: IVA_PERCENT, partial }), flujoFileName(project.data?.name));
  }

  // The rest of the actions go in the ⋮, next to the one that stays visible.
  const secondary: OverflowMenuItem[] = [
    { label: 'Ver Presupuesto', icon: <Calculator aria-hidden="true" />, title: 'Ir al presupuesto de donde sale el monto', to: paths.presupuesto(projectId) },
    {
      label: 'Restablecer parámetros',
      icon: <RotateCcw aria-hidden="true" />,
      title: 'Vuelve el plazo, el anticipo, la retención y la curva a sus valores de partida',
      onSelect: () => update({ ...DEFAULT_PARAMS, useManual: params.useManual, manualAmount: params.manualAmount }),
    },
  ];

  return (
    <div className="gw-flujo">
      <ProjectActions
        compactItems={[
          { label: 'Descargar CSV', icon: <Download aria-hidden="true" />, title: 'Descargar el flujo de caja en CSV', disabled: !ready, onSelect: download },
          ...secondary,
        ]}
      >
        <button type="button" className="gw-btn gw-btn--primary" onClick={download} disabled={!ready} title="Descargar el flujo de caja en CSV">
          <Download aria-hidden="true" />
          Descargar CSV
        </button>
        <OverflowMenu items={secondary} />
      </ProjectActions>
      {loaded && partial && <ProjectNote>Total parcial. {missingText(missing)}</ProjectNote>}

      {itemizado.error !== null && (
        <div className="gw-alert" role="alert">
          <span>{errorMessage(itemizado.error)}</span>
          <button type="button" className="gw-btn" onClick={itemizado.refetch}>
            Reintentar
          </button>
        </div>
      )}

      {itemizado.isLoading && (
        <div className="gw-card gw-card--pad" aria-busy="true" aria-label="Cargando el flujo de caja">
          <span className="gw-skeleton gw-skeleton--text" style={{ width: '60%' }} />
        </div>
      )}

      {loaded && (
        <>
          <ParamsCard params={params} update={update} hasBudget={hasBudget} manual={manual} budgetNeto={offer?.neto ?? null} currency={currency} />

          {!ready && (
            <div className="gw-card gw-empty">
              <Wallet aria-hidden="true" />
              <div>
                <h2>Falta el monto del contrato</h2>
                {hasBudget ? (
                  <p className="gw-muted">Escribe arriba un monto sin IVA mayor que 0, o apaga «Usar otro monto» para volver al del presupuesto.</p>
                ) : (
                  <p className="gw-muted">
                    El presupuesto todavía no tiene un total, porque ninguna partida tiene precio. Ponles precio en Presupuesto o escribe arriba un monto sin IVA para ver el flujo.
                  </p>
                )}
              </div>
              <Link to={paths.presupuesto(projectId)} className="gw-btn">
                Ir a Presupuesto
              </Link>
            </div>
          )}

          {ready && (
            <>
              <Cards plan={plan} params={params} currency={currency} iva={iva} partial={partial} missing={missing} manual={manual} budgetNeto={offer?.neto ?? null} />
              <div className="gw-card gw-card--pad gw-flujo__chart-card">
                <h2 className="gw-flujo__title">Cuánto entra cada mes</h2>
                <FlujoChart rows={plan.rows} currency={currency} contract={plan.contract} />
              </div>
              <FlujoTable plan={plan} currency={currency} />
              <p className="gw-muted gw-flujo__notes">
                Los montos son netos, sin IVA. El anticipo se descuenta de cada estado de pago en proporción al avance. La retención se calcula sobre el estado de pago bruto hasta el tope
                y se devuelve de una vez.
              </p>
            </>
          )}
        </>
      )}
    </div>
  );
}

type ParamsProps = {
  params: FlujoParams;
  update: (patch: Partial<FlujoParams>) => void;
  /** The budget has a total, so the person can choose between it and another amount. */
  hasBudget: boolean;
  /** The amount in use is the typed one. */
  manual: boolean;
  budgetNeto: number | null;
  currency: Currency;
};

function ParamsCard({ params, update, hasBudget, manual, budgetNeto, currency }: ParamsProps) {
  const returnAfter = params.returnAfter ?? DEFAULT_RETURN_AFTER;
  return (
    <section className="gw-card gw-card--pad gw-flujo__params" aria-label="Parámetros del flujo">
      {hasBudget && budgetNeto !== null && (
        <div className="gw-field gw-flujo__source">
          <span className="gw-label">Monto del contrato, sin IVA</span>
          <label className="gw-flujo__switch">
            <input
              type="checkbox"
              role="switch"
              checked={manual}
              onChange={(event) => update(event.target.checked ? { useManual: true, manualAmount: params.manualAmount ?? budgetNeto } : { useManual: false })}
            />
            Usar otro monto
          </label>
          <span className="gw-hint">
            {manual
              ? `Monto escrito a mano. El presupuesto da ${formatMoney(budgetNeto, currency)}; apaga el interruptor para volver a él.`
              : `Sale de Presupuesto: ${formatMoney(budgetNeto, currency)}, sin IVA.`}
          </span>
        </div>
      )}
      {manual && (
        <div className="gw-field gw-flujo__manual">
          {!hasBudget && <span className="gw-label">Monto del contrato, sin IVA</span>}
          <span className="gw-flujo__input">
            <span className="gw-flujo__unit" aria-hidden="true">
              $
            </span>
            <NumberInput
              label="Monto del contrato sin IVA"
              value={params.manualAmount ?? 0}
              parse={parseManual}
              format={manualText}
              error="Escribe un monto mayor que 0."
              onChange={(value) => update({ manualAmount: value })}
            />
          </span>
          {!hasBudget && <span className="gw-hint">Monto escrito a mano: se usa mientras el presupuesto no tenga un total.</span>}
        </div>
      )}
      <Field label="Plazo" unit="meses">
        <NumberInput
          label="Plazo en meses"
          value={params.months}
          parse={parseMonths}
          format={wholeText}
          error={`Escribe un número entero entre 1 y ${MAX_MONTHS}.`}
          onChange={(value) => update({ months: value })}
        />
      </Field>
      <Field label="Anticipo" unit="%" hint="Del contrato, al inicio">
        <NumberInput label="Anticipo en porcentaje" value={params.advancePercent} parse={parsePercent} format={percentToText} error={PERCENT_ERROR} onChange={(value) => update({ advancePercent: value })} />
      </Field>
      <Field label="Retención" unit="%" hint="Por estado de pago">
        <NumberInput label="Retención en porcentaje" value={params.retentionPercent} parse={parsePercent} format={percentToText} error={PERCENT_ERROR} onChange={(value) => update({ retentionPercent: value })} />
      </Field>
      <Field label="Tope de retención" unit="%" hint="Del contrato">
        <NumberInput
          label="Tope de retención en porcentaje del contrato"
          value={params.retentionCapPercent}
          parse={parsePercent}
          format={percentToText}
          error={PERCENT_ERROR}
          onChange={(value) => update({ retentionCapPercent: value })}
        />
      </Field>
      <Field label="Devolución de la retención" unit="meses" hint={`Después del término: mes ${returnMonthOf(params)}`}>
        <NumberInput
          label="Meses después del término en que se devuelve la retención"
          value={returnAfter}
          parse={parseReturnAfter}
          format={wholeText}
          error={`Escribe un número entero entre 0 y ${MAX_RETURN_AFTER}.`}
          onChange={(value) => update({ returnAfter: value })}
        />
      </Field>
      <div className="gw-field">
        <span className="gw-label" id="flujo-curva">
          Curva de avance
        </span>
        <div className="gw-segmented" role="group" aria-labelledby="flujo-curva">
          {CURVES.map((curve) => (
            <button key={curve} type="button" aria-pressed={params.curve === curve} onClick={() => update({ curve })}>
              {CURVE_LABEL[curve]}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

function Field({ label, unit, hint, children }: { label: string; unit: string; hint?: string; children: ReactNode }) {
  return (
    <div className="gw-field">
      <span className="gw-label">{label}</span>
      <span className="gw-flujo__input">
        {children}
        <span className="gw-flujo__unit" aria-hidden="true">
          {unit}
        </span>
      </span>
      {hint && <span className="gw-hint">{hint}</span>}
    </div>
  );
}

type CardsProps = {
  plan: FlujoPlan;
  params: FlujoParams;
  currency: Currency;
  iva: number;
  partial: boolean;
  missing: number;
  manual: boolean;
  /** The net of the offer of Presupuesto, or `null` while it has no total. */
  budgetNeto: number | null;
};

function Cards({ plan, params, currency, iva, partial, missing, manual, budgetNeto }: CardsProps) {
  const contractNote = manual
    ? budgetNeto === null
      ? 'Monto escrito a mano.'
      : `Monto escrito a mano. Presupuesto: ${formatMoney(budgetNeto, currency)}.`
    : partial
      ? `Sin IVA. ${missingText(missing)}`
      : 'Sin IVA. Es la oferta de Presupuesto.';
  return (
    <div className="gw-flujo__cards">
      <Stat label={partial ? 'Contrato parcial' : 'Contrato'} value={formatMoney(plan.contract, currency)} note={contractNote} />
      <Stat label={`IVA ${IVA_PERCENT} %`} value={formatMoney(iva, currency)} note="Aparte de los montos de la tabla." />
      <Stat label={partial ? 'Total parcial' : 'Total con IVA'} value={formatMoney(plan.contract + iva, currency)} />
      <Stat label="Anticipo" value={formatMoney(plan.advance, currency)} note={`${formatPercent(params.advancePercent)} del contrato, al inicio.`} />
      <Stat
        label="Retención"
        value={formatMoney(plan.retained, currency)}
        note={plan.returnMonth === null ? 'No se retiene nada.' : `Se devuelve en el mes ${plan.returnMonth}.`}
      />
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="gw-card gw-card--pad gw-presupuesto__stat">
      <span className="gw-presupuesto__stat-label">{label}</span>
      <strong className="gw-num gw-presupuesto__stat-value">{value}</strong>
      {note && <span className="gw-muted gw-presupuesto__stat-note">{note}</span>}
    </div>
  );
}

function FlujoTable({ plan, currency }: { plan: FlujoPlan; currency: Currency }) {
  const money = (value: number) => formatMoney(value, currency);
  const signed = (value: number) => (value < 0 ? `−${money(-value)}` : money(value === 0 ? 0 : value));
  return (
    <div className="gw-card gw-flujo__table-card">
      <div className="gw-flujo__scroll" role="region" aria-label="Tabla del flujo de caja" tabIndex={0}>
        <table className="gw-flujo__table">
          <caption className="gw-sr-only">
            Flujo de caja mensual de {plural(plan.rows.length, 'pago', 'pagos')}, con el contrato repartido en estados de pago.
          </caption>
          <thead>
            <tr>
              <th scope="col">Mes</th>
              <th scope="col" className="gw-flujo__num">
                Avance del mes
              </th>
              <th scope="col" className="gw-flujo__num">
                Avance acumulado
              </th>
              <th scope="col" className="gw-flujo__num">
                Estado de pago
              </th>
              <th scope="col" className="gw-flujo__num">
                Devolución de anticipo
              </th>
              <th scope="col" className="gw-flujo__num">
                Retención
              </th>
              <th scope="col" className="gw-flujo__num">
                Neto a recibir
              </th>
              <th scope="col" className="gw-flujo__num">
                Acumulado
              </th>
            </tr>
          </thead>
          <tbody>
            {plan.rows.map((row) => {
              const estado = row.kind === 'estado';
              const retention = row.retentionReturned - row.retention;
              return (
                <tr key={`${row.kind}-${row.month}`}>
                  <th scope="row">
                    {monthLabel(row)}
                    {row.kind === 'anticipo' && <span className="gw-muted gw-flujo__hint"> · Anticipo</span>}
                    {row.kind === 'devolucion' && <span className="gw-muted gw-flujo__hint"> · Devolución de la retención</span>}
                  </th>
                  <td className="gw-flujo__num">{estado ? formatPercent(row.progress) : '—'}</td>
                  <td className="gw-flujo__num">{estado ? formatPercent(row.cumulativeProgress) : '—'}</td>
                  <td className="gw-flujo__num">{estado ? money(row.gross) : '—'}</td>
                  <td className="gw-flujo__num">{estado ? signed(-row.advanceReturn) : '—'}</td>
                  <td className="gw-flujo__num">{row.retention > 0 || row.retentionReturned > 0 ? signed(retention) : '—'}</td>
                  <td className="gw-flujo__num gw-flujo__net">{money(row.net)}</td>
                  <td className="gw-flujo__num">{money(row.cumulative)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td className="gw-flujo__num">—</td>
              <td className="gw-flujo__num">—</td>
              <td className="gw-flujo__num">{money(plan.totals.gross)}</td>
              <td className="gw-flujo__num">{signed(-plan.totals.advanceReturn)}</td>
              <td className="gw-flujo__num">{signed(plan.totals.retentionReturned - plan.totals.retention)}</td>
              <td className="gw-flujo__num gw-flujo__net">{money(plan.totals.net)}</td>
              <td className="gw-flujo__num">{money(plan.contract)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
