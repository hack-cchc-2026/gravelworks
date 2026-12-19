import { ChevronDown, ChevronRight, Download, ListChecks, Plus, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { errorMessage } from '../api';
import { useProject } from '../api/queries';
import { paths } from '../app/paths';
import { DisciplineFilter, type DisciplineChoice } from '../capas/DisciplineFilter';
import { disciplineOfRow } from '../capas/porEspecialidad';
import { useSheetLayers } from '../capas/useCapasView';
import { UOM_LABEL } from '../domain/quantityMatrix';
import { downloadCsv } from '../itemizado/csv';
import { useItemizado } from '../itemizado/useItemizado';
import { plural } from '../lib/format';
import { formatQuantityValue } from '../lib/quantities';
import { ProjectActions, ProjectFilters, ProjectNote } from '../project/ProjectLayout';
import { useCollapsedGroups } from '../ui/useCollapsedGroups';
import { CostosPanel } from './CostosPanel';
import { buildCsv, materialesFileName } from './csv';
import { ELEMENT_LABEL, ELEMENTS, elementFromName, isElement, type ElementKey } from './elements';
import { MISSING_SPEC, MISSING_TEXT, type MaterialListLine, type MaterialUse, type PartidaUses } from './materialLines';
import './materiales.css';
import { NumberInput } from './NumberInput';
import { baseChange, buildMateriales, defaultUnit, formatAmount } from './rows';
import { isMaterialKind, isMaterialUnit, MATERIAL_KIND_LABEL, MATERIAL_KINDS, MATERIAL_UNITS, useMateriales, type UseMateriales } from './store';
import { useViewAgent } from '../assistant/viewAgent/registry';
import { useMaterialesView } from '../assistant/views/materiales';

const uomLabel = (uom: string) => UOM_LABEL[uom] ?? uom;

/** The conditions of one element, with how many materials they declare and how many of those add nothing yet. */
type PartidaGroup = { element: ElementKey; partidas: PartidaUses[]; materials: number; partial: number };

/** The conditions split by element, in the order of the elements; an element with no conditions is left out. */
function groupPartidas(partidas: readonly PartidaUses[]): PartidaGroup[] {
  return ELEMENTS.map((element) => {
    const inside = partidas.filter((partida) => partida.element === element);
    const uses = inside.flatMap((partida) => partida.uses);
    // A material adds nothing while something is missing in it or its base is not measured.
    const partial = uses.filter((use) => use.missing !== null || use.pending !== null).length;
    return { element, partidas: inside, materials: uses.length, partial };
  }).filter((group) => group.partidas.length > 0);
}

/**
 * Materials of the project, the body of its tab: each condition declares its materials (name, specification, unit
 * and how much per unit of one of its quantities), and the list on top adds the same material and specification
 * across conditions, broken down by element, with its waste. No prices. A quantity whose base is not measured is «—»
 * and a missing specification says «Falta especificar»: nothing is ever guessed.
 */
export function MaterialesScreen() {
  const { projectId = '' } = useParams();
  useViewAgent(useMaterialesView(projectId));
  const project = useProject(projectId);
  const itemizado = useItemizado(projectId);
  const saved = useMateriales(projectId);
  // The material just added: its first field takes the focus.
  const [added, setAdded] = useState<string | null>(null);
  const folded = useCollapsedGroups(projectId, 'materiales');
  const [params, setParams] = useSearchParams();
  const costs = params.get('vista') === 'costos';
  const show = (view: 'cantidades' | 'costos') => setParams(view === 'costos' ? { vista: 'costos' } : {}, { replace: true });

  const materiales = buildMateriales({ rows: itemizado.rows, items: saved.items, estimates: saved.estimates, losses: saved.losses, elements: saved.elements });
  const { partidas, lines, incomplete } = materiales;
  const loaded = !itemizado.isLoading && itemizado.error === null;
  const { sheets } = useSheetLayers(projectId);
  const [choice, setChoice] = useState<DisciplineChoice>('todas');
  // The specialty of a partida is the one of the sheets where it was measured.
  const disciplineOf = new Map(itemizado.rows.map((row) => [row.conditionId, disciplineOfRow(row, sheets)] as const));
  const present = [...new Set([...disciplineOf.values()].flatMap((discipline) => (discipline ? [discipline] : [])))];
  const shownChoice = choice === 'todas' || present.includes(choice) ? choice : 'todas';
  const groups = groupPartidas(shownChoice === 'todas' ? partidas : partidas.filter((partida) => disciplineOf.get(partida.conditionId) === shownChoice));
  // With a single element the head would only repeat the list: the groups show up when there are two or more.
  const grouped = groups.length > 1;

  function download() {
    downloadCsv(buildCsv(materiales), materialesFileName(project.data?.name));
  }

  return (
    <div className="gw-mat">
      <ProjectActions
        compactItems={[
          {
            label: 'Descargar CSV',
            icon: <Download aria-hidden="true" />,
            title: 'Descargar los materiales en CSV',
            disabled: !loaded || lines.length === 0,
            onSelect: download,
          },
        ]}
      >
        <button type="button" className="gw-btn" onClick={download} disabled={!loaded || lines.length === 0} title="Descargar los materiales en CSV">
          <Download aria-hidden="true" />
          Descargar CSV
        </button>
      </ProjectActions>
      {loaded && lines.length > 0 && !costs && <ProjectNote>{plural(lines.length, 'material en la obra', 'materiales en la obra')}.</ProjectNote>}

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

      {loaded && (
        <ProjectFilters>
          <div className="gw-segmented" role="group" aria-label="Qué ver de los materiales">
            <button type="button" aria-pressed={!costs} onClick={() => show('cantidades')}>
              Cantidades
            </button>
            <button type="button" aria-pressed={costs} onClick={() => show('costos')}>
              Costos
            </button>
          </div>
        </ProjectFilters>
      )}

      {loaded && costs && <CostosPanel projectId={projectId} lines={lines} />}

      {loaded && !costs && partidas.length === 0 && lines.length === 0 && (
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

      {loaded && !costs && (partidas.length > 0 || lines.length > 0) && (
        <>
          {/* With no material yet there is nothing to total: one line says where they go, not an empty card. */}
          {lines.length === 0 ? (
            <p className="gw-mat__hint gw-muted" aria-live="polite">
              <span>Agrega materiales en cada partida; aquí se suman.</span>
              {incomplete > 0 && <span>{`${plural(incomplete, 'material sin completar no suma', 'materiales sin completar no suman')}.`}</span>}
            </p>
          ) : (
            <section className="gw-card gw-mat__totals" aria-labelledby="gw-mat-totals-title">
              <div className="gw-card__head">
                <h2 id="gw-mat-totals-title">Materiales</h2>
              </div>
              <ListTable lines={lines} onLoss={saved.setLoss} />
              <p className="gw-mat__note gw-muted" aria-live="polite">
                {incomplete > 0 && `${plural(incomplete, 'material sin completar no suma', 'materiales sin completar no suman')}.`}
              </p>
            </section>
          )}

          {partidas.length > 0 && (
          <section className="gw-mat__partidas" aria-labelledby="gw-mat-partidas-title">
            <h2 id="gw-mat-partidas-title">Por partida</h2>
            <DisciplineFilter options={present} value={shownChoice} onChange={setChoice} />
            {groups.map((group) => {
              const isFolded = grouped && folded.isFolded(group.element);
              return (
                <div key={group.element} className="gw-mat__group">
                  {grouped && <GroupHead group={group} folded={isFolded} onToggle={() => folded.toggle(group.element)} />}
                  {!isFolded && (
                    <ul className="gw-mat__partida-list">
                      {group.partidas.map((partida) => (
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
                  )}
                </div>
              );
            })}
          </section>
          )}
        </>
      )}
    </div>
  );
}

function ListTable({ lines, onLoss }: { lines: MaterialListLine[]; onLoss: UseMateriales['setLoss'] }) {
  return (
    <div className="gw-mat__scroll" role="region" aria-label="Tabla de materiales" tabIndex={0}>
      <table className="gw-mat__table">
        <thead>
          <tr>
            <th scope="col">Material</th>
            <th scope="col">Especificación</th>
            <th scope="col">Unidad</th>
            <th scope="col">Por elemento</th>
            <th scope="col" className="gw-mat__num">
              Cantidad
            </th>
            <th scope="col" className="gw-mat__num">
              Pérdida (%)
            </th>
            <th scope="col" className="gw-mat__num">
              Total
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => {
            const label = line.specified ? `${line.material} ${line.specification}` : `${line.material} sin especificar`;
            return (
              <tr key={line.key} className={line.pending === null ? undefined : 'is-pending'}>
                <th scope="row">
                  <div className="gw-mat__cell">
                    <span>{line.material}</span>
                    {line.estimated && <span className="gw-badge gw-badge--info gw-mat__badge">Predimensionado</span>}
                    {line.pending !== null && <span className="gw-badge gw-badge--warning gw-mat__badge">{line.pending}</span>}
                  </div>
                </th>
                <td>{line.specified ? line.specification : <span className="gw-badge gw-badge--warning">{MISSING_SPEC}</span>}</td>
                <td>{line.unit}</td>
                <td>
                  <ul className="gw-mat__elements" aria-label={`Por elemento de ${label}`}>
                    {line.byElement.map((part) => (
                      <li key={part.element}>
                        <span className="gw-muted">{ELEMENT_LABEL[part.element]}</span> <span className="gw-mat__amount">{formatAmount(part.quantity, line.unit)}</span>
                      </li>
                    ))}
                  </ul>
                </td>
                <td className="gw-mat__num">{formatAmount(line.quantity, line.unit)}</td>
                <td className="gw-mat__num">
                  <NumberInput label={`Pérdida de ${label} en ${line.unit}`} value={line.loss === 0 ? null : line.loss} max={100} onChange={(value) => onLoss(line.key, value)} />
                </td>
                <td className="gw-mat__num gw-mat__total">{formatAmount(line.total, line.unit)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

type GroupHeadProps = { group: PartidaGroup; folded: boolean; onToggle: () => void };

/** The head of an element: it folds its conditions, and counts their materials, partial while some adds nothing yet. */
function GroupHead({ group, folded, onToggle }: GroupHeadProps) {
  const label = ELEMENT_LABEL[group.element];
  return (
    <div className="gw-mat__group-head">
      <button type="button" className="gw-mat__group-toggle" aria-expanded={!folded} onClick={onToggle}>
        {folded ? <ChevronRight aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
        <span>{label}</span>
      </button>
      <span className="gw-muted gw-mat__group-count">
        {plural(group.partidas.length, 'partida', 'partidas')} · {plural(group.materials, 'material', 'materiales')}
      </span>
      {group.partial > 0 && (
        <span className="gw-badge gw-badge--warning" title={`${plural(group.partial, 'material no suma', 'materiales no suman')} todavía: falta completarlos o medir su base.`}>
          parcial
        </span>
      )}
    </div>
  );
}

type PartidaCardProps = {
  partida: PartidaUses;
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
        <select
          className="gw-select gw-input--sm gw-mat__select"
          aria-label={`Elemento de ${partida.name}`}
          value={partida.element}
          onChange={(event) => {
            const value = event.target.value;
            if (!isElement(value)) return;
            // Back to what the name says is not a choice to keep: the condition follows its name again.
            saved.setElement(partida.conditionId, value === elementFromName(partida.name) ? null : value);
          }}
        >
          {ELEMENTS.map((element) => (
            <option key={element} value={element}>
              {ELEMENT_LABEL[element]}
            </option>
          ))}
        </select>
        <span className="gw-mat__bases">
          {partida.bases.map((base) => (
            <span key={base.qkey} className="gw-chip" title={base.quantityName}>
              <span className="gw-chip__value">{base.pending === null ? formatQuantityValue(base.value, base.uom) : '—'}</span>
              <span className="gw-chip__unit">{uomLabel(base.uom)}</span>
            </span>
          ))}
        </span>
      </div>

      {partida.uses.length > 0 && (
        <div className="gw-mat__scroll">
          <table className="gw-mat__table gw-mat__table--dense">
            <thead>
              <tr>
                <th scope="col">Material</th>
                <th scope="col">Tipo</th>
                <th scope="col">Especificación</th>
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
              {partida.uses.map((use, index) => (
                <UseRow key={use.item.id} use={use} index={index + 1} partida={partida} saved={saved} autoFocus={use.item.id === focusId} />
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

type UseRowProps = {
  use: MaterialUse;
  /** 1-based position in its condition, for the names of its fields. */
  index: number;
  partida: PartidaUses;
  saved: UseMateriales;
  autoFocus: boolean;
};

function UseRow({ use, index, partida, saved, autoFocus }: UseRowProps) {
  const { item, base } = use;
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
  const textField = (field: 'grade' | 'brand' | 'model' | 'color', label: string) => (
    <input
      type="text"
      autoComplete="off"
      className="gw-input gw-input--sm gw-mat__spec"
      aria-label={`${label} de ${which}`}
      title={label}
      value={item[field]}
      onChange={(event) => update({ [field]: event.target.value })}
    />
  );

  return (
    <tr className={use.missing !== null ? 'is-incomplete' : undefined}>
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
        <select
          className="gw-select gw-input--sm gw-mat__select"
          aria-label={`Tipo de ${which}`}
          value={item.kind}
          onChange={(event) => {
            if (isMaterialKind(event.target.value)) update({ kind: event.target.value });
          }}
        >
          {MATERIAL_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {MATERIAL_KIND_LABEL[kind]}
            </option>
          ))}
        </select>
      </td>
      <td>
        <div className="gw-mat__specs">
          {item.kind === 'terminacion' ? (
            <>
              {textField('brand', 'Marca')}
              {textField('model', 'Modelo')}
              {textField('color', 'Color')}
            </>
          ) : (
            textField('grade', 'Grado')
          )}
        </div>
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
          onChange={(event) => {
            if (isMaterialUnit(event.target.value)) update({ unit: event.target.value });
          }}
        >
          {MATERIAL_UNITS.map((unit) => (
            <option key={unit} value={unit}>
              {unit}
            </option>
          ))}
        </select>
      </td>
      <td className="gw-mat__num">
        {use.missing !== null ? (
          <span className="gw-badge gw-mat__badge">{MISSING_TEXT[use.missing]}</span>
        ) : use.pending !== null ? (
          <div className="gw-mat__cell gw-mat__cell--end">
            <span className="gw-muted">—</span>
            <span className="gw-badge gw-badge--warning gw-mat__badge">{use.pending}</span>
          </div>
        ) : (
          <span>
            {formatAmount(use.quantity, item.unit)} <span className="gw-muted">{item.unit}</span>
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
          <button ref={removeRef} type="button" className="gw-icon-btn gw-icon-btn--sm" aria-label={`Quitar ${which}`} onClick={() => setConfirming(true)}>
            <Trash2 aria-hidden="true" />
          </button>
        )}
      </td>
    </tr>
  );
}
