import { ChevronDown, ChevronUp, Download, ListChecks } from 'lucide-react';
import { Fragment, useEffect, useId, useState, type CSSProperties } from 'react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage, IS_MOCK } from '../api';
import { useProject } from '../api/queries';
import { paths } from '../app/paths';
import { UOM_LABEL } from '../domain/quantityMatrix';
import { downloadCsv } from '../itemizado/csv';
import { CURRENCIES, CURRENCY_LABEL, formatMoney, type Currency } from '../itemizado/money';
import { usePrices } from '../itemizado/prices';
import { pendingNotice, subtotalOf, summarize, type ItemRow } from '../itemizado/rows';
import { useItemizado } from '../itemizado/useItemizado';
import { plural } from '../lib/format';
import { ProjectActions, ProjectNote } from '../project/ProjectLayout';
import { formatQuantityValue, roundQuantity } from '../lib/quantities';
import { apuTotal, copyApu, type Apu, PRICE_SOURCE_LABEL, priceFromApu, priceSource } from './apu';
import { ApuEditor, type CopyTarget } from './ApuEditor';
import { apuFileName, buildApuCsv, buildPresupuestoCsv, presupuestoFileName, rowTitle } from './csv';
import { buildExampleApus } from './examples';
import { PERCENT_ERROR } from './amounts';
import { NumberInput } from './NumberInput';
import { formatPercent, incidence, IVA_PERCENT, parsePercent, percentToText, pricePerArea, summarizeOffer, type Percentages } from './summary';
import { useApus, usePresupuestoSettings } from './stores';
import './presupuesto.css';

const makeId = () => crypto.randomUUID();

/** Rows that can give the built area: a slab or a raft measured in square metres. */
function areaCandidates(rows: readonly ItemRow[]): ItemRow[] {
  return rows.filter((row) => row.uom === 'SM' && row.kind === 'area' && row.pending === null && (row.value ?? 0) > 0 && /losa|radier/i.test(row.name));
}

type PercentRow = { field: keyof Percentages; label: string };

const PERCENT_ROWS: PercentRow[] = [
  { field: 'gg', label: 'Gastos generales' },
  { field: 'utilidades', label: 'Utilidades' },
  { field: 'imprevistos', label: 'Imprevistos' },
];

const PERCENT_HINT: Record<keyof Percentages, string> = {
  gg: 'Sobre el costo directo',
  utilidades: 'Sobre costo directo y gastos generales',
  imprevistos: 'Sobre el costo directo',
};

/**
 * Presupuesto of the project: the unit price of each itemizado row built from its APU (or typed by hand in the
 * itemizado), the direct cost, and the offer with gastos generales, utilidades, imprevistos and IVA.
 * The screen has no head of its own: the project layout puts the title and the tabs around it.
 */
export function PresupuestoScreen() {
  const { projectId = '' } = useParams();
  const project = useProject(projectId);
  const itemizado = useItemizado(projectId);
  const { prices, currency, setPrice, setCurrency } = usePrices(projectId);
  const { apus, setApu, setMany } = useApus(projectId);
  const { settings, update } = usePresupuestoSettings(projectId);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const { rows } = itemizado;

  // One source for the unit price: a row with an APU holds its total in the itemizado too. Writes only on a difference.
  useEffect(() => {
    for (const row of rows) {
      const wanted = priceFromApu(apus[row.key], currency);
      if (wanted !== undefined && prices[row.key] !== wanted) setPrice(row.conditionId, row.qkey, wanted);
    }
  }, [rows, apus, prices, currency, setPrice]);

  const priceOf = (row: ItemRow): number | undefined => priceFromApu(apus[row.key], currency) ?? prices[row.key];
  // The same prices the itemizado shows, so both screens give the same direct cost.
  const shownPrices: Record<string, number> = {};
  for (const row of rows) {
    const price = priceOf(row);
    if (price !== undefined) shownPrices[row.key] = price;
  }
  const summary = summarize(rows, shownPrices);
  const offer = summarizeOffer(summary.directCost, settings, currency);
  const rawDirectCost = summary.directCost;

  const candidates = areaCandidates(rows);
  const areaRow = candidates.find((row) => row.key === settings.areaKey) ?? candidates[0];
  const area = areaRow && areaRow.value !== null ? roundQuantity(areaRow.value, areaRow.uom) : null;
  const totalPerArea = pricePerArea(offer.total, area, currency);
  const netoPerArea = pricePerArea(offer.neto, area, currency);

  function commit(row: ItemRow, next: Apu | null) {
    const before = apus[row.key];
    setApu(row.key, next);
    // Without APU the price it wrote would stay as a manual one nobody typed: it goes with the APU.
    if (next === null && before && prices[row.key] === apuTotal(before, currency)) setPrice(row.conditionId, row.qkey, null);
  }

  function copyTo(source: ItemRow, targetKey: string) {
    const apu = apus[source.key];
    if (apu) setApu(targetKey, copyApu(apu, makeId));
  }

  function loadExamples() {
    const found = buildExampleApus(rows, apus, makeId);
    // The examples are written in pesos; the itemizado keeps one currency for all its prices.
    if (currency !== 'CLP') setCurrency('CLP');
    setMany(found);
  }

  const hasExamples = IS_MOCK && Object.keys(buildExampleApus(rows, apus, makeId)).length > 0;
  const anyApu = rows.some((row) => apus[row.key]);

  function downloadPresupuesto() {
    downloadCsv(buildPresupuestoCsv({ rows, prices: shownPrices, currency, percentages: settings }), presupuestoFileName(project.data?.name));
  }

  function downloadApus() {
    downloadCsv(buildApuCsv({ rows, apus, currency }), apuFileName(project.data?.name));
  }

  const unit = CURRENCY_LABEL[currency];

  return (
    <>
      <ProjectActions>
        <div className="gw-segmented" role="group" aria-label="Moneda">
          {CURRENCIES.map((option) => (
            <button key={option} type="button" aria-pressed={option === currency} onClick={() => setCurrency(option)}>
              {CURRENCY_LABEL[option]}
            </button>
          ))}
        </div>
        {IS_MOCK && (
          <button type="button" className="gw-btn gw-btn--text" onClick={loadExamples} disabled={!hasExamples}>
            Cargar APU de ejemplo
          </button>
        )}
        <button type="button" className="gw-btn" onClick={downloadApus} disabled={!anyApu}>
          <Download aria-hidden="true" />
          Descargar APU
        </button>
        <button type="button" className="gw-btn gw-btn--primary" onClick={downloadPresupuesto} disabled={rows.length === 0}>
          <Download aria-hidden="true" />
          Descargar presupuesto
        </button>
      </ProjectActions>

      {rows.length > 0 && (summary.pendingRows > 0 || summary.unpricedRows > 0) && (
        <ProjectNote>
          <span title={summary.pendingRows > 0 ? pendingNotice(summary.pendingRows) : undefined}>
            {[
              summary.pendingRows > 0 ? plural(summary.pendingRows, 'fila pendiente', 'filas pendientes') : null,
              summary.unpricedRows > 0 ? plural(summary.unpricedRows, 'fila sin precio', 'filas sin precio') : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </ProjectNote>
      )}

      {itemizado.error !== null && (
        <div className="gw-alert" role="alert">
          <span>{errorMessage(itemizado.error)}</span>
          <button type="button" className="gw-btn" onClick={itemizado.refetch}>
            Reintentar
          </button>
        </div>
      )}

      {itemizado.isLoading && (
        <div className="gw-card gw-card--pad" aria-busy="true" aria-label="Cargando el presupuesto">
          <span className="gw-skeleton gw-skeleton--text" style={{ width: '60%' }} />
        </div>
      )}

      {!itemizado.isLoading && itemizado.error === null && rows.length === 0 && (
        <div className="gw-card gw-empty">
          <ListChecks aria-hidden="true" />
          <div>
            <h2>Todavía no hay partidas</h2>
            <p className="gw-muted">Crea partidas y mide en el plano: aquí aparecen para armar su precio y el presupuesto.</p>
          </div>
          <Link to={paths.project(projectId)} className="gw-btn">
            Ver las hojas
          </Link>
        </div>
      )}

      {rows.length > 0 && (
        <>
          <div className="gw-presupuesto__cards">
            <SummaryCard label="Costo directo" value={formatMoney(offer.directCost, currency)} />
            <SummaryCard label="Neto" value={formatMoney(offer.neto, currency)} />
            <SummaryCard label="Total" value={formatMoney(offer.total, currency)} note="IVA incluido" />
            <AreaCard
              candidates={candidates}
              selected={areaRow}
              area={area}
              totalPerArea={totalPerArea}
              netoPerArea={netoPerArea}
              currency={currency}
              onSelect={(key) => update({ areaKey: key })}
            />
          </div>

          <div className="gw-card gw-presupuesto__card">
            <div className="gw-presupuesto__scroll" role="region" aria-label="Tabla del presupuesto" tabIndex={0}>
              <table className="gw-presupuesto__table">
                <thead>
                  <tr>
                    <th scope="col">Ítem</th>
                    <th scope="col">Partida</th>
                    <th scope="col">Unidad</th>
                    <th scope="col" className="gw-presupuesto__num">
                      Cantidad
                    </th>
                    <th scope="col" className="gw-presupuesto__num">
                      Precio unitario ({unit})
                    </th>
                    <th scope="col" className="gw-presupuesto__num">
                      Subtotal ({unit})
                    </th>
                    <th scope="col" className="gw-presupuesto__num">
                      Incidencia
                    </th>
                    <th scope="col">
                      <span className="gw-sr-only">APU</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => {
                    const price = priceOf(row);
                    const open = openKey === row.key;
                    const targets: CopyTarget[] = rows
                      .filter((other) => other.key !== row.key && other.uom === row.uom)
                      .map((other) => ({ key: other.key, title: rowTitle(other, rows), hasApu: Boolean(apus[other.key]) }));
                    return (
                      <Fragment key={row.key}>
                        <BudgetRow
                          index={index + 1}
                          row={row}
                          title={rowTitle(row, rows)}
                          price={price}
                          source={priceSource(apus[row.key], prices[row.key], currency)}
                          subtotal={subtotalOf(row, shownPrices)}
                          directCost={rawDirectCost}
                          currency={currency}
                          hasApu={Boolean(apus[row.key])}
                          open={open}
                          onToggle={() => setOpenKey(open ? null : row.key)}
                        />
                        {open && (
                          <tr className="gw-presupuesto__apu-row" id={`apu-${row.key}`}>
                            <td colSpan={8}>
                              <ApuEditor
                                key={row.key}
                                title={rowTitle(row, rows)}
                                unit={UOM_LABEL[row.uom] ?? row.uom}
                                apu={apus[row.key]}
                                currency={currency}
                                copyTargets={targets}
                                makeId={makeId}
                                onChange={(next) => commit(row, next)}
                                onCopy={(targetKey) => copyTo(row, targetKey)}
                              />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="gw-presupuesto__foot-title">
                    <th scope="colgroup" colSpan={8}>
                      Resumen de la oferta
                    </th>
                  </tr>
                  <tr>
                    <th scope="row" colSpan={5}>
                      Costo directo
                    </th>
                    <td className="gw-presupuesto__num">{formatMoney(offer.directCost, currency)}</td>
                    <td colSpan={2} />
                  </tr>
                  {PERCENT_ROWS.map(({ field, label }) => (
                    <tr key={field}>
                      <th scope="row" colSpan={4}>
                        {label}
                        <span className="gw-muted gw-presupuesto__hint"> · {PERCENT_HINT[field]}</span>
                      </th>
                      <td className="gw-presupuesto__num">
                        <PercentField label={`Porcentaje de ${label.toLowerCase()}`} value={settings[field]} onChange={(value) => update({ [field]: value })} />
                      </td>
                      <td className="gw-presupuesto__num">{formatMoney(offer[field], currency)}</td>
                      <td colSpan={2} />
                    </tr>
                  ))}
                  <tr className="gw-presupuesto__foot-strong">
                    <th scope="row" colSpan={5}>
                      Neto
                    </th>
                    <td className="gw-presupuesto__num">{formatMoney(offer.neto, currency)}</td>
                    <td colSpan={2} />
                  </tr>
                  <tr>
                    <th scope="row" colSpan={4}>
                      IVA
                    </th>
                    <td className="gw-presupuesto__num gw-muted">{IVA_PERCENT} %</td>
                    <td className="gw-presupuesto__num">{formatMoney(offer.iva, currency)}</td>
                    <td colSpan={2} />
                  </tr>
                  <tr className="gw-presupuesto__foot-total">
                    <th scope="row" colSpan={5}>
                      Total
                    </th>
                    <td className="gw-presupuesto__num">{formatMoney(offer.total, currency)}</td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </>
      )}
    </>
  );
}

function SummaryCard({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="gw-card gw-card--pad gw-presupuesto__stat">
      <span className="gw-presupuesto__stat-label">{label}</span>
      <strong className="gw-num gw-presupuesto__stat-value">{value}</strong>
      {note && <span className="gw-muted gw-presupuesto__stat-note">{note}</span>}
    </div>
  );
}

type AreaCardProps = {
  candidates: ItemRow[];
  selected: ItemRow | undefined;
  area: number | null;
  totalPerArea: number | null;
  netoPerArea: number | null;
  currency: Currency;
  onSelect: (key: string) => void;
};

/** Price per built m²: the total of the offer over the area of a slab or raft. Hidden when no row qualifies. */
function AreaCard({ candidates, selected, area, totalPerArea, netoPerArea, currency, onSelect }: AreaCardProps) {
  const selectId = useId();
  if (!selected || area === null || totalPerArea === null) {
    return (
      <div className="gw-card gw-card--pad gw-presupuesto__stat">
        <span className="gw-presupuesto__stat-label">Precio por m²</span>
        <span className="gw-muted gw-presupuesto__stat-note">Mide una losa o un radier para calcularlo.</span>
      </div>
    );
  }
  return (
    <div className="gw-card gw-card--pad gw-presupuesto__stat">
      <label className="gw-presupuesto__stat-label" htmlFor={selectId}>
        Precio por m²
      </label>
      <strong className="gw-num gw-presupuesto__stat-value">{formatMoney(totalPerArea, currency)}</strong>
      <span className="gw-muted gw-presupuesto__stat-note">Neto {formatMoney(netoPerArea ?? 0, currency)}</span>
      <select id={selectId} className="gw-select gw-input--sm" value={selected.key} onChange={(event) => onSelect(event.target.value)}>
        {candidates.map((row) => (
          <option key={row.key} value={row.key}>
            {row.name} · {formatQuantityValue(row.value, row.uom)} m²
          </option>
        ))}
      </select>
    </div>
  );
}

function PercentField({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <span className="gw-presupuesto__percent">
      <NumberInput label={label} value={value} parse={parsePercent} format={percentToText} error={PERCENT_ERROR} onChange={onChange} />
      <span aria-hidden="true">%</span>
    </span>
  );
}

type BudgetRowProps = {
  index: number;
  row: ItemRow;
  title: string;
  price: number | undefined;
  source: ReturnType<typeof priceSource>;
  subtotal: number | null;
  directCost: number;
  currency: Currency;
  hasApu: boolean;
  open: boolean;
  onToggle: () => void;
};

function BudgetRow({ index, row, title, price, source, subtotal, directCost, currency, hasApu, open, onToggle }: BudgetRowProps) {
  const pending = row.pending !== null;
  const share = incidence(subtotal, directCost);
  return (
    <tr className={pending ? 'gw-presupuesto__row is-pending' : 'gw-presupuesto__row'}>
      <td className="gw-presupuesto__index gw-num">{index}</td>
      <th scope="row" className="gw-presupuesto__name">
        <span className="gw-presupuesto__title">
          <span className="gw-swatch" style={{ '--swatch': row.color } as CSSProperties} aria-hidden="true" />
          <span>{title}</span>
        </span>
        {pending && <span className="gw-badge gw-badge--warning gw-presupuesto__pending">{row.pending}</span>}
      </th>
      <td>{UOM_LABEL[row.uom] ?? row.uom}</td>
      <td className="gw-presupuesto__num">{formatQuantityValue(row.value, row.uom)}</td>
      <td className="gw-presupuesto__num">
        {price === undefined ? (
          <span className="gw-muted">Sin precio</span>
        ) : (
          <span className="gw-presupuesto__price">
            <span>{formatMoney(price, currency)}</span>
            {source !== 'none' && (
              <span className={source === 'apu' ? 'gw-badge gw-badge--accent' : 'gw-badge gw-badge--outline'}>{PRICE_SOURCE_LABEL[source]}</span>
            )}
          </span>
        )}
      </td>
      <td className="gw-presupuesto__num">
        {pending || subtotal === null ? <span className="gw-muted">—</span> : formatMoney(subtotal, currency)}
      </td>
      <td className="gw-presupuesto__num">{share === null ? <span className="gw-muted">—</span> : formatPercent(share)}</td>
      <td className="gw-presupuesto__action">
        <button
          type="button"
          className="gw-btn gw-btn--sm"
          aria-expanded={open}
          aria-controls={`apu-${row.key}`}
          aria-label={`${hasApu ? 'Editar APU' : 'Armar APU'} de ${title}`}
          onClick={onToggle}
        >
          {hasApu ? 'Editar APU' : 'Armar APU'}
          {open ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
        </button>
      </td>
    </tr>
  );
}
