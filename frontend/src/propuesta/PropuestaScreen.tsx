import { FileSpreadsheet, Lock } from 'lucide-react';
import { useId, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError, errorMessage } from '../api';
import { useApi } from '../api/context';
import { decimalToNumber, type ItemOut } from '../api/estudio';
import {
  budgetInput,
  canPrice,
  unitKey,
  valuationGap,
  VALUATION_GAP_LABEL,
  type BudgetOut,
  type Currency,
  type OfferOut,
  type PriceOut,
  type ValuedItem,
  type Workbook,
} from '../api/propuesta';
import { paths } from '../app/paths';
import { unitLabel } from '../cubicacion/format';
import { APPROVAL_LABEL, APPROVAL_TONE, INCLUSION_LABEL, INCLUSION_TONE, savedReviewer, saveReviewer } from '../cubicacion/studyFormat';
import { formatDate } from '../lib/format';
import { usePresupuestoSettings } from '../presupuesto/stores';
import { EmptyState } from '../ui/EmptyState';
import { ErrorAlert } from '../ui/ErrorAlert';
import { decimalText, evidenceLines, formatMoney, formatPct, formatQuantity, formatUnitPrice, STUDY_STATUS_LABEL, STUDY_STATUS_TONE } from './format';
import { useViewAgent } from '../assistant/viewAgent/registry';
import { usePropuestaView } from '../assistant/views/propuesta';
import { useBudget, useFreezeOffer, useImportPrice, useItems, usePrices, useSaveBudget } from './queries';
import './propuesta.css';

/** Saves a downloaded workbook with its name. */
function download({ blob, filename }: Workbook): void {
  if (typeof URL.createObjectURL !== 'function') return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** The message of a failed save of the study: a 422 here is about a price or a partida, not about a package. */
const INVALID: Record<'price' | 'template', string> = {
  price: 'El servidor no aceptó el cambio: revisa que la partida esté aprobada e incluida y que el PU sea de su misma unidad.',
  template: 'La plantilla no se pudo llenar: revisa el nombre de la hoja, sus columnas y que su moneda sea la del presupuesto.',
};

function propuestaError(error: unknown, context: 'price' | 'template' = 'price'): string {
  if (error instanceof ApiError && error.code === 'invalid_study') {
    console.info('[propuesta] invalid_study', error.message, error.details);
    return INVALID[context];
  }
  if (error instanceof ApiError) console.info('[propuesta]', error.code, error.message);
  return errorMessage(error);
}

const OFFER_KEY = (projectId: string) => `gw:oferta:${projectId}`;

function storedOffer(projectId: string): string | null {
  try {
    return localStorage.getItem(OFFER_KEY(projectId));
  } catch {
    return null;
  }
}

// ── Settings ────────────────────────────────────────────────────────────────────────────────

type SettingsValues = { currency: Currency; clpPerUf: string; gg: string; profit: string; taxable: boolean };

/** A decimal of the server («7.0», «38500.00») as the form shows it, with decimal comma: «7,0», «38500,00». */
const fieldText = (value: string | null | undefined, fallback: string): string => (value ?? fallback).replace('.', ',');

/**
 * A new budget starts from the percentages of the Presupuesto tab of the same project, so both screens of the study
 * agree on gastos generales and utilidad instead of each having its own default.
 */
function SettingsForm({ budget, defaults, pending, onSave }: {
  budget: BudgetOut | null;
  defaults: { gg: number; profit: number };
  pending: boolean;
  onSave: (values: SettingsValues) => void;
}) {
  const ids = { currency: useId(), uf: useId(), gg: useId(), profit: useId(), vat: useId() };
  const [values, setValues] = useState<SettingsValues>(() => ({
    currency: budget?.currency ?? 'CLP',
    clpPerUf: fieldText(budget?.clp_per_uf, ''),
    gg: fieldText(budget?.general_expenses_pct, String(defaults.gg)),
    profit: fieldText(budget?.profit_pct, String(defaults.profit)),
    taxable: budget ? Number(budget.vat_pct) > 0 : true,
  }));
  const [invalid, setInvalid] = useState(false);
  // The value of the UF is needed only to convert a chosen PU of the other currency: a budget in UF whose PU are all
  // in UF is saved without it, as the server allows.
  const needsRate = (budget?.items ?? []).some((row) => row.price !== null && row.price.currency !== values.currency);

  function submit(event: FormEvent) {
    event.preventDefault();
    const gg = decimalText(values.gg);
    const profit = decimalText(values.profit);
    const uf = values.clpPerUf.trim() === '' ? '' : decimalText(values.clpPerUf);
    if (gg === null || profit === null || uf === null || (uf !== '' && Number(uf) === 0) || (needsRate && uf === '')) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    onSave({ ...values, gg, profit, clpPerUf: uf });
  }

  return (
    <form className="gw-card gw-prop__settings" onSubmit={submit} aria-label="Parámetros del presupuesto">
      <div className="gw-field">
        <label className="gw-label" htmlFor={ids.currency}>Moneda</label>
        <select id={ids.currency} className="gw-select" value={values.currency} onChange={(e) => setValues({ ...values, currency: e.target.value as Currency })}>
          <option value="CLP">Pesos (CLP)</option>
          <option value="UF">UF</option>
        </select>
      </div>
      <div className="gw-field">
        <label className="gw-label" htmlFor={ids.uf}>Valor UF en pesos</label>
        <input id={ids.uf} className="gw-input" inputMode="decimal" placeholder={needsRate ? 'Obligatorio: hay PU en otra moneda' : 'Opcional'} value={values.clpPerUf} onChange={(e) => setValues({ ...values, clpPerUf: e.target.value })} />
      </div>
      <div className="gw-field">
        <label className="gw-label" htmlFor={ids.gg}>Gastos generales (%)</label>
        <input id={ids.gg} className="gw-input" inputMode="decimal" value={values.gg} onChange={(e) => setValues({ ...values, gg: e.target.value })} />
      </div>
      <div className="gw-field">
        <label className="gw-label" htmlFor={ids.profit}>Utilidad (%)</label>
        <input id={ids.profit} className="gw-input" inputMode="decimal" value={values.profit} onChange={(e) => setValues({ ...values, profit: e.target.value })} />
      </div>
      <label className="gw-prop__check" htmlFor={ids.vat}>
        <input id={ids.vat} type="checkbox" checked={values.taxable} onChange={(e) => setValues({ ...values, taxable: e.target.checked })} />
        Afecto a IVA (19 %)
      </label>
      <button type="submit" className="gw-btn gw-btn--primary" disabled={pending}>
        {budget ? 'Guardar parámetros' : 'Crear presupuesto'}
      </button>
      {invalid && <p className="gw-prop__error" role="alert">{needsRate && values.clpPerUf.trim() === '' ? 'Hay PU en otra moneda: registra el valor de la UF en pesos para convertirlos.' : 'Revisa los porcentajes y el valor de la UF: deben ser números positivos.'}</p>}
    </form>
  );
}

// ── Price of one row ─────────────────────────────────────────────────────────────────────────

function PriceCell({ row, currency, prices, disabled, onPick, onNew }: {
  row: ValuedItem;
  currency: Currency;
  prices: PriceOut[];
  disabled: boolean;
  onPick: (price: PriceOut | null) => void;
  onNew: (amount: string) => void;
}) {
  const id = useId();
  const [amount, setAmount] = useState('');
  const { item } = row;
  if (!canPrice(item)) {
    return <span className="gw-muted">{row.price ? formatUnitPrice(row.price.amount, row.price.currency) : '—'}</span>;
  }
  const options = prices.filter((price) => unitKey(price.unit) === unitKey(item.unit));
  const parsed = decimalText(amount);
  return (
    <div className="gw-prop__price">
      {options.length > 0 && (
        <select
          className="gw-select gw-input--sm"
          aria-label={`PU del catálogo para ${item.code}`}
          value={row.pricing?.price_id ?? ''}
          disabled={disabled}
          onChange={(e) => onPick(options.find((price) => price.id === e.target.value) ?? null)}
        >
          <option value="">Sin PU</option>
          {options.map((price) => (
            <option key={price.id} value={price.id}>
              {formatUnitPrice(price.amount, price.currency)} · {price.reference} v{price.version}
            </option>
          ))}
        </select>
      )}
      <form
        className="gw-prop__new-price"
        onSubmit={(e) => {
          e.preventDefault();
          if (parsed === null) return;
          onNew(parsed);
          setAmount('');
        }}
      >
        <label className="gw-sr-only" htmlFor={id}>Nuevo PU para {item.code} en {currency}</label>
        <input id={id} className="gw-input gw-input--sm" inputMode="decimal" placeholder={`PU en ${currency}`} value={amount} disabled={disabled} onChange={(e) => setAmount(e.target.value)} />
        <button type="submit" className="gw-btn gw-btn--sm" disabled={disabled || parsed === null}>Usar</button>
      </form>
    </div>
  );
}

// ── Table ─────────────────────────────────────────────────────────────────────────────────────

function Row({ projectId, row, budget, prices, busy, onPick, onNew }: {
  projectId: string;
  row: ValuedItem;
  budget: BudgetOut | null;
  prices: PriceOut[];
  busy: boolean;
  onPick: (row: ValuedItem, price: PriceOut | null) => void;
  onNew: (row: ValuedItem, amount: string) => void;
}) {
  const { item } = row;
  const { review } = item;
  const evidence = evidenceLines(item);
  const gap = budget ? valuationGap(row, budget) : null;
  if (row.issue) console.info('[propuesta] issue', item.code, row.issue);
  const currency = budget?.currency ?? 'CLP';
  return (
    <tr className="gw-prop__row">
      <td className="gw-prop__code">{item.code}</td>
      <th scope="row" className="gw-prop__desc">{item.description}</th>
      <td>{unitLabel(item.unit)}</td>
      <td className="gw-prop__num">{formatQuantity(review.quantity)}</td>
      <td>
        <span className={`gw-badge ${STUDY_STATUS_TONE[review.status]}`}>{STUDY_STATUS_LABEL[review.status]}</span>
      </td>
      <td className="gw-prop__evidence">
        {evidence.length ? (
          <ul>{evidence.map((line, i) => <li key={i}>{line}</li>)}</ul>
        ) : (
          <span className="gw-muted">Sin evidencia</span>
        )}
      </td>
      <td>
        <span className="gw-prop__badges">
          <span className={`gw-badge ${APPROVAL_TONE[review.approval]}`}>{APPROVAL_LABEL[review.approval]}</span>
          <span className={`gw-badge ${INCLUSION_TONE[review.inclusion]}`}>{INCLUSION_LABEL[review.inclusion]}</span>
        </span>
      </td>
      <td className="gw-prop__num">
        {budget ? (
          <PriceCell row={row} currency={currency} prices={prices} disabled={busy} onPick={(price) => onPick(row, price)} onNew={(amount) => onNew(row, amount)} />
        ) : (
          '—'
        )}
      </td>
      <td className="gw-prop__num">{formatMoney(row.subtotal, currency)}</td>
      <td className="gw-prop__gap">
        {gap === 'needs_approval' || gap === 'inclusion_pending' ? (
          <Link to={paths.cubicacion(projectId)}>{VALUATION_GAP_LABEL[gap]}</Link>
        ) : gap ? (
          VALUATION_GAP_LABEL[gap]
        ) : null}
      </td>
    </tr>
  );
}

function Totals({ budget }: { budget: BudgetOut }) {
  const c = budget.currency;
  const rows: [string, string][] = [
    ['Costo directo', formatMoney(budget.direct_cost, c)],
    [`Gastos generales (${formatPct(budget.general_expenses_pct)})`, formatMoney(budget.general_expenses, c)],
    [`Utilidad (${formatPct(budget.profit_pct)})`, formatMoney(budget.profit, c)],
    ['Neto', formatMoney(budget.net, c)],
    [`IVA (${formatPct(budget.vat_pct)})`, formatMoney(budget.vat, c)],
    ['Total', formatMoney(budget.total, c)],
  ];
  return (
    <dl className="gw-card gw-prop__totals" aria-label="Totales del presupuesto">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd className="gw-prop__num">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

// ── Offer and downloads ──────────────────────────────────────────────────────────────────────

function Outputs({ projectId, budget }: { projectId: string; budget: BudgetOut }) {
  const api = useApi();
  const ids = { template: useId(), sheet: useId(), reviewer: useId() };
  const [sheet, setSheet] = useState('Presupuesto');
  const [reviewer, setReviewer] = useState(savedReviewer);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [offerId, setOfferId] = useState<string | null>(() => storedOffer(projectId));
  const [offer, setOffer] = useState<OfferOut | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const freeze = useFreezeOffer(projectId);
  const blockers = budget.blockers.length;

  async function run(action: () => Promise<Workbook>, context: 'price' | 'template' = 'price') {
    setError(null);
    setBusy(true);
    try {
      download(await action());
    } catch (cause) {
      setError(propuestaError(cause, context));
    } finally {
      setBusy(false);
    }
  }

  function close(event: FormEvent) {
    event.preventDefault();
    const who = reviewer.trim();
    if (!who) {
      setError('Escribe quién cierra la oferta.');
      return;
    }
    setError(null);
    saveReviewer(who);
    freeze.mutate(
      { version: budget.version, request_id: requestId, reviewer: who },
      {
        onSuccess: (frozen) => {
          setOffer(frozen);
          setOfferId(frozen.id);
          setRequestId(crypto.randomUUID());
          try {
            localStorage.setItem(OFFER_KEY(projectId), frozen.id);
          } catch {
            // Private mode: the link to the offer lasts until reload.
          }
        },
        onError: (cause) => {
          if (cause instanceof ApiError && cause.code === 'offer_incomplete') {
            const count = Array.isArray(cause.details.blockers) ? cause.details.blockers.length : blockers;
            console.info('[propuesta] blockers', cause.details.blockers);
            setError(`${errorMessage(cause)} Quedan ${count} por resolver: revisa la columna «Falta».`);
          } else setError(propuestaError(cause));
        },
      },
    );
  }

  return (
    <section className="gw-card gw-prop__outputs" aria-label="Excel y oferta">
      <div className="gw-prop__output">
        <h2 className="gw-prop__h">Excel</h2>
        <button type="button" className="gw-btn" disabled={busy} onClick={() => void run(() => api.propuesta.budgetXlsx(projectId))}>
          <FileSpreadsheet aria-hidden="true" /> Descargar presupuesto
        </button>
        <div className="gw-prop__template">
          <div className="gw-field">
            <label className="gw-label" htmlFor={ids.sheet}>Hoja de la plantilla</label>
            <input id={ids.sheet} className="gw-input" value={sheet} onChange={(e) => setSheet(e.target.value)} />
          </div>
          <div className="gw-field">
            <label className="gw-label" htmlFor={ids.template}>Itemizado del mandante (XLSX)</label>
            <input
              id={ids.template}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              disabled={busy || sheet.trim() === ''}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void run(() => api.propuesta.fillTemplate(projectId, file, sheet.trim()), 'template');
              }}
            />
          </div>
        </div>
      </div>
      <form className="gw-prop__output" onSubmit={close}>
        <h2 className="gw-prop__h">Oferta</h2>
        <p className="gw-muted">
          {blockers === 0 ? 'Todo está decidido y valorizado: se puede cerrar.' : `Quedan ${blockers} pendientes para cerrar la oferta.`}
        </p>
        <div className="gw-field">
          <label className="gw-label" htmlFor={ids.reviewer}>Quién la cierra</label>
          <input id={ids.reviewer} className="gw-input" value={reviewer} onChange={(e) => setReviewer(e.target.value)} />
        </div>
        <button type="submit" className="gw-btn gw-btn--primary" disabled={freeze.isPending}>
          <Lock aria-hidden="true" /> Cerrar oferta
        </button>
        {offerId && (
          <p className="gw-prop__offer">
            {offer ? `Oferta cerrada el ${formatDate(offer.created_at)} por ${offer.reviewer}, total ${formatMoney(offer.budget.total, offer.budget.currency)}.` : 'Hay una oferta cerrada.'}{' '}
            <button type="button" className="gw-btn gw-btn--text gw-btn--sm" disabled={busy} onClick={() => void run(() => api.propuesta.offerXlsx(projectId, offerId))}>
              Descargar Excel de la oferta
            </button>
          </p>
        )}
      </form>
      {error && <p className="gw-prop__error" role="alert">{error}</p>}
    </section>
  );
}

// ── Screen ───────────────────────────────────────────────────────────────────────────────────

const unvalued = (item: ItemOut): ValuedItem => ({ item, pricing: null, price: null, unit_price: null, subtotal: null, issue: null });

/**
 * The «Propuesta» tab: the study by partida valued with unit prices by the backend (`/study/budget`). Every partida
 * shows, whatever its state; a quantity the study does not have reads «pendiente» and an amount the server did not
 * compute reads «—». From here the budget goes to Excel, to the mandante template, and is frozen as the offer.
 */
export function PropuestaScreen() {
  const { projectId = '' } = useParams();
  useViewAgent(usePropuestaView(projectId));
  const budget = useBudget(projectId);
  const items = useItems(projectId);
  const prices = usePrices();
  const save = useSaveBudget(projectId);
  const presupuesto = usePresupuestoSettings(projectId);
  const importPrice = useImportPrice();
  const [error, setError] = useState<string | null>(null);
  const reviewer = savedReviewer() || 'Propuesta';

  const rows = useMemo<ValuedItem[]>(() => {
    if (budget.data) return budget.data.items;
    return (items.data ?? []).map(unvalued);
  }, [budget.data, items.data]);

  const chapters = useMemo(() => {
    const groups: { chapter: string; rows: ValuedItem[] }[] = [];
    for (const row of rows) {
      const chapter = row.item.chapter ?? 'Sin capítulo';
      const last = groups.at(-1);
      if (last && last.chapter === chapter) last.rows.push(row);
      else groups.push({ chapter, rows: [row] });
    }
    return groups;
  }, [rows]);

  if (budget.error || items.error) {
    return <ErrorAlert onRetry={() => void Promise.all([budget.refetch(), items.refetch()])}>{errorMessage(budget.error ?? items.error)}</ErrorAlert>;
  }
  if (budget.isPending || items.isPending) {
    return (
      <div className="gw-card" aria-busy="true" aria-label="Cargando la propuesta">
        <span className="gw-skeleton gw-skeleton--text" style={{ width: '40%' }} />
      </div>
    );
  }
  if (rows.length === 0) {
    return (
      <EmptyState icon={<FileSpreadsheet aria-hidden="true" />} action={<Link className="gw-btn" to={paths.project(projectId)}>Subir el paquete</Link>}>
        El estudio todavía no tiene itemizado. Sube el ZIP de la licitación con su itemizado XLSX.
      </EmptyState>
    );
  }

  const current = budget.data ?? null;
  const busy = save.isPending || importPrice.isPending;

  function persist(change: Parameters<typeof budgetInput>[1]) {
    if (!current) return;
    setError(null);
    save.mutate(budgetInput(current, change), { onError: (cause) => setError(propuestaError(cause)) });
  }

  function pick(row: ValuedItem, price: PriceOut | null) {
    if (!current) return;
    const others = current.items.flatMap((r) => (r.pricing && r.item.id !== row.item.id ? [r.pricing] : []));
    const selection = price
      ? [{
          item_id: row.item.id,
          item_version: row.item.review.version,
          price_id: price.id,
          reviewer,
          specification: row.item.description,
          inclusions: 'Según el itemizado y las especificaciones del mandante',
          cost_basis: `PU ${price.reference} v${price.version}`,
        }]
      : [];
    persist({ selections: [...others, ...selection] });
  }

  function addPrice(row: ValuedItem, amount: string) {
    if (!current) return;
    setError(null);
    importPrice.mutate(
      {
        reference: `${row.item.code} · ${row.item.unit}`,
        description: row.item.description,
        unit: row.item.unit,
        currency: current.currency,
        amount,
        source: { document: 'Ingreso en la propuesta', locator: row.item.code, detail: `PU ingresado por ${reviewer}` },
      },
      { onSuccess: (price) => pick(row, price), onError: (cause) => setError(propuestaError(cause)) },
    );
  }

  function saveSettings(values: SettingsValues) {
    setError(null);
    const input = {
      currency: values.currency,
      clp_per_uf: values.clpPerUf === '' ? null : values.clpPerUf,
      general_expenses_pct: values.gg,
      profit_pct: values.profit,
      taxable: values.taxable,
    };
    save.mutate(current ? budgetInput(current, input) : { version: 0, selections: [], notes: [], ...input }, {
      onError: (cause) => setError(propuestaError(cause)),
    });
  }

  const priced = rows.filter((row) => row.subtotal !== null).length;
  const quantified = rows.filter((row) => decimalToNumber(row.item.review.quantity) !== null).length;

  return (
    <div className="gw-prop">
      <SettingsForm key={current?.version ?? 0} budget={current} defaults={{ gg: presupuesto.settings.gg, profit: presupuesto.settings.utilidades }} pending={save.isPending} onSave={saveSettings} />
      {error && <ErrorAlert small>{error}</ErrorAlert>}
      <p className="gw-muted gw-prop__summary">
        {rows.length} partidas · {quantified} con cantidad · {priced} valorizadas.
        {!current && ' Crea el presupuesto para asignar precios unitarios.'}
      </p>
      <div className="gw-card gw-prop__scroll">
        <table className="gw-prop__table">
          <thead>
            <tr>
              <th scope="col">Código</th>
              <th scope="col">Partida</th>
              <th scope="col">Unidad</th>
              <th scope="col" className="gw-prop__num">Cantidad</th>
              <th scope="col">Estado</th>
              <th scope="col">Evidencia</th>
              <th scope="col">Decisión</th>
              <th scope="col" className="gw-prop__num">PU</th>
              <th scope="col" className="gw-prop__num">Subtotal</th>
              <th scope="col">Falta</th>
            </tr>
          </thead>
          {chapters.map((group, index) => (
            <tbody key={`${group.chapter}-${index}`}>
              <tr className="gw-prop__chapter">
                <th scope="colgroup" colSpan={10}>{group.chapter}</th>
              </tr>
              {group.rows.map((row) => (
                <Row key={row.item.id} projectId={projectId} row={row} budget={current} prices={prices.data ?? []} busy={busy} onPick={pick} onNew={addPrice} />
              ))}
            </tbody>
          ))}
        </table>
      </div>
      {current && <Totals budget={current} />}
      {current && <Outputs projectId={projectId} budget={current} />}
    </div>
  );
}
