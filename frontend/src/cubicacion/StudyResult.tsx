import { Fragment, useId, type CSSProperties, type ReactNode } from 'react';
import type { CubicacionItemStatus } from '../api/cubicacion';
import type { StudyApproval, StudyInclusion } from '../api/estudio';
import { formatAmount, ITEM_STATUS_LABEL, ITEM_STATUS_TONE, unitLabel } from './format';
import { APPROVAL_LABEL, APPROVAL_TONE, INCLUSION_LABEL, INCLUSION_TONE } from './studyFormat';
import { filterGroups, isFiltered, isVerified, NO_FILTERS, rowCount, technicalStatus, type ChapterGroup, type StudyFilters, type StudyRow } from './studyJoin';

const STATUSES = Object.keys(ITEM_STATUS_LABEL) as CubicacionItemStatus[];
const APPROVALS = Object.keys(APPROVAL_LABEL) as StudyApproval[];
const INCLUSIONS = Object.keys(INCLUSION_LABEL) as StudyInclusion[];

function Select<T extends string>({ label, value, options, labels, onChange }: { label: string; value: T | null; options: readonly T[]; labels: Record<T, string>; onChange: (value: T | null) => void }) {
  const id = useId();
  return (
    <div className="gw-field">
      <label className="gw-label" htmlFor={id}>
        {label}
      </label>
      <select id={id} className="gw-select" value={value ?? ''} onChange={(event) => onChange(event.target.value === '' ? null : (event.target.value as T))}>
        <option value="">Todas</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {labels[option]}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Filters of the result: technical status, approval and inclusion (separate), and missing information. */
export function StudyFiltersBar({ filters, hasStudy, onChange }: { filters: StudyFilters; hasStudy: boolean; onChange: (filters: StudyFilters) => void }) {
  const id = useId();
  return (
    <div className="gw-filters gw-cub__filters" role="group" aria-label="Filtros de partidas">
      <Select label="Estado técnico" value={filters.status} options={STATUSES} labels={ITEM_STATUS_LABEL} onChange={(status) => onChange({ ...filters, status })} />
      {hasStudy && (
        <>
          <Select label="Aprobación" value={filters.approval} options={APPROVALS} labels={APPROVAL_LABEL} onChange={(approval) => onChange({ ...filters, approval })} />
          <Select label="Inclusión" value={filters.inclusion} options={INCLUSIONS} labels={INCLUSION_LABEL} onChange={(inclusion) => onChange({ ...filters, inclusion })} />
        </>
      )}
      <label className="gw-cub__source" htmlFor={id}>
        <input id={id} type="checkbox" checked={filters.missingOnly} onChange={(event) => onChange({ ...filters, missingOnly: event.target.checked })} />
        Falta información
      </label>
      {isFiltered(filters) && (
        <button type="button" className="gw-btn gw-btn--text gw-btn--sm" onClick={() => onChange(NO_FILTERS)}>
          Quitar filtros
        </button>
      )}
    </div>
  );
}

function Decisions({ row }: { row: StudyRow }) {
  if (!row.study) return <span className="gw-muted">Fuera del itemizado</span>;
  const { approval, inclusion } = row.study.review;
  return (
    <span className="gw-cub__decisions">
      <span className={`gw-badge ${APPROVAL_TONE[approval]}`}>{APPROVAL_LABEL[approval]}</span>
      <span className={`gw-badge ${INCLUSION_TONE[inclusion]}`}>{INCLUSION_LABEL[inclusion]}</span>
    </span>
  );
}

/**
 * The result by chapter: each partida of the revision with its technical status, and the decisions of the study
 * (approval and inclusion). Partial, estimated and pending quantities read apart from verified ones (measured or
 * calculated): softer and in italics, besides their status.
 */
export function StudyTable({
  groups,
  selected,
  onSelect,
  hasStudy,
  detail,
}: {
  groups: readonly ChapterGroup[];
  selected: string | null;
  onSelect: (code: string) => void;
  hasStudy: boolean;
  /** The open partida's detail, shown as an expanded row right under it. */
  detail?: (code: string) => ReactNode;
}) {
  const columns = hasStudy ? 6 : 5;
  return (
    <div className="gw-card gw-cub__table-card">
      <table className="gw-cub__table" aria-label="Partidas">
        <thead>
          <tr>
            <th scope="col">Código</th>
            <th scope="col">Descripción</th>
            <th scope="col" className="gw-cub__num">
              Cantidad
            </th>
            <th scope="col">Unidad</th>
            <th scope="col">Estado técnico</th>
            {hasStudy && <th scope="col">Decisiones</th>}
          </tr>
        </thead>
        {groups.map((group) => (
          <tbody key={group.chapter} aria-label={group.chapter}>
            <tr className="gw-cub__chapter">
              <th scope="colgroup" colSpan={columns}>
                {group.chapter} <span className="gw-muted gw-num">({group.rows.length})</span>
              </th>
            </tr>
            {group.rows.map((row) => {
              const status = technicalStatus(row);
              const quantity = row.item?.quantity ?? null;
              const unit = row.item?.unit ?? row.study?.unit ?? null;
              return (
                <Fragment key={row.code}>
                <tr
                  aria-selected={row.code === selected}
                  className={`gw-cub__row${isVerified(status) ? '' : ' gw-cub__row--tentative'}`}
                  onClick={() => onSelect(row.code)}
                >
                  <th scope="row">
                    {/* The whole row opens the partida; the button stays for the keyboard and the screen reader. */}
                    <button type="button" className="gw-btn gw-btn--text gw-btn--sm" aria-label={`Ver la partida ${row.code}`}>
                      {row.code}
                    </button>
                  </th>
                  <td className="gw-wrap">{row.item?.description ?? row.study?.description}</td>
                  <td className="gw-cub__num gw-num">{formatAmount(quantity)}</td>
                  <td>{quantity === null ? '' : unitLabel(unit)}</td>
                  <td>
                    <span className={`gw-badge ${ITEM_STATUS_TONE[status]}`}>{ITEM_STATUS_LABEL[status]}</span>
                  </td>
                  {hasStudy && (
                    <td>
                      <Decisions row={row} />
                    </td>
                  )}
                </tr>
                {detail && row.code === selected && (
                  <tr className="gw-cub__detail">
                    <td colSpan={columns}>{detail(row.code)}</td>
                  </tr>
                )}
                </Fragment>
              );
            })}
          </tbody>
        ))}
      </table>
    </div>
  );
}

/**
 * What the run covered and with what backing (INI-108). In a sale «Medida 0 · Estimada 54» read as «almost all is a
 * guess»; the line now says first how many partidas got a quantity and how many cite a source, then splits them by
 * backing. Nothing is hidden: the counts by status follow, the same as before.
 */
export function coverageOf(rows: readonly StudyRow[]) {
  const status = (row: StudyRow) => technicalStatus(row);
  const covered = rows.filter((row) => status(row) !== 'pending');
  return {
    total: rows.length,
    covered: covered.length,
    /** Covered partidas whose quantity cites at least one source (a sheet, the specs, the itemizado). */
    cited: covered.filter((row) => (row.item?.evidence_ids.length ?? 0) > 0).length,
    verified: rows.filter((row) => isVerified(status(row))).length,
    estimated: rows.filter((row) => status(row) === 'estimated').length,
    partial: rows.filter((row) => status(row) === 'partial').length,
    pending: rows.length - covered.length,
  };
}

const partidas = (count: number) => (count === 1 ? 'partida' : 'partidas');

export function CoverageSummary({ groups }: { groups: readonly ChapterGroup[] }) {
  const rows = groups.flatMap((group) => group.rows);
  const coverage = coverageOf(rows);
  const percent = coverage.total ? Math.round((coverage.covered / coverage.total) * 100) : 0;
  const backing = [
    { key: 'verified', count: coverage.verified, text: 'medidas en el plano o calculadas con una fórmula' },
    { key: 'estimated', count: coverage.estimated, text: 'estimadas, con los supuestos a la vista para revisarlos' },
    { key: 'partial', count: coverage.partial, text: 'parciales: una parte medida y otra por completar' },
    { key: 'pending', count: coverage.pending, text: 'sin cantidad todavía: falta información que se puede pedir' },
  ].filter((line) => line.count > 0);
  return (
    <div className="gw-cub__coverage">
      <p className="gw-cub__coverage-head">
        Cubrió <span className="gw-num">{coverage.covered}</span> de <span className="gw-num">{coverage.total}</span> {partidas(coverage.total)}
        {coverage.covered > 0 && (
          <>
            {' '}
            · <span className="gw-num">{coverage.cited}</span> con fuente citada
          </>
        )}
      </p>
      <div
        className="gw-meter"
        role="progressbar"
        aria-label="Partidas cubiertas"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={`${coverage.covered} de ${coverage.total}`}
        style={{ '--share': `${percent}%` } as CSSProperties}
      />
      <ul className="gw-cub__backing" aria-label="Con qué respaldo">
        {backing.map((line) => (
          <li key={line.key}>
            <span className="gw-num">{line.count}</span> {line.text}
          </li>
        ))}
      </ul>
      <ul className="gw-cub__counts" aria-label="Partidas por status">
        {STATUSES.map((status) => (
          <li key={status}>
            <span className={`gw-badge ${ITEM_STATUS_TONE[status]}`}>{ITEM_STATUS_LABEL[status]}</span>{' '}
            <span className="gw-num">{rows.filter((row) => technicalStatus(row) === status).length}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The filtered table, or a line saying nothing passes the filters. */
export function FilteredStudy({ groups, filters, children }: { groups: readonly ChapterGroup[]; filters: StudyFilters; children: (groups: ChapterGroup[]) => ReactNode }) {
  const shown = filterGroups(groups, filters);
  if (rowCount(shown) === 0) return <p className="gw-card gw-card--pad gw-muted">Ninguna partida cumple los filtros.</p>;
  return <>{children(shown)}</>;
}
