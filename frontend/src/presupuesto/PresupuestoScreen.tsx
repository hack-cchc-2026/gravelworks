import { ChevronDown, ChevronRight, ChevronUp, Download, FileText, GitCompareArrows, ListChecks } from 'lucide-react';
import { Fragment, useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage, IS_MOCK } from '../api';
import { useProject } from '../api/queries';
import { paths } from '../app/paths';
import { CompararPanel } from '../comparables/CompararPanel';
import { UOM_LABEL } from '../domain/quantityMatrix';
import { useDetailedGg } from '../gastos/useDetailedGg';
import { downloadCsv } from '../itemizado/csv';
import { CurrencyToggle } from '../itemizado/CurrencyToggle';
import { CURRENCY_LABEL, formatMoney, type Currency } from '../itemizado/money';
import { usePrices, type Prices } from '../itemizado/prices';
import { pendingNotice, subtotalOf, summarize, type ItemRow } from '../itemizado/rows';
import { useItemizado } from '../itemizado/useItemizado';
import { plural } from '../lib/format';
import { useNotasImprimibles } from '../notas/useNotasImprimibles';
import { ProjectActions, ProjectNote } from '../project/ProjectLayout';
import { useActionsCollapsed } from '../project/slots';
import { formatQuantityValue } from '../lib/quantities';
import { useMateriales } from '../materiales/store';
import { OverflowMenu } from '../ui/OverflowMenu';
import { useCollapsedGroups } from '../ui/useCollapsedGroups';
import { apuTotal, copyApu, followsApu, PRICE_SOURCE_LABEL, priceFromApu, priceSource, type Apu, type PriceSource } from './apu';
import { ApuEditor, type CopyTarget } from './ApuEditor';
import { BudgetPrintView } from './BudgetPrintView';
import { apuFileName, buildApuCsv, buildPresupuestoCsv, presupuestoFileName, rowTitle } from './csv';
import { apuFromReference, buildExampleApus, referencesFor } from './examples';
import { PERCENT_ERROR } from './amounts';
import { NumberInput } from './NumberInput';
import { formatPercent, incidence, IVA_PERCENT, missingRows, missingText, parsePercent, percentToText, pricePerArea, summarizeOffer, totalLabel, type Percentages } from './summary';
import { flattenGroups, groupRows, groupSubtotal, startNumbers, subtotalLabel, type BudgetGroup } from './groups';
import { useLatestAreas } from './useLatestAreas';
import { useApus, usePresupuestoSettings } from './stores';
import './presupuesto.css';
import { useViewAgent } from '../assistant/viewAgent/registry';
import { usePresupuestoView } from '../assistant/views/presupuesto';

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
  useViewAgent(usePresupuestoView(projectId));
  const project = useProject(projectId);
  const itemizado = useItemizado(projectId);
  const { prices, currency, setPrice, setCurrency } = usePrices(projectId);
  const { apus, setApu, setMany } = useApus(projectId);
  const { settings, update } = usePresupuestoSettings(projectId);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [applyingKey, setApplyingKey] = useState<string | null>(null);
  const [comparing, setComparing] = useState(false);
  const [printing, setPrinting] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const { elements } = useMateriales(projectId);
  const folded = useCollapsedGroups(projectId, 'presupuesto');
  // The rows go by building element (the one of Materiales), so each group has its subtotal; the numbers follow what is shown.
  const groups = groupRows(itemizado.rows, elements);
  const rows = flattenGroups(groups);

  // The itemizado holds the price that counts, so both screens add up the same direct cost. A price typed by hand
  // there is never overwritten here: it stays until the person asks for "Usar APU".
  const summary = summarize(rows, prices);
  const ggDetail = useDetailedGg(projectId, summary.directCost, currency);
  const offer = summarizeOffer(summary.directCost, settings, currency, ggDetail);
  const notas = useNotasImprimibles(projectId, rows);
  const missing = missingRows(summary);

  const candidates = areaCandidates(rows);
  const latestAreas = useLatestAreas(candidates);
  const areaRow = candidates.find((row) => row.key === settings.areaKey) ?? candidates[0];
  const area = areaRow ? (latestAreas.get(areaRow.key) ?? null) : null;
  const totalPerArea = pricePerArea(offer.total, area, currency);
  const netoPerArea = pricePerArea(offer.neto, area, currency);

  /**
   * Writes the total of the new APU as the price of the row, but only when the price was the APU's (or there was none):
   * an edit of the APU does not overwrite a price somebody typed. Called from the handlers, never from an effect.
   */
  function writePrice(row: ItemRow, before: Apu | undefined, next: Apu) {
    const wanted = priceFromApu(next, currency);
    if (wanted !== undefined && followsApu(before, prices[row.key], currency)) setPrice(row.conditionId, row.qkey, wanted);
  }

  function commit(row: ItemRow, next: Apu | null) {
    const before = apus[row.key];
    setApu(row.key, next);
    if (next) return writePrice(row, before, next);
    // Without APU the price it wrote would stay as a manual one nobody typed: it goes with the APU.
    if (before && priceSource(before, prices[row.key], currency) === 'apu') setPrice(row.conditionId, row.qkey, null);
  }

  function copyTo(source: ItemRow, targetKey: string) {
    const apu = apus[source.key];
    const target = rows.find((row) => row.key === targetKey);
    if (!apu || !target) return;
    const copy = copyApu(apu, makeId);
    setApu(targetKey, copy);
    writePrice(target, apus[targetKey], copy);
  }

  function startFromReference(row: ItemRow, referenceId: string) {
    const reference = referencesFor(row.uom).find((candidate) => candidate.id === referenceId);
    if (!reference) return;
    const next = apuFromReference(reference, makeId);
    setApu(row.key, next);
    writePrice(row, apus[row.key], next);
  }

  function applyApu(row: ItemRow) {
    const wanted = priceFromApu(apus[row.key], currency);
    if (wanted !== undefined) setPrice(row.conditionId, row.qkey, wanted);
    setApplyingKey(null);
  }

  function loadExamples() {
    const found = buildExampleApus(rows, apus, makeId);
    // The examples are written in pesos; the itemizado keeps one currency for all its prices.
    if (currency !== 'CLP') setCurrency('CLP');
    setMany(found);
    // All the prices in one pass, from this handler: one render, nothing written while the screen draws.
    for (const row of rows) {
      const apu = found[row.key];
      if (apu) writePrice(row, undefined, apu);
    }
  }

  const hasExamples = IS_MOCK && Object.keys(buildExampleApus(rows, apus, makeId)).length > 0;
  const anyApu = rows.some((row) => apus[row.key]);

  function downloadPresupuesto() {
    downloadCsv(buildPresupuestoCsv({ rows, prices, currency, percentages: settings, ggPercent: ggDetail, notas }), presupuestoFileName(project.data?.name));
  }

  function downloadApus() {
    downloadCsv(buildApuCsv({ rows, apus, currency }), apuFileName(project.data?.name));
  }

  const unit = CURRENCY_LABEL[currency];
  const compact = useActionsCollapsed();
  // With a single element the subtotal would only repeat the direct cost: the groups show up when there are two or more.
  const grouped = groups.length > 1;
  const starts = startNumbers(groups);

  return (
    <>
      <ProjectActions
        compactItems={[
          { label: 'Descargar presupuesto', icon: <Download aria-hidden="true" />, disabled: rows.length === 0, onSelect: downloadPresupuesto },
          { label: 'Descargar APU', icon: <Download aria-hidden="true" />, disabled: !anyApu, onSelect: downloadApus },
          { label: 'Descargar PDF', icon: <FileText aria-hidden="true" />, disabled: rows.length === 0, onSelect: () => setPrinting(true) },
          { label: 'Comparar con proyectos similares', icon: <GitCompareArrows aria-hidden="true" />, disabled: rows.length === 0, onSelect: () => setComparing(true) },
          IS_MOCK && { label: 'Cargar APU de ejemplo', disabled: !hasExamples, onSelect: loadExamples },
        ]}
      >
        <CurrencyToggle currency={currency} onChange={setCurrency} />
        {IS_MOCK && (
          <button type="button" className="gw-btn gw-btn--text" onClick={loadExamples} disabled={!hasExamples}>
            Cargar APU de ejemplo
          </button>
        )}
        <button type="button" className="gw-btn" onClick={() => setComparing(true)} disabled={rows.length === 0} aria-expanded={comparing}>
          <GitCompareArrows aria-hidden="true" />
          Comparar con proyectos similares
        </button>
        <button type="button" className="gw-btn" onClick={downloadApus} disabled={!anyApu}>
          <Download aria-hidden="true" />
          Descargar APU
        </button>
        <button type="button" className="gw-btn gw-btn--primary" onClick={downloadPresupuesto} disabled={rows.length === 0}>
          <Download aria-hidden="true" />
          Descargar presupuesto
        </button>
        <OverflowMenu
          buttonRef={menuButton}
          items={[
            {
              label: 'Descargar PDF',
              icon: <FileText aria-hidden="true" />,
              title: 'Abrir el presupuesto listo para imprimir o guardar como PDF',
              disabled: rows.length === 0,
              onSelect: () => setPrinting(true),
            },
          ]}
        />
      </ProjectActions>
      {printing && (
        <BudgetPrintView
          projectName={project.data?.name ?? 'Proyecto'}
          groups={groups}
          prices={prices}
          currency={currency}
          percentages={settings}
          ggPercent={ggDetail}
          notas={notas}
          offer={offer}
          missing={missing}
          onClose={() => {
            setPrinting(false);
            menuButton.current?.focus();
          }}
        />
      )}

      {compact && rows.length > 0 && <CurrencyToggle currency={currency} onChange={setCurrency} inBody />}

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

      {comparing && rows.length > 0 && <CompararPanel projectId={projectId} projectName={project.data?.name} area={area} onClose={() => setComparing(false)} />}

      {rows.length > 0 && (
        <>
          <div className="gw-presupuesto__cards">
            <SummaryCard label="Costo directo" value={formatMoney(offer.directCost, currency)} />
            <SummaryCard label="Neto" value={formatMoney(offer.neto, currency)} />
            <SummaryCard
              label={totalLabel(missing)}
              value={formatMoney(offer.total, currency)}
              note={missing > 0 ? `IVA incluido. ${missingText(missing)}` : 'IVA incluido'}
            />
            <AreaCard
              candidates={candidates}
              selected={areaRow}
              area={area}
              areas={latestAreas}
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
                {groups.map((group, groupIndex) => {
                  const isFolded = grouped && folded.isFolded(group.id);
                  return (
                    <tbody key={group.id}>
                      {grouped && <GroupHeader group={group} prices={prices} currency={currency} folded={isFolded} onToggle={() => folded.toggle(group.id)} />}
                      {!isFolded && group.rows.map((row, rowIndex) => {
                        const index = starts[groupIndex] + rowIndex;
                        const apu = apus[row.key];
                        const source = priceSource(apu, prices[row.key], currency);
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
                              price={prices[row.key]}
                              source={source}
                              origin={apu?.origin}
                              subtotal={subtotalOf(row, prices)}
                              directCost={summary.directCost}
                              currency={currency}
                              hasApu={Boolean(apu)}
                              onApply={() => (prices[row.key] === undefined ? applyApu(row) : setApplyingKey(row.key))}
                              open={open}
                              onToggle={() => setOpenKey(open ? null : row.key)}
                            />
                            {applyingKey === row.key && (
                              <ApplyQuestion
                                title={rowTitle(row, rows)}
                                current={prices[row.key]}
                                wanted={apuTotal(apu, currency)}
                                currency={currency}
                                onCancel={() => setApplyingKey(null)}
                                onConfirm={() => applyApu(row)}
                              />
                            )}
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
                                    references={referencesFor(row.uom)}
                                    makeId={makeId}
                                    onChange={(next) => commit(row, next)}
                                    onCopy={(targetKey) => copyTo(row, targetKey)}
                                    onUseReference={(referenceId) => startFromReference(row, referenceId)}
                                  />
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  );
                })}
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
                        {field === 'gg' && ggDetail !== null ? (
                          <Link to={paths.gastos(projectId)} className="gw-presupuesto__gg-source" title="Ver el detalle de los gastos generales">
                            GG detallado: {formatPercent(ggDetail)}
                          </Link>
                        ) : (
                          <PercentField label={`Porcentaje de ${label.toLowerCase()}`} value={settings[field]} onChange={(value) => update({ [field]: value })} />
                        )}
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
                      {totalLabel(missing)}
                    </th>
                    <td className="gw-presupuesto__num">{formatMoney(offer.total, currency)}</td>
                    <td colSpan={2} />
                  </tr>
                  {missing > 0 && (
                    <tr className="gw-presupuesto__foot-missing">
                      <td colSpan={8} className="gw-muted">
                        {missingText(missing)} Un precio que falta no se cuenta como cero.
                      </td>
                    </tr>
                  )}
                </tfoot>
              </table>
            </div>
          </div>
        </>
      )}
    </>
  );
}

type GroupHeaderProps = {
  group: BudgetGroup;
  prices: Prices;
  currency: Currency;
  folded: boolean;
  onToggle: () => void;
};

/** The head of a group: it folds and unfolds its rows, and shows their subtotal, partial while some row has no price. */
function GroupHeader({ group, prices, currency, folded, onToggle }: GroupHeaderProps) {
  const { amount, missing } = groupSubtotal(group, prices, currency);
  // With no price in any row there is no subtotal to show: a missing price is not zero.
  const unpriced = missing === group.rows.length;
  return (
    <tr className="gw-presupuesto__section">
      <th scope="colgroup" colSpan={5}>
        <button type="button" className="gw-presupuesto__group-toggle" aria-expanded={!folded} onClick={onToggle}>
          {folded ? <ChevronRight aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
          <span>{group.label}</span>
          <span className="gw-muted gw-presupuesto__group-count">{plural(group.rows.length, 'fila', 'filas')}</span>
        </button>
      </th>
      <td className="gw-presupuesto__num">
        <span className="gw-sr-only">
          {subtotalLabel(missing)} de {group.label}:{' '}
        </span>
        <span className="gw-presupuesto__group-amount" title={unpriced ? missingText(missing) : undefined}>
          {unpriced ? '—' : formatMoney(amount, currency)}
        </span>
        {missing > 0 && !unpriced && (
          <span className="gw-badge gw-badge--warning gw-presupuesto__group-partial" title={missingText(missing)}>
            parcial
          </span>
        )}
      </td>
      <td colSpan={2} />
    </tr>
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
  /** Area of each candidate counting the newest revision of every sheet. */
  areas: ReadonlyMap<string, number | null>;
  totalPerArea: number | null;
  netoPerArea: number | null;
  currency: Currency;
  onSelect: (key: string) => void;
};

/** Price per built m²: the total of the offer over the area of a slab or raft. Hidden when no row qualifies. */
function AreaCard({ candidates, selected, area, areas, totalPerArea, netoPerArea, currency, onSelect }: AreaCardProps) {
  const selectId = useId();
  if (!selected || area === null || totalPerArea === null) {
    return (
      <div className="gw-card gw-card--pad gw-presupuesto__stat">
        <span className="gw-presupuesto__stat-label">Precio por m²</span>
        <span className="gw-muted gw-presupuesto__stat-note">
          {selected ? 'Falta el área de la revisión más nueva.' : 'Mide una losa o un radier para calcularlo.'}
        </span>
      </div>
    );
  }
  return (
    <div className="gw-card gw-card--pad gw-presupuesto__stat">
      <label className="gw-presupuesto__stat-label" htmlFor={selectId}>
        Precio por m²
      </label>
      <strong className="gw-num gw-presupuesto__stat-value">{formatMoney(totalPerArea, currency)}</strong>
      <span className="gw-muted gw-presupuesto__stat-note">Neto {formatMoney(netoPerArea ?? 0, currency)}. Cuenta la revisión más nueva de cada hoja.</span>
      <select id={selectId} className="gw-select gw-input--sm" value={selected.key} onChange={(event) => onSelect(event.target.value)}>
        {candidates.map((row) => (
          <option key={row.key} value={row.key}>
            {row.name} · {formatQuantityValue(areas.get(row.key) ?? null, row.uom)} m²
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
  source: PriceSource;
  /** Where the APU came from, when it started from a reference. */
  origin: string | undefined;
  subtotal: number | null;
  directCost: number;
  currency: Currency;
  hasApu: boolean;
  open: boolean;
  onToggle: () => void;
  /** Puts the total of the APU as the price of the row. */
  onApply: () => void;
};

function BudgetRow({ index, row, title, price, source, origin, subtotal, directCost, currency, hasApu, open, onToggle, onApply }: BudgetRowProps) {
  const pending = row.pending !== null;
  const share = incidence(subtotal, directCost);
  const apuAside = source === 'diverged' || source === 'unapplied';
  return (
    <tr className={pending ? 'gw-presupuesto__row is-pending' : 'gw-presupuesto__row'}>
      <td className="gw-presupuesto__index gw-num">{index}</td>
      <th scope="row" className="gw-presupuesto__name">
        <span className="gw-presupuesto__title">
          <span className="gw-swatch" style={{ '--swatch': row.color } as CSSProperties} aria-hidden="true" />
          <span>{title}</span>
        </span>
        {origin && <span className="gw-muted gw-presupuesto__origin-line">{origin}</span>}
        {pending && <span className="gw-badge gw-badge--warning gw-presupuesto__pending">{row.pending}</span>}
      </th>
      <td>{UOM_LABEL[row.uom] ?? row.uom}</td>
      <td className="gw-presupuesto__num">{formatQuantityValue(row.value, row.uom)}</td>
      <td className="gw-presupuesto__num">
        <span className="gw-presupuesto__price">
          {price === undefined ? <span className="gw-muted">Sin precio</span> : <span>{formatMoney(price, currency)}</span>}
          {price !== undefined && source !== 'none' && source !== 'unapplied' && (
            <span className={source === 'apu' ? 'gw-badge gw-badge--accent' : 'gw-badge gw-badge--outline'}>{PRICE_SOURCE_LABEL[source]}</span>
          )}
          {apuAside && (
            <button type="button" className="gw-btn gw-btn--text gw-btn--sm" onClick={onApply} aria-label={`Usar APU de ${title}`}>
              Usar APU
            </button>
          )}
        </span>
      </td>
      <td className="gw-presupuesto__num">
        {pending || subtotal === null ? <span className="gw-muted">{pending ? '—' : 'Sin precio'}</span> : formatMoney(subtotal, currency)}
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

type ApplyQuestionProps = {
  title: string;
  current: number | undefined;
  wanted: number;
  currency: Currency;
  onCancel: () => void;
  onConfirm: () => void;
};

/** Asks before the price typed by hand in the itemizado is replaced by the total of the APU. */
function ApplyQuestion({ title, current, wanted, currency, onCancel, onConfirm }: ApplyQuestionProps) {
  const questionId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => cancelRef.current?.focus(), []);
  return (
    <tr className="gw-presupuesto__confirm-row">
      <td colSpan={8}>
        <div
          role="alertdialog"
          aria-label="Usar el APU"
          aria-describedby={questionId}
          className="gw-presupuesto__confirm"
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.stopPropagation();
            onCancel();
          }}
        >
          <p id={questionId}>
            {current === undefined ? '' : `El precio de ${title} es ${formatMoney(current, currency)}. `}
            ¿Cambiarlo por {formatMoney(wanted, currency)}, el total del APU? También cambia en el itemizado.
          </p>
          <div className="gw-presupuesto__confirm-actions">
            <button ref={cancelRef} type="button" className="gw-btn gw-btn--sm" onClick={onCancel}>
              Cancelar
            </button>
            <button type="button" className="gw-btn gw-btn--sm gw-btn--danger-solid" onClick={onConfirm}>
              Cambiar precio
            </button>
          </div>
        </div>
      </td>
    </tr>
  );
}
