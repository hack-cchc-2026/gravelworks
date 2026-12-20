import { Download, GitCompareArrows } from 'lucide-react';
import { useMemo, useState, type CSSProperties } from 'react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage } from '../api';
import { usePages, useProject } from '../api/queries';
import type { Condition, Page, Shape } from '../api/types';
import { paths } from '../app/paths';
import { useCompactBar } from '../app/useMediaQuery';
import { useConditions } from '../conditions/queries';
import { UOM_LABEL } from '../domain/quantityMatrix';
import { contentBox, type NormRect } from '../editor/contentBox';
import { downloadCsv } from '../itemizado/csv';
import '../itemizado/itemizado.css';
import { CURRENCY_LABEL } from '../itemizado/money';
import { usePrices } from '../itemizado/prices';
import { plural } from '../lib/format';
import { ProjectActions, ProjectFilters, ProjectNote } from '../project/ProjectLayout';
import { formatQuantityValue } from '../lib/quantities';
import { OverflowMenu, type OverflowMenuItem } from '../ui/OverflowMenu';
import './comparar.css';
import { ComparePlan } from './ComparePlan';
import { buildChangesCsv, changesFileName } from './csv';
import { diffTakeoffs, hasChange, summarizeDiff, type DiffRow } from './diff';
import { formatPercent, formatSignedMoney, formatSignedQuantity, STATUS_LABEL } from './format';
import { proposePair } from './pairs';
import { shortSheetName } from './sheetLabel';
import { useSupersededPages } from './superseded';
import { changedShapes, NO_CHANGES, type SheetChanges } from './changes';
import { useTakeoffOf } from './useTakeoffOf';
import { useViewAgent } from '../assistant/viewAgent/registry';
import { useVersionesView } from '../assistant/views/versiones';

const STATUS_BADGE: Record<DiffRow['status'], string> = {
  changed: 'gw-badge gw-badge--info',
  same: 'gw-badge gw-badge--outline',
  added: 'gw-badge gw-badge--success',
  removed: 'gw-badge gw-badge--danger',
  pending: 'gw-badge gw-badge--warning',
};

/**
 * Compare two sheets of a project (the old and the new revision of a drawing): what changed in quantities and in
 * direct cost, and where in the plan. Only the body: the title and the tabs belong to the project layout.
 * It states quantities and cost and nothing else; why a quantity moved is not for this screen to say.
 */
export function CompararScreen() {
  const { projectId = '' } = useParams();
  useViewAgent(useVersionesView(projectId));
  const project = useProject(projectId);
  const pages = usePages(projectId);
  const conditions = useConditions(projectId);
  const { prices, currency } = usePrices(projectId);
  const superseded = useSupersededPages(projectId);

  const ready = useMemo(() => (pages.data ?? []).filter((page) => page.status === 'ready'), [pages.data]);
  const proposal = useMemo(() => proposePair(ready), [ready]);
  const [choice, setChoice] = useState<{ before?: string; after?: string }>({});
  const pick = (id: string | undefined) => ready.find((page) => page.id === id);
  const before: Page | undefined = pick(choice.before) ?? proposal?.before;
  const after: Page | undefined = pick(choice.after) ?? proposal?.after;
  const samePage = before !== undefined && before.id === after?.id;

  const beforeTakeoff = useTakeoffOf(before?.id);
  const afterTakeoff = useTakeoffOf(after?.id);

  const [onlyChanges, setOnlyChanges] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);

  const rows = useMemo(
    () =>
      beforeTakeoff.data && afterTakeoff.data && conditions.data && !samePage
        ? diffTakeoffs({ conditions: conditions.data, before: beforeTakeoff.data, after: afterTakeoff.data, prices })
        : [],
    [beforeTakeoff.data, afterTakeoff.data, conditions.data, prices, samePage],
  );
  const summary = useMemo(() => summarizeDiff(rows), [rows]);
  // Both sheets frame the same part of the plan: what is measured on either one. Unknown until both are in.
  const beforeShapes = beforeTakeoff.data?.shapes;
  const afterShapes = afterTakeoff.data?.shapes;
  const framed = useMemo(
    () => (beforeShapes && afterShapes ? contentBox([...beforeShapes, ...afterShapes], () => null) : undefined),
    [beforeShapes, afterShapes],
  );
  const changes = useMemo(() => (beforeShapes && afterShapes && !samePage ? changedShapes(beforeShapes, afterShapes) : NO_CHANGES), [beforeShapes, afterShapes, samePage]);
  const shown = onlyChanges ? rows.filter(hasChange) : rows;
  const unit = CURRENCY_LABEL[currency];

  const failure = [pages, conditions, beforeTakeoff, afterTakeoff].find((query) => query.isError);
  const loading = pages.isPending || (before !== undefined && (beforeTakeoff.isPending || afterTakeoff.isPending || conditions.isPending));

  function download() {
    if (!before || !after) return;
    downloadCsv(
      buildChangesCsv({ rows, summary, currency, beforeName: before.name, afterName: after.name }),
      changesFileName(project.data?.name),
    );
  }

  if (pages.isSuccess && ready.length < 2) {
    return (
      <div className="gw-card gw-empty">
        <GitCompareArrows aria-hidden="true" />
        <div>
          <h2>Necesitas dos hojas</h2>
          <p className="gw-muted">Sube la revisión nueva del plano para ver qué cambió en cantidades y en costo.</p>
        </div>
        <Link to={paths.project(projectId)} className="gw-btn">
          Ver las hojas
        </Link>
      </div>
    );
  }

  const replaced = before !== undefined && superseded.isSuperseded(before.id);
  const downloadItem: OverflowMenuItem = { label: 'Descargar CSV', icon: <Download aria-hidden="true" />, disabled: rows.length === 0, onSelect: download };

  return (
    <div className="gw-compare">
      <ProjectActions
        compactItems={[
          {
            label: replaced ? 'Sumar ambas versiones' : 'Usar solo la versión nueva',
            disabled: before === undefined || samePage,
            onSelect: () => before && superseded.setSuperseded(before.id, !replaced),
          },
          downloadItem,
        ]}
      >
        <button
          type="button"
          className="gw-btn"
          aria-pressed={replaced}
          disabled={before === undefined || samePage}
          onClick={() => before && superseded.setSuperseded(before.id, !replaced)}
        >
          {replaced ? 'Sumar ambas versiones' : 'Usar solo la versión nueva'}
        </button>
        <OverflowMenu items={[downloadItem]} />
      </ProjectActions>
      {replaced && before && (
        <ProjectNote>
          <span title={before.name}>El itemizado no suma la hoja Antes</span>
        </ProjectNote>
      )}

      <ProjectFilters>
        <div className="gw-filters">
          <SheetSelect label="Antes" pages={ready} value={before?.id ?? ''} onChange={(id) => setChoice((c) => ({ ...c, before: id }))} />
          <SheetSelect label="Después" pages={ready} value={after?.id ?? ''} onChange={(id) => setChoice((c) => ({ ...c, after: id }))} />
        </div>
      </ProjectFilters>

      {failure && (
        <div className="gw-alert" role="alert">
          <span>{errorMessage(failure.error)}</span>
          <button
            type="button"
            className="gw-btn"
            onClick={() => {
              for (const query of [pages, conditions, beforeTakeoff, afterTakeoff]) if (query.isError) void query.refetch();
            }}
          >
            Reintentar
          </button>
        </div>
      )}

      {samePage && (
        <div className="gw-alert gw-alert--info" role="status">
          Elige dos hojas distintas para compararlas.
        </div>
      )}

      {before && after && (
        <div className="gw-compare__plans">
          <PlanCard title="Antes" page={before} shapes={beforeShapes} conditions={conditions.data} highlightId={selected} changes={changes.before} changedIds={changes.conditionIds} contentBox={framed} />
          <PlanCard title="Después" page={after} shapes={afterShapes} conditions={conditions.data} highlightId={selected} changes={changes.after} changedIds={changes.conditionIds} contentBox={framed} />
        </div>
      )}

      {changes.conditionIds.size > 0 && <p className="gw-compare__legend gw-hint">El halo azul marca lo que está en una versión y no en la otra.</p>}

      {loading && (
        <div className="gw-card gw-card--pad" aria-busy="true" aria-label="Cargando la comparación">
          <span className="gw-skeleton gw-skeleton--text" style={{ width: '60%' }} />
        </div>
      )}

      {!loading && !failure && !samePage && before && after && (
        <div className="gw-card gw-itemizado">
          <div className="gw-compare__head">
            <h2>Diferencias</h2>
            <div className="gw-segmented" role="group" aria-label="Qué filas ver">
              <button type="button" aria-pressed={onlyChanges} onClick={() => setOnlyChanges(true)}>
                Con cambios
              </button>
              <button type="button" aria-pressed={!onlyChanges} onClick={() => setOnlyChanges(false)}>
                Todas
              </button>
            </div>
          </div>

          {shown.length === 0 ? (
            <p className="gw-compare__empty gw-muted" role="status">
              {rows.length === 0 ? 'Estas hojas no tienen partidas medidas.' : 'No hay diferencias entre estas hojas.'}
            </p>
          ) : (
            <div className="gw-itemizado__scroll" role="region" aria-label="Tabla de diferencias" tabIndex={0}>
              <table className="gw-itemizado__table gw-compare__table">
                <thead>
                  <tr>
                    <th scope="col">Partida</th>
                    <th scope="col">Unidad</th>
                    <th scope="col" className="gw-itemizado__num">
                      Antes
                    </th>
                    <th scope="col" className="gw-itemizado__num">
                      Después
                    </th>
                    <th scope="col" className="gw-itemizado__num">
                      Diferencia
                    </th>
                    <th scope="col" className="gw-itemizado__num">
                      Variación
                    </th>
                    <th scope="col" className="gw-itemizado__num">
                      Efecto en costo ({unit})
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((row) => (
                    <DiffRowView
                      key={row.key}
                      row={row}
                      showQuantityName={rows.filter((other) => other.conditionId === row.conditionId).length > 1}
                      selected={selected === row.conditionId}
                      onSelect={() => setSelected((current) => (current === row.conditionId ? null : row.conditionId))}
                      currency={currency}
                    />
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row" colSpan={6}>
                      Efecto en costo directo
                    </th>
                    <td className="gw-itemizado__num gw-itemizado__total">{formatSignedMoney(summary.effect, currency)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
          <p className="gw-itemizado__note gw-muted" aria-live="polite">
            {summary.unpricedRows > 0 && (
              <span>
                {plural(summary.unpricedRows, 'fila con cambio no tiene precio y no suma', 'filas con cambio no tienen precio y no suman')} al efecto.{' '}
              </span>
            )}
            {summary.pendingRows > 0 && <span>{plural(summary.pendingRows, 'fila pendiente no se compara', 'filas pendientes no se comparan')}.</span>}
          </p>
        </div>
      )}
    </div>
  );
}

function SheetSelect({ label, pages, value, onChange }: { label: string; pages: readonly Page[]; value: string; onChange: (id: string) => void }) {
  const id = `compare-${label}`;
  // On a phone the closed select shows the code and a short name of the chosen sheet, so nothing of it is cut; the
  // list keeps the whole names, and the whole name of the chosen one is the tip of the select.
  const compact = useCompactBar();
  const chosen = pages.find((page) => page.id === value);
  return (
    <div className="gw-field">
      <label className="gw-label" htmlFor={id}>
        {label}
      </label>
      <select id={id} className="gw-select gw-compare__sheet" value={value} title={chosen?.name} onChange={(event) => onChange(event.target.value)}>
        {pages.map((page) => (
          <option key={page.id} value={page.id}>
            {compact && page.id === value ? shortSheetName(page.name) : page.name}
          </option>
        ))}
      </select>
    </div>
  );
}

function PlanCard({
  title,
  page,
  shapes,
  conditions,
  highlightId,
  changes,
  changedIds,
  contentBox,
}: {
  title: string;
  page: Page;
  shapes: Shape[] | undefined;
  conditions: Condition[] | undefined;
  highlightId: string | null;
  changes: SheetChanges;
  changedIds: ReadonlySet<string>;
  contentBox: NormRect | null | undefined;
}) {
  return (
    <section className="gw-card gw-compare__plan-card" aria-label={`Plano ${title.toLowerCase()}`}>
      <header className="gw-compare__plan-head">
        <span className="gw-badge gw-badge--outline">{title}</span>
        <span className="gw-wrap">{page.name}</span>
      </header>
      <div className="gw-compare__plan">
        <ComparePlan page={page} shapes={shapes ?? []} conditions={conditions ?? []} highlightId={highlightId} changes={changes} changedIds={changedIds} contentBox={contentBox} />
      </div>
    </section>
  );
}

function DiffRowView({
  row,
  showQuantityName,
  selected,
  onSelect,
  currency,
}: {
  row: DiffRow;
  showQuantityName: boolean;
  selected: boolean;
  onSelect: () => void;
  currency: 'CLP' | 'UF';
}) {
  const moved = row.status === 'changed' || row.status === 'added' || row.status === 'removed';
  return (
    <tr className={selected ? 'gw-itemizado__row gw-compare__row is-selected' : 'gw-itemizado__row gw-compare__row'}>
      <th scope="row" className="gw-itemizado__name">
        <div className="gw-compare__cell">
          <button
            type="button"
            className="gw-compare__pick"
            aria-pressed={selected}
            aria-label={`Resaltar ${row.name} en los planos`}
            onClick={onSelect}
          >
            <span className="gw-swatch" style={{ '--swatch': row.color } as CSSProperties} aria-hidden="true" />
            <span>
              {row.name}
              {showQuantityName && <span className="gw-muted"> · {row.quantityName}</span>}
            </span>
          </button>
          {row.status !== 'same' && <span className={STATUS_BADGE[row.status]}>{STATUS_LABEL[row.status]}</span>}
        </div>
      </th>
      <td>{UOM_LABEL[row.uom] ?? row.uom}</td>
      <td className="gw-itemizado__num">{formatQuantityValue(row.before, row.uom)}</td>
      <td className="gw-itemizado__num">{formatQuantityValue(row.after, row.uom)}</td>
      <td className={`gw-itemizado__num ${moved ? 'gw-compare__diff' : ''}`}>{row.diff === null ? <span className="gw-muted">—</span> : formatSignedQuantity(row.diff, row.uom)}</td>
      <td className="gw-itemizado__num">{row.percent === null ? <span className="gw-muted">—</span> : formatPercent(row.percent)}</td>
      <td className="gw-itemizado__num">
        {row.effect !== null ? (
          formatSignedMoney(row.effect, currency)
        ) : moved && row.diff !== 0 ? (
          <span className="gw-muted">Sin precio</span>
        ) : (
          <span className="gw-muted">—</span>
        )}
      </td>
    </tr>
  );
}
