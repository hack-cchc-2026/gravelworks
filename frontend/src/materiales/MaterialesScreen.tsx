import { Download, Layers, ListChecks, Plus, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage } from '../api';
import { useProject } from '../api/queries';
import { paths } from '../app/paths';
import { UOM_LABEL } from '../domain/quantityMatrix';
import { downloadCsv } from '../itemizado/csv';
import { useItemizado } from '../itemizado/useItemizado';
import { plural } from '../lib/format';
import { formatQuantityValue } from '../lib/quantities';
import { ProjectActions, ProjectNote } from '../project/ProjectLayout';
import { buildCsv, materialesFileName } from './csv';
import './materiales.css';
import { NumberInput } from './NumberInput';
import { baseChange, buildMateriales, defaultUnit, formatAmount, MISSING_TEXT, type MaterialLine, type MaterialTotal, type PartidaMaterials } from './rows';
import { MATERIAL_UNITS, useMateriales, type UseMateriales } from './store';

const uomLabel = (uom: string) => UOM_LABEL[uom] ?? uom;

/**
 * Materials of the project, the body of its tab: each condition declares its materials (name, grade, unit and
 * how much per unit of one of its quantities), and the table on top adds the same material across conditions,
 * with its waste. A total whose base is not measured is «—»; nothing is ever guessed.
 */
export function MaterialesScreen() {
  const { projectId = '' } = useParams();
  const project = useProject(projectId);
  const itemizado = useItemizado(projectId);
  const saved = useMateriales(projectId);
  // The material just added: its first field takes the focus.
  const [added, setAdded] = useState<string | null>(null);

  const materiales = buildMateriales({ rows: itemizado.rows, items: saved.items, losses: saved.losses });
  const { partidas, totals, incomplete } = materiales;
  const loaded = !itemizado.isLoading && itemizado.error === null;

  function download() {
    downloadCsv(buildCsv(materiales), materialesFileName(project.data?.name));
  }

  return (
    <div className="gw-mat">
      <ProjectActions>
        <button type="button" className="gw-btn" onClick={download} disabled={!loaded || totals.length === 0} title="Descargar los materiales en CSV">
          <Download aria-hidden="true" />
          Descargar CSV
        </button>
      </ProjectActions>
      {loaded && totals.length > 0 && <ProjectNote>{plural(totals.length, 'material en la obra', 'materiales en la obra')}.</ProjectNote>}

      {itemizado.error !== null && (
        <div className="gw-alert" role="alert">
          <span>{errorMessage(itemizado.error)}</span>
          <button type="button" className="gw-btn" onClick={itemizado.refetch}>
            Reintentar
          </button>
        </div>
      )}

      {itemizado.isLoading && (
        <div className="gw-card gw-card--pad" aria-busy="true" aria-label="Cargando los materiales">
          <span className="gw-skeleton gw-skeleton--text" style={{ width: '60%' }} />
        </div>
      )}

      {loaded && partidas.length === 0 && (
        <div className="gw-card gw-empty">
          <ListChecks aria-hidden="true" />
          <div>
            <h2>Todavía no hay partidas</h2>
            <p className="gw-muted">Crea partidas y mide en el plano: aquí declaras sus materiales.</p>
          </div>
          <Link to={paths.project(projectId)} className="gw-btn">
            Ver las hojas
          </Link>
        </div>
      )}

      {loaded && partidas.length > 0 && (
        <>
          <section className="gw-card gw-mat__totals" aria-labelledby="gw-mat-totals-title">
            <div className="gw-card__head">
              <h2 id="gw-mat-totals-title">Materiales</h2>
            </div>
            {totals.length === 0 ? (
              <div className="gw-empty gw-empty--compact gw-mat__empty">
                <Layers aria-hidden="true" />
                <div>
                  <h3>Sin materiales</h3>
                  <p className="gw-muted">Agrega materiales en cada partida.</p>
                </div>
              </div>
            ) : (
              <TotalsTable totals={totals} onLoss={saved.setLoss} />
            )}
            <p className="gw-mat__note gw-muted" aria-live="polite">
              {incomplete > 0 && `${plural(incomplete, 'material sin completar no suma', 'materiales sin completar no suman')}.`}
            </p>
          </section>

          <section className="gw-mat__partidas" aria-labelledby="gw-mat-partidas-title">
            <h2 id="gw-mat-partidas-title">Por partida</h2>
            <ul className="gw-mat__partida-list">
              {partidas.map((partida) => (
                <PartidaCard
                  key={partida.conditionId}
                  partida={partida}
                  saved={saved}
                  focusId={added}
                  onAdd={() => {
                    const first = partida.bases[0];
                    if (first) setAdded(saved.add(partida.conditionId, first.qkey, defaultUnit(first.uom)));
                  }}
                />
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}

function TotalsTable({ totals, onLoss }: { totals: MaterialTotal[]; onLoss: UseMateriales['setLoss'] }) {
  return (
    <div className="gw-mat__scroll" role="region" aria-label="Tabla de materiales" tabIndex={0}>
      <table className="gw-mat__table">
        <thead>
          <tr>
            <th scope="col">Material</th>
            <th scope="col">Grado</th>
            <th scope="col">Unidad</th>
            <th scope="col" className="gw-mat__num">
              Cantidad
            </th>
            <th scope="col" className="gw-mat__num">
              Pérdida (%)
            </th>
            <th scope="col" className="gw-mat__num">
              Total
            </th>
            <th scope="col">Partidas</th>
          </tr>
        </thead>
        <tbody>
          {totals.map((total) => {
            const label = [total.name, total.grade].filter(Boolean).join(' ');
            return (
              <tr key={total.key} className={total.pending === null ? undefined : 'is-pending'}>
                <th scope="row">
                  <div className="gw-mat__cell">
                    <span>{total.name}</span>
                    {total.pending !== null && <span className="gw-badge gw-badge--warning gw-mat__badge">{total.pending}</span>}
                  </div>
                </th>
                <td>{total.grade === '' ? <span className="gw-muted">Sin grado</span> : total.grade}</td>
                <td>{total.unit}</td>
                <td className="gw-mat__num">{formatAmount(total.subtotal, total.unit)}</td>
                <td className="gw-mat__num">
                  <NumberInput
                    label={`Pérdida de ${label} en ${total.unit}`}
                    value={total.loss === 0 ? null : total.loss}
                    max={100}
                    onChange={(value) => onLoss(total.key, value)}
                  />
                </td>
                <td className="gw-mat__num gw-mat__total">{formatAmount(total.total, total.unit)}</td>
                <td className="gw-mat__muted-cell">{total.partidas.join(', ')}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

type PartidaCardProps = {
  partida: PartidaMaterials;
  saved: UseMateriales;
  focusId: string | null;
  onAdd: () => void;
};

function PartidaCard({ partida, saved, focusId, onAdd }: PartidaCardProps) {
  const titleId = useId();
  return (
    <li className="gw-card gw-mat__partida" aria-labelledby={titleId}>
      <div className="gw-mat__partida-head">
        <span className="gw-swatch" style={{ '--swatch': partida.color } as CSSProperties} aria-hidden="true" />
        <h3 id={titleId}>{partida.name}</h3>
        <span className="gw-mat__bases">
          {partida.bases.map((base) => (
            <span key={base.qkey} className="gw-chip" title={base.quantityName}>
              <span className="gw-chip__value">{base.pending === null ? formatQuantityValue(base.value, base.uom) : '—'}</span>
              <span className="gw-chip__unit">{uomLabel(base.uom)}</span>
            </span>
          ))}
        </span>
      </div>

      {partida.lines.length > 0 && (
        <div className="gw-mat__scroll">
          <table className="gw-mat__table gw-mat__table--dense">
            <thead>
              <tr>
                <th scope="col">Material</th>
                <th scope="col">Grado</th>
                <th scope="col">Base</th>
                <th scope="col" className="gw-mat__num">
                  Rendimiento
                </th>
                <th scope="col">Unidad</th>
                <th scope="col" className="gw-mat__num">
                  Cantidad
                </th>
                <th scope="col">
                  <span className="gw-sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {partida.lines.map((line, index) => (
                <LineRow key={line.item.id} line={line} index={index + 1} partida={partida} saved={saved} autoFocus={line.item.id === focusId} />
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="gw-mat__partida-foot">
        <button type="button" className="gw-btn gw-btn--text gw-btn--sm" onClick={onAdd} disabled={partida.bases.length === 0} aria-label={`Agregar material a ${partida.name}`}>
          <Plus aria-hidden="true" />
          Agregar material
        </button>
      </div>
    </li>
  );
}

type LineRowProps = {
  line: MaterialLine;
  /** 1-based position in its condition, for the names of its fields. */
  index: number;
  partida: PartidaMaterials;
  saved: UseMateriales;
  autoFocus: boolean;
};

function LineRow({ line, index, partida, saved, autoFocus }: LineRowProps) {
  const { item, base } = line;
  const nameRef = useRef<HTMLInputElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const removeRef = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);
  const questionId = useId();
  const [confirming, setConfirming] = useState(false);
  const which = `${partida.name}, material ${index}`;

  useEffect(() => {
    if (autoFocus) nameRef.current?.focus();
  }, [autoFocus]);

  // Focus follows the confirmation: into it when it opens, back to the action when it is cancelled.
  useEffect(() => {
    if (confirming) cancelRef.current?.focus();
    else if (wasConfirming.current) removeRef.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);

  const update = saved.update.bind(null, item.id);

  return (
    <tr className={line.missing !== null ? 'is-incomplete' : undefined}>
      <td>
        <input
          ref={nameRef}
          type="text"
          autoComplete="off"
          className="gw-input gw-input--sm gw-mat__text"
          aria-label={`Material de ${which}`}
          value={item.name}
          onChange={(event) => update({ name: event.target.value })}
        />
      </td>
      <td>
        <input
          type="text"
          autoComplete="off"
          className="gw-input gw-input--sm gw-mat__grade"
          aria-label={`Grado de ${which}`}
          value={item.grade}
          onChange={(event) => update({ grade: event.target.value })}
        />
      </td>
      <td>
        <select
          className="gw-select gw-input--sm gw-mat__select"
          aria-label={`Base de ${which}`}
          value={base ? item.qkey : ''}
          onChange={(event) => update(baseChange(item.unit, base, partida.bases, event.target.value))}
        >
          {base === null && (
            <option value="" disabled>
              Elige la base
            </option>
          )}
          {partida.bases.map((option) => (
            <option key={option.qkey} value={option.qkey}>
              {option.quantityName} ({uomLabel(option.uom)})
            </option>
          ))}
        </select>
      </td>
      <td className="gw-mat__num">
        <NumberInput
          label={`Rendimiento de ${which}`}
          value={item.rate}
          onChange={(rate) => update({ rate })}
          suffix={base ? `${item.unit}/${uomLabel(base.uom)}` : undefined}
        />
      </td>
      <td>
        <select
          className="gw-select gw-input--sm gw-mat__select"
          aria-label={`Unidad de ${which}`}
          value={item.unit}
          onChange={(event) => update({ unit: event.target.value as (typeof MATERIAL_UNITS)[number] })}
        >
          {MATERIAL_UNITS.map((unit) => (
            <option key={unit} value={unit}>
              {unit}
            </option>
          ))}
        </select>
      </td>
      <td className="gw-mat__num">
        {line.missing !== null ? (
          <span className="gw-badge gw-mat__badge">{MISSING_TEXT[line.missing]}</span>
        ) : line.pending !== null ? (
          <div className="gw-mat__cell gw-mat__cell--end">
            <span className="gw-muted">—</span>
            <span className="gw-badge gw-badge--warning gw-mat__badge">{line.pending}</span>
          </div>
        ) : (
          <span>
            {formatAmount(line.quantity, item.unit)} <span className="gw-muted">{item.unit}</span>
          </span>
        )}
      </td>
      <td className="gw-mat__action">
        {confirming ? (
          <div
            role="alertdialog"
            aria-label="Quitar material"
            aria-describedby={questionId}
            className="gw-mat__confirm"
            onKeyDown={(event) => {
              if (event.key === 'Escape') setConfirming(false);
            }}
          >
            <span id={questionId}>¿Quitar este material?</span>
            <button ref={cancelRef} type="button" className="gw-btn gw-btn--sm" onClick={() => setConfirming(false)}>
              Cancelar
            </button>
            <button type="button" className="gw-btn gw-btn--sm gw-btn--danger-solid" onClick={() => saved.remove(item.id)}>
              Quitar
            </button>
          </div>
        ) : (
          <button
            ref={removeRef}
            type="button"
            className="gw-icon-btn gw-icon-btn--sm"
            aria-label={`Quitar ${which}`}
            onClick={() => setConfirming(true)}
          >
            <Trash2 aria-hidden="true" />
          </button>
        )}
      </td>
    </tr>
  );
}
