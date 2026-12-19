import { AlertTriangle, CalendarX, ChevronDown, ChevronRight, TrendingDown, TrendingUp } from 'lucide-react';
import { useId, useMemo, useState, type FormEvent } from 'react';
import { formatDay, isDay, todayOf } from '../cotizaciones/dates';
import { newId } from '../cotizaciones/model';
import { useCotizaciones } from '../cotizaciones/store';
import { formatMoney, parsePrice, priceToText, type Currency } from '../itemizado/money';
import { usePrices } from '../itemizado/prices';
import { plural } from '../lib/format';
import { useApus } from '../presupuesto/stores';
import {
  ALERT_THRESHOLD_PCT,
  BUDGET_SOURCE_LABEL,
  MARKET_REFERENCE,
  buildLineCost,
  buildPriceHistory,
  costLineOfMaterial,
  costLinesOfMachinery,
  resolveBudget,
  summarizeCosts,
  variationPct,
  deviationOf,
  type CostSummary,
  type Deviation,
  type LineCost,
  type PricePoint,
} from './costs';
import { useCostos, type UseCostos } from './costsStore';
import type { MaterialListLine } from './materialLines';
import { formatAmount } from './rows';

const machineQuantity = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2 });
const percentFormat = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1, signDisplay: 'exceptZero' });

/** "+6,5 %" or "-2,3 %"; «—» when there is nothing to compare. */
const formatPercent = (pct: number | null): string => (pct === null ? '—' : `${percentFormat.format(pct)} %`);

const signedMoney = (value: number, currency: Currency): string => `${value > 0 ? '+' : value < 0 ? '-' : ''}${formatMoney(Math.abs(value), currency)}`;

/** The alert of a deviation: text and icon as well as color, so it reads without seeing the color. */
function DeviationBadge({ deviation }: { deviation: Deviation }) {
  return deviation === 'alza' ? (
    <span className="gw-badge gw-badge--warning gw-mat__flag">
      <TrendingUp aria-hidden="true" />
      Alza sobre {ALERT_THRESHOLD_PCT} %
    </span>
  ) : (
    <span className="gw-badge gw-badge--info gw-mat__flag">
      <TrendingDown aria-hidden="true" />
      Baja sobre {ALERT_THRESHOLD_PCT} %
    </span>
  );
}

type CostosPanelProps = { projectId: string; lines: readonly MaterialListLine[] };

/**
 * Costs of the materials and of the machinery of a project: the budgeted price of each against every price that came in
 * (quotes and prices written by hand), with the last one, how far it is from the budget and from the one before, and
 * the total with the quantity. What has no price says «Sin precio» and stays out of the totals, which then say «parcial».
 */
export function CostosPanel({ projectId, lines }: CostosPanelProps) {
  const { requests } = useCotizaciones(projectId);
  const { apus } = useApus(projectId);
  const { currency } = usePrices(projectId);
  const costos = useCostos(projectId);
  const today = todayOf();

  const { materials, machinery } = useMemo(() => {
    const build = (line: ReturnType<typeof costLineOfMaterial>) =>
      buildLineCost(line, resolveBudget(line, apus, costos.budgets), buildPriceHistory(line, requests, costos.prices[line.key] ?? [], today), currency);
    return { materials: lines.map(costLineOfMaterial).map(build), machinery: costLinesOfMachinery(requests).map(build) };
  }, [lines, requests, apus, costos.budgets, costos.prices, currency, today]);

  return (
    <div className="gw-mat__costs">
      <CostSection title="Materiales" noun={{ one: 'material', many: 'materiales' }} costs={materials} currency={currency} costos={costos} today={today} emptyText="Declara materiales en cada partida para seguir su costo." />
      <CostSection title="Maquinaria" noun={{ one: 'equipo', many: 'equipos' }} costs={machinery} currency={currency} costos={costos} today={today} emptyText="Pide cotizaciones de maquinaria en la pestaña Cotizaciones para seguir su costo." />
      <p className="gw-hint gw-mat__reference">
        Referencia de mercado: {MARKET_REFERENCE.label}, {formatPercent(MARKET_REFERENCE.pct)} en {MARKET_REFERENCE.period} ({MARKET_REFERENCE.status}). Fuente: {MARKET_REFERENCE.source}. Es una referencia general, no el cambio de cada material.
      </p>
    </div>
  );
}

type SectionProps = {
  title: string;
  noun: { one: string; many: string };
  costs: LineCost[];
  currency: Currency;
  costos: UseCostos;
  today: string;
  emptyText: string;
};

function CostSection({ title, noun, costs, currency, costos, today, emptyText }: SectionProps) {
  const titleId = useId();
  const summary = summarizeCosts(costs);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section className="gw-mat__cost-section" aria-labelledby={titleId}>
      <h2 id={titleId}>{title}</h2>
      {costs.length === 0 ? (
        <div className="gw-card gw-empty gw-empty--compact">
          <div>
            <h3>Sin {noun.many} para seguir</h3>
            <p className="gw-muted">{emptyText}</p>
          </div>
        </div>
      ) : (
        <>
          <Figures title={title} summary={summary} currency={currency} noun={noun} />
          <div className="gw-card gw-mat__costs-card">
            <div className="gw-mat__scroll" role="region" aria-label={`Costos de ${title.toLowerCase()}`} tabIndex={0}>
              <table className="gw-mat__table gw-mat__table--costs">
                <thead>
                  <tr>
                    <th scope="col">{title === 'Maquinaria' ? 'Equipo' : 'Material'}</th>
                    <th scope="col" className="gw-mat__num">
                      Cantidad
                    </th>
                    <th scope="col" className="gw-mat__num">
                      Presupuestado
                    </th>
                    <th scope="col" className="gw-mat__num">
                      Último precio
                    </th>
                    <th scope="col">Contra lo presupuestado</th>
                    <th scope="col">Contra el precio anterior</th>
                    <th scope="col" className="gw-mat__num">
                      Costo total
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {costs.map((cost) => (
                    <CostRows key={cost.line.key} cost={cost} currency={currency} costos={costos} today={today} open={open === cost.line.key} onToggle={() => setOpen(open === cost.line.key ? null : cost.line.key)} />
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  );
}

/** The three figures on top: budgeted, at the last price, and the difference. Each says «parcial» while it leaves lines out. */
function Figures({ title, summary, currency, noun }: { title: string; summary: CostSummary; currency: Currency; noun: { one: string; many: string } }) {
  const deviation = deviationOf(summary.differencePct);
  const of = (count: number) => `${count} de ${plural(summary.total, noun.one, noun.many)}`;
  return (
    <ul className="gw-mat__figures" aria-label={`Totales de ${title.toLowerCase()}`}>
      <li className="gw-card gw-card--pad gw-mat__figure">
        <span className="gw-mat__figure-label">
          Total presupuestado
          {summary.budgetedPartial && <span className="gw-badge gw-badge--warning">parcial</span>}
        </span>
        <span className="gw-mat__figure-value">{summary.budgeted === null ? 'Sin precio' : formatMoney(summary.budgeted, currency)}</span>
        {summary.budgetedPartial && <span className="gw-muted gw-mat__figure-note">Con presupuesto y cantidad: {of(summary.budgetedCount)}</span>}
      </li>
      <li className="gw-card gw-card--pad gw-mat__figure">
        <span className="gw-mat__figure-label">
          Total al último precio
          {summary.lastPartial && <span className="gw-badge gw-badge--warning">parcial</span>}
        </span>
        <span className="gw-mat__figure-value">{summary.last === null ? 'Sin precio' : formatMoney(summary.last, currency)}</span>
        {summary.lastPartial && <span className="gw-muted gw-mat__figure-note">Con precio y cantidad: {of(summary.lastCount)}</span>}
      </li>
      <li className="gw-card gw-card--pad gw-mat__figure">
        <span className="gw-mat__figure-label">
          Diferencia
          {summary.differencePartial && <span className="gw-badge gw-badge--warning">parcial</span>}
        </span>
        <span className="gw-mat__figure-value">
          {summary.difference === null ? 'Sin precio' : signedMoney(summary.difference, currency)}
          {summary.differencePct !== null && <span className="gw-mat__figure-pct"> {formatPercent(summary.differencePct)}</span>}
        </span>
        {deviation && <DeviationBadge deviation={deviation} />}
        <span className="gw-muted gw-mat__figure-note">
          {summary.compared === 0 ? 'Falta algún precio para comparar.' : `Sobre ${of(summary.compared)} con presupuesto y último precio.`}
          {summary.alerts > 0 && ` ${plural(summary.alerts, 'alerta', 'alertas')} sobre ${ALERT_THRESHOLD_PCT} %.`}
        </span>
      </li>
    </ul>
  );
}

type CostRowsProps = { cost: LineCost; currency: Currency; costos: UseCostos; today: string; open: boolean; onToggle: () => void };

function CostRows({ cost, currency, costos, today, open, onToggle }: CostRowsProps) {
  const { line, budget, last } = cost;
  const detailId = useId();
  return (
    <>
      <tr className={cost.deviation === null ? undefined : 'is-alert'}>
        <th scope="row">
          <div className="gw-mat__cell">
            <button type="button" className="gw-mat__toggle" aria-expanded={open} aria-controls={detailId} aria-label={`Historial de ${line.name}, ${line.specification}`} onClick={onToggle}>
              {open ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
              <span>{line.name}</span>
            </button>
            {line.estimated && <span className="gw-badge gw-badge--info gw-mat__flag">Predimensionado</span>}
            <span className="gw-muted gw-mat__sub">{line.specification}</span>
          </div>
        </th>
        <td className="gw-mat__num">{line.quantity === null ? <span className="gw-muted">Sin medir</span> : `${line.kind === 'maquinaria' ? machineQuantity.format(line.quantity) : formatAmount(line.quantity, line.unit)} ${line.unit}`}</td>
        <td className="gw-mat__num">
          {budget === null ? (
            <span className="gw-muted">Sin presupuesto</span>
          ) : (
            <div className="gw-mat__cell gw-mat__cell--end">
              <span>{formatMoney(budget.price, currency)}</span>
              <span className="gw-muted gw-mat__sub">{BUDGET_SOURCE_LABEL[budget.source]}</span>
            </div>
          )}
        </td>
        <td className="gw-mat__num">
          {last === null ? (
            <span className="gw-badge gw-badge--warning">Sin precio</span>
          ) : (
            <div className="gw-mat__cell gw-mat__cell--end">
              <span>{formatMoney(last.price, currency)}</span>
              <span className="gw-muted gw-mat__sub">
                {formatDay(last.date)} · {last.origin}
              </span>
              {last.expired && <ExpiredBadge point={last} />}
            </div>
          )}
        </td>
        <td>
          {cost.vsBudget === null ? (
            <span className="gw-muted">{budget === null ? 'Sin presupuesto' : 'Sin precio'}</span>
          ) : (
            <div className="gw-mat__cell">
              <span className="gw-mat__pct">{formatPercent(cost.vsBudget)}</span>
              {cost.deviation && <DeviationBadge deviation={cost.deviation} />}
            </div>
          )}
        </td>
        <td>
          {cost.vsPrevious !== null ? <span className="gw-mat__pct">{formatPercent(cost.vsPrevious)}</span> : <span className="gw-muted">{last === null ? '—' : 'Primer precio'}</span>}
        </td>
        <td className="gw-mat__num gw-mat__total">
          {last === null ? <span className="gw-muted">Sin precio</span> : cost.lastTotal === null ? <span className="gw-muted">Sin medir</span> : formatMoney(cost.lastTotal, currency)}
        </td>
      </tr>
      {open && (
        <tr id={detailId} className="gw-mat__detail-row">
          <td colSpan={7}>
            <LineDetail cost={cost} currency={currency} costos={costos} today={today} />
          </td>
        </tr>
      )}
    </>
  );
}

function ExpiredBadge({ point }: { point: PricePoint }) {
  return (
    <span className="gw-badge gw-badge--warning gw-mat__flag">
      <CalendarX aria-hidden="true" />
      Validez vencida{point.validUntil ? ` el ${formatDay(point.validUntil)}` : ''}
    </span>
  );
}

/** The history of one line, newest first, and the two things that can be written by hand: a price and the budgeted price. */
function LineDetail({ cost, currency, costos, today }: { cost: LineCost; currency: Currency; costos: UseCostos; today: string }) {
  const { line, budget, history } = cost;
  const ids = { date: useId(), price: useId(), note: useId(), budget: useId() };
  const [date, setDate] = useState<string>(today);
  const [price, setPrice] = useState('');
  const [note, setNote] = useState('');
  const [budgetText, setBudgetText] = useState(budget?.source === 'manual' ? priceToText(budget.price) : '');
  const [submitted, setSubmitted] = useState(false);
  const [budgetError, setBudgetError] = useState(false);
  const parsed = parsePrice(price);
  const priceError = !parsed.ok || parsed.value === null || parsed.value <= 0 ? 'Escribe un precio mayor que 0.' : null;
  const dateError = isDay(date) ? null : 'Escribe una fecha.';
  const shown = [...history].reverse();

  function addPrice(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (priceError || dateError || !parsed.ok || parsed.value === null) return;
    costos.addPrice(line.key, { id: newId('pre'), date, price: parsed.value, note: note.trim() });
    setPrice('');
    setNote('');
    setSubmitted(false);
  }

  function saveBudget(event: FormEvent) {
    event.preventDefault();
    const value = parsePrice(budgetText);
    if (!value.ok || (value.value !== null && value.value <= 0)) {
      setBudgetError(true);
      return;
    }
    setBudgetError(false);
    costos.setBudget(line.key, value.value);
  }

  return (
    <div className="gw-mat__detail">
      <h3>Historial de precios de {line.name}</h3>
      {shown.length === 0 ? (
        <p className="gw-muted">Todavía no hay precios. Llegan con las cotizaciones recibidas o los que escribas aquí.</p>
      ) : (
        <div className="gw-mat__scroll" role="region" aria-label={`Historial de ${line.name}, ${line.specification}`} tabIndex={0}>
          <table className="gw-mat__table gw-mat__table--dense gw-mat__table--history">
            <thead>
              <tr>
                <th scope="col">Fecha</th>
                <th scope="col">Origen</th>
                <th scope="col" className="gw-mat__num">
                  Precio
                </th>
                <th scope="col">Contra el anterior</th>
                <th scope="col">Validez</th>
                <th scope="col">
                  <span className="gw-sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((point, index) => {
                const before = shown[index + 1];
                return (
                  <tr key={point.id}>
                    <th scope="row">{formatDay(point.date)}</th>
                    <td>
                      <div className="gw-mat__cell">
                        <span>{point.source === 'cotizacion' ? `Cotización de ${point.origin}` : point.origin}</span>
                        {point.detail !== '' && <span className="gw-muted gw-mat__sub">{point.detail}</span>}
                      </div>
                    </td>
                    <td className="gw-mat__num">{formatMoney(point.price, currency)}</td>
                    <td>{before ? formatPercent(variationPct(before.price, point.price)) : <span className="gw-muted">Primer precio</span>}</td>
                    <td>{point.expired ? <ExpiredBadge point={point} /> : point.validUntil ? <span className="gw-muted">Hasta el {formatDay(point.validUntil)}</span> : <span className="gw-muted">—</span>}</td>
                    <td>
                      {point.source === 'manual' && (
                        <button type="button" className="gw-btn gw-btn--text gw-btn--sm" aria-label={`Quitar el precio manual del ${formatDay(point.date)}`} onClick={() => costos.removePrice(line.key, point.id.replace(/^m\|/, ''))}>
                          Quitar
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="gw-mat__detail-forms">
        <form className="gw-mat__form" onSubmit={addPrice} aria-label={`Registrar un precio de ${line.name}`} noValidate>
          <div className="gw-field">
            <label className="gw-label" htmlFor={ids.date}>
              Fecha del precio
            </label>
            <input id={ids.date} className="gw-input" type="date" value={date} onChange={(event) => setDate(event.target.value)} aria-invalid={submitted && dateError ? true : undefined} />
          </div>
          <div className="gw-field">
            <label className="gw-label" htmlFor={ids.price}>
              Precio por {line.unit}
            </label>
            <input
              id={ids.price}
              className="gw-input gw-input--num"
              inputMode="decimal"
              value={price}
              onChange={(event) => setPrice(event.target.value)}
              aria-invalid={submitted && priceError ? true : undefined}
              aria-describedby={submitted && priceError ? `${ids.price}-error` : undefined}
            />
            {submitted && priceError && (
              <p id={`${ids.price}-error`} className="gw-field-error">
                {priceError}
              </p>
            )}
          </div>
          <div className="gw-field gw-mat__grow">
            <label className="gw-label" htmlFor={ids.note}>
              Nota
            </label>
            <input id={ids.note} className="gw-input" value={note} placeholder="Lista de precios, llamada al proveedor" onChange={(event) => setNote(event.target.value)} />
          </div>
          <button type="submit" className="gw-btn">
            Agregar precio
          </button>
        </form>

        {budget?.source === 'apu' ? (
          <p className="gw-muted gw-mat__budget-note">El precio presupuestado viene del APU de la obra. Para cambiarlo, edita el APU en Presupuesto.</p>
        ) : (
          <form className="gw-mat__form" onSubmit={saveBudget} aria-label={`Precio presupuestado de ${line.name}`} noValidate>
            <div className="gw-field">
              <label className="gw-label" htmlFor={ids.budget}>
                Precio presupuestado por {line.unit}
              </label>
              <input
                id={ids.budget}
                className="gw-input gw-input--num"
                inputMode="decimal"
                value={budgetText}
                onChange={(event) => setBudgetText(event.target.value)}
                aria-invalid={budgetError ? true : undefined}
                aria-describedby={budgetError ? `${ids.budget}-error` : undefined}
              />
              {budgetError && (
                <p id={`${ids.budget}-error`} className="gw-field-error">
                  Escribe un precio mayor que 0, o déjalo vacío para quitarlo.
                </p>
              )}
            </div>
            <button type="submit" className="gw-btn">
              Guardar presupuestado
            </button>
          </form>
        )}
      </div>
      {cost.deviation && (
        <p className="gw-mat__detail-alert" role="status">
          <AlertTriangle aria-hidden="true" />
          El último precio está {formatPercent(cost.vsBudget)} contra lo presupuestado, sobre el {ALERT_THRESHOLD_PCT} % de alerta.
        </p>
      )}
    </div>
  );
}
