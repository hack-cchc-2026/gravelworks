import { ChevronRight, FolderOpen, Plus } from 'lucide-react';
import { ProjectLogo } from '../ui/ProjectLogo';
import { type FormEvent, type ReactNode, useId, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { errorMessage } from '../api';
import { useCreateProject, useDeleteProject } from '../api/queries';
import { paths } from '../app/paths';
import { PageActions, PageFilters } from '../app/PageActions';
import { ConfirmDelete } from '../gestion/Modal';
import { MiniProgress } from '../cartera/MiniProgress';
import { filterRows, NO_FILTERS, portfolioFigures, responsables, type Filters, type PortfolioRow } from '../cartera/portfolio';
import { PortfolioFigures } from '../cartera/PortfolioFigures';
import { useEmpresa } from '../empresa/useEmpresa';
import { RowMenu } from '../cartera/RowMenu';
import { ESTADO_LABEL, ESTADOS, isEstado, type Estado } from '../cartera/store';
import { useCarteraRows } from '../cartera/useCarteraRows';
import { savedCadena } from '../inmobiliaria/store';
import { formatDate, plural } from '../lib/format';
import { formatDayShort } from '../resumen/days';
import '../cartera/cartera.css';
import './projects.css';
import './screens.css';
import { EmptyState } from '../ui/EmptyState';
import { ErrorAlert } from '../ui/ErrorAlert';

export function ProjectsScreen() {
  const { projects, cartera, rows, today } = useCarteraRows();
  const [creating, setCreating] = useState(false);
  // A viewer cannot create (the backend answers 403 `role_required`); the button waits until the role is known.
  const { canEdit } = useEmpresa();
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  // The study that was just marked «Adjudicada» and has no chain yet: the screen offers to create it.
  const [awarded, setAwarded] = useState<{ id: string; name: string } | null>(null);
  const people = responsables(rows);
  const shown = filterRows(rows, filters, today);
  const figures = portfolioFigures(rows, today);
  const filtering = filters.estado !== null || filters.responsable !== null || filters.cierraPronto || filters.conAlertas;
  const toggle = (patch: Partial<Filters>, on: boolean) => setFilters(on ? { ...filters, ...patch } : { ...filters, ...Object.fromEntries(Object.keys(patch).map((key) => [key, NO_FILTERS[key as keyof Filters]])) });

  return (
    <div className="gw-page">
      <PageActions>
        {!creating && canEdit && (
          <button type="button" className="gw-btn gw-btn--primary" onClick={() => setCreating(true)}>
            <Plus aria-hidden="true" />
            Nuevo proyecto
          </button>
        )}
      </PageActions>

      {awarded && (
        <div className="gw-alert gw-alert--info" role="status">
          <span>«{awarded.name}» quedó como Adjudicada. Puedes seguir la obra hasta la postventa con la cadena de valor.</span>
          <Link to={paths.inmobiliaria(awarded.id)} className="gw-btn gw-btn--primary gw-btn--sm">
            Crear cadena desde la adjudicación
          </Link>
          <button type="button" className="gw-btn gw-btn--text gw-btn--sm" onClick={() => setAwarded(null)}>
            Ahora no
          </button>
        </div>
      )}

      {creating && canEdit && <NewProjectForm onClose={() => setCreating(false)} />}

      {projects.isSuccess && projects.data.length > 0 && (
        <>
          <PortfolioFigures
            figures={figures}
            active={{ estudio: filters.estado === 'estudio', cierres: filters.cierraPronto, alertas: filters.conAlertas }}
            onEstudio={() => toggle({ estado: 'estudio' }, filters.estado !== 'estudio')}
            onCierres={() => toggle({ cierraPronto: true }, !filters.cierraPronto)}
            onAlertas={() => toggle({ conAlertas: true }, !filters.conAlertas)}
          />
          {projects.data.length > 1 && (
            <PageFilters>
              <FilterBar filters={filters} people={people} onChange={setFilters} onClear={() => setFilters(NO_FILTERS)} showClear={filtering} />
            </PageFilters>
          )}
        </>
      )}

      {projects.isPending && (
        <div className="gw-card gw-list" aria-busy="true" aria-label="Cargando proyectos">
          {[0, 1, 2].map((i) => (
            <div key={i} className="gw-list__row">
              <span className="gw-skeleton gw-skeleton--text" style={{ width: `${40 - i * 8}%` }} />
            </div>
          ))}
        </div>
      )}

      {projects.isError && (
        <ErrorAlert onRetry={() => projects.refetch()}>{errorMessage(projects.error)}</ErrorAlert>
      )}

      {projects.isSuccess && projects.data.length === 0 && !creating && (
        <EmptyState
          icon={<FolderOpen aria-hidden="true" />}
        >
          Todavía no hay proyectos.
        </EmptyState>
      )}

      {projects.isSuccess && projects.data.length > 0 && shown.length === 0 && (
        <EmptyState icon={<FolderOpen aria-hidden="true" />}>Ningún proyecto coincide con los filtros.</EmptyState>
      )}

      {projects.isSuccess && shown.length > 0 && (
        <ul className="gw-card gw-list" aria-label="Proyectos">
          {shown.map((row) => (
            <ProjectRow
              key={row.project.id}
              row={row}
              suggestions={people}
              onEstado={(estado) => {
                cartera.setEstado(row.project.id, estado);
                setAwarded(estado === 'adjudicada' && savedCadena(row.project.id) === null ? { id: row.project.id, name: row.project.name } : null);
              }}
              onResponsable={(name) => cartera.setResponsable(row.project.id, name)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function NewProjectForm({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const createProject = useCreateProject();
  const [name, setName] = useState('');
  const trimmed = name.trim();

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!trimmed || createProject.isPending) return;
    createProject.mutate(trimmed, { onSuccess: (project) => navigate(paths.project(project.id)) });
  }

  return (
    <form className="gw-card gw-inline-form" onSubmit={submit} aria-label="Nuevo proyecto">
      <div className="gw-field">
        <label className="gw-label" htmlFor="new-project-name">
          Nombre del proyecto
        </label>
        <input
          id="new-project-name"
          className="gw-input"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Ej.: Sede vecinal Pudahuel"
          maxLength={255}
          autoFocus
          autoComplete="off"
        />
        {createProject.isError && (
          <p className="gw-field-error" role="alert">
            {errorMessage(createProject.error)}
          </p>
        )}
      </div>
      <div className="gw-inline-form__actions">
        <button type="button" className="gw-btn gw-btn--ghost" onClick={onClose}>
          Cancelar
        </button>
        <button type="submit" className="gw-btn gw-btn--primary" disabled={!trimmed || createProject.isPending}>
          {createProject.isPending ? 'Creando' : 'Crear proyecto'}
        </button>
      </div>
    </form>
  );
}

/** The pieces of the second line of a row, each only when it exists, joined by a dot. */
function meta(parts: (ReactNode | null)[]): ReactNode[] {
  return parts
    .filter((part): part is ReactNode => part !== null)
    .flatMap((part, index) => (index === 0 ? [part] : [<span key={`dot-${index}`} aria-hidden="true">·</span>, part]));
}

function ProjectRow({
  row,
  suggestions,
  onEstado,
  onResponsable,
}: {
  row: PortfolioRow;
  suggestions: readonly string[];
  onEstado: (estado: Estado) => void;
  onResponsable: (responsable: string | null) => void;
}) {
  const { project, estado, responsable, figures } = row;
  const id = useId();
  const [confirming, setConfirming] = useState(false);
  const deleteProject = useDeleteProject();
  // Deleting a project is for an admin or an owner of the company (spec 014).
  const { canAdmin } = useEmpresa();
  const second = meta([
    <span key="estado" className={estado === 'adjudicada' ? 'gw-badge gw-badge--success' : 'gw-badge'}>
      {ESTADO_LABEL[estado]}
    </span>,
    responsable ? <span key="responsable">{responsable}</span> : null,
    figures.sheets !== null ? <span key="hojas">{plural(figures.sheets, 'hoja', 'hojas')}</span> : null,
    figures.next ? (
      <span key="next" className="gw-num">
        {figures.next.label} {formatDayShort(figures.next.day)}
      </span>
    ) : null,
  ]);
  return (
    <li className="gw-project-row">
      <Link to={paths.resumen(project.id)} className="gw-list__row gw-list__row--link gw-project-row__link" aria-labelledby={`${id}-name`} aria-describedby={`${id}-meta`}>
        <ProjectLogo id={project.id} name={project.name} />
        <span className="gw-project-row__main">
          <span id={`${id}-name`} className="gw-list__title">
            {project.name}
          </span>
          <span id={`${id}-meta`} className="gw-project-row__meta gw-muted">
            {second}
          </span>
        </span>
        <span className="gw-project-row__progress">
          <MiniProgress bars={figures.bars} />
        </span>
        <span className="gw-muted gw-num gw-project-row__date">{formatDate(project.created_at)}</span>
        <ChevronRight aria-hidden="true" />
      </Link>
      <RowMenu
        projectName={project.name}
        estado={estado}
        responsable={responsable}
        suggestions={suggestions}
        onEstado={onEstado}
        onResponsable={onResponsable}
        onDelete={canAdmin ? () => setConfirming(true) : undefined}
      />
      {confirming && (
        <ConfirmDelete
          title="Borrar proyecto"
          message={`¿Borrar «${project.name}»? Se borran también sus planos, partidas, mediciones y estudio. No se puede deshacer.${deleteProject.isError ? ` ${errorMessage(deleteProject.error)}` : ''}`}
          action={deleteProject.isPending ? 'Borrando' : 'Borrar proyecto'}
          onClose={() => setConfirming(false)}
          onConfirm={() => deleteProject.mutate(project.id, { onSuccess: () => setConfirming(false) })}
        />
      )}
    </li>
  );
}

function FilterBar({
  filters,
  people,
  showClear,
  onChange,
  onClear,
}: {
  filters: Filters;
  people: readonly string[];
  showClear: boolean;
  onChange: (filters: Filters) => void;
  onClear: () => void;
}) {
  const id = useId();
  return (
    <div className="gw-filters" role="group" aria-label="Filtros de proyectos">
      <div className="gw-field">
        <label className="gw-label" htmlFor={`${id}-estado`}>
          Estado
        </label>
        <select
          id={`${id}-estado`}
          className="gw-select"
          value={filters.estado ?? ''}
          onChange={(event) => onChange({ ...filters, estado: isEstado(event.target.value) ? event.target.value : null })}
        >
          <option value="">Todos</option>
          {ESTADOS.map((option) => (
            <option key={option} value={option}>
              {ESTADO_LABEL[option]}
            </option>
          ))}
        </select>
      </div>
      {people.length > 0 && (
        <div className="gw-field">
          <label className="gw-label" htmlFor={`${id}-responsable`}>
            Responsable
          </label>
          <select
            id={`${id}-responsable`}
            className="gw-select"
            value={filters.responsable ?? ''}
            onChange={(event) => onChange({ ...filters, responsable: event.target.value === '' ? null : event.target.value })}
          >
            <option value="">Todos</option>
            {people.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
      )}
      {showClear && (
        <button type="button" className="gw-btn gw-btn--sm gw-btn--text" onClick={onClear}>
          Quitar filtros
        </button>
      )}
    </div>
  );
}
