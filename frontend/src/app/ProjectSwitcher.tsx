import { useQuery } from '@tanstack/react-query';
import { ProjectLogo } from '../ui/ProjectLogo';
import { Check, ChevronDown, FolderOpen } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link, matchPath, useLocation, useNavigate } from 'react-router-dom';
import { errorMessage, IS_MOCK } from '../api';
import { useApi } from '../api/context';
import { MOCK_SEED } from '../api/mock';
import { queryKeys } from '../api/queries';
import type { Project } from '../api/types';
import { useCurrentView } from './currentView';
import { paths } from './paths';
import { filterProjects } from './projectFilter';
import './projectSwitcher.css';

const TITLE = 'Cambiar de proyecto';
const SAMPLE_IDS: readonly string[] = [MOCK_SEED.projectId, MOCK_SEED.buildingProjectId, MOCK_SEED.condominiumProjectId];

/**
 * Project switcher of the top bar: the name of the open project («Proyectos» outside one),
 * and a popover with a search field and the list of projects, newest first, each name whole.
 * On the compact bar it keeps only its icon (the page head already shows the name); the name stays in aria-label.
 * `mock`: the app runs on the simulation, so its seeded projects carry «Ejemplo».
 */
export function ProjectSwitcher({ mock = IS_MOCK }: { mock?: boolean }) {
  const api = useApi();
  const navigate = useNavigate();
  const view = useCurrentView();
  const { pathname } = useLocation();
  // Any project screen counts, also the ones `useCurrentView` does not list (Presupuesto, Versiones, Licitación).
  const section = matchPath('/projects/:projectId/:section/*', pathname);
  const projectId = 'projectId' in view ? view.projectId : (section?.params.projectId ?? '');
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const dialogId = useId();
  const listboxId = useId();
  const optionId = useId();

  // Same cache entries as the project screens and the projects list: no request of its own.
  const current = useQuery({
    queryKey: queryKeys.project(projectId),
    queryFn: () => api.getProject(projectId),
    enabled: projectId !== '',
  });
  // The list is only asked for once the switcher opens.
  const projects = useQuery({ queryKey: queryKeys.projects, queryFn: () => api.listProjects(), enabled: open });

  const items = useMemo(() => filterProjects(projects.data ?? [], query), [projects.data, query]);
  const active = items.length > 0 ? Math.min(activeIndex, items.length - 1) : -1;
  // A project that cannot be read still leaves a way to the others.
  const label = !projectId ? 'Proyectos' : (current.data?.name ?? (current.isError ? 'Proyectos' : undefined));

  useEffect(() => {
    if (projects.error) console.error(projects.error);
  }, [projects.error]);

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    function onPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    // Capture: the editor also listens to Escape (back to the select tool) and must not get this one.
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      button.current?.focus();
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open || active < 0) return;
    document.getElementById(`${optionId}-${active}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [open, active, optionId]);

  function openSwitcher() {
    setQuery('');
    setActiveIndex(0);
    setOpen(true);
  }

  function close(returnFocus: boolean) {
    setOpen(false);
    if (returnFocus) button.current?.focus();
  }

  function choose(project: Project) {
    navigate(paths.resumen(project.id));
    close(true);
  }

  function onButtonKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== 'ArrowDown' || open) return;
    event.preventDefault();
    openSwitcher();
  }

  function onInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        if (items.length === 0) return;
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        setActiveIndex((Math.max(active, 0) + step + items.length) % items.length);
        break;
      }
      case 'Enter':
        if (active < 0) return;
        event.preventDefault();
        choose(items[active]);
        break;
    }
  }

  const trimmed = query.trim();

  return (
    <div className="gw-menu-anchor gw-switcher" ref={root}>
      <button
        ref={button}
        type="button"
        className="gw-btn gw-btn--sm gw-switcher__button"
        title={label ? `${label}\n${TITLE}` : TITLE}
        aria-label={label ?? 'Cargando proyecto'}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? dialogId : undefined}
        onClick={() => (open ? close(false) : openSwitcher())}
        onKeyDown={onButtonKeyDown}
      >
        <FolderOpen className="gw-switcher__icon" aria-hidden="true" />
        {label ? (
          <span className="gw-switcher__label">{label}</span>
        ) : (
          <span className="gw-skeleton gw-skeleton--text gw-switcher__skeleton" aria-label="Cargando proyecto" />
        )}
        <ChevronDown aria-hidden="true" />
      </button>
      {open && (
        <div id={dialogId} className="gw-menu gw-menu--wide gw-switcher__menu" role="dialog" aria-label={TITLE}>
          <input
            ref={input}
            className="gw-input gw-input--sm"
            type="text"
            role="combobox"
            aria-label="Buscar proyecto"
            aria-expanded={items.length > 0}
            aria-controls={projects.isSuccess ? listboxId : undefined}
            aria-autocomplete="list"
            aria-activedescendant={active >= 0 ? `${optionId}-${active}` : undefined}
            placeholder="Buscar proyecto"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={onInputKeyDown}
          />
          <div className="gw-switcher__body">
            {projects.isPending && (
              <div className="gw-switcher__loading" aria-busy="true" aria-label="Cargando proyectos">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="gw-skeleton gw-skeleton--text" style={{ width: `${70 - i * 15}%` }} />
                ))}
              </div>
            )}
            {projects.isError && (
              <div className="gw-switcher__error" role="alert">
                <span>{errorMessage(projects.error)}</span>
                <button type="button" className="gw-btn gw-btn--sm" onClick={() => projects.refetch()}>
                  Reintentar
                </button>
              </div>
            )}
            {projects.isSuccess && (
              // Always in the page while the list is loaded, so the combobox always points at it.
              <div id={listboxId} role="listbox" aria-label="Proyectos">
                {items.map((project, index) => {
                  const isCurrent = project.id === projectId;
                  return (
                    <div
                      key={project.id}
                      id={`${optionId}-${index}`}
                      role="option"
                      aria-selected={index === active}
                      aria-current={isCurrent ? 'true' : undefined}
                      className="gw-menu__item gw-switcher__option"
                      // Keeps the focus in the search field.
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseMove={() => setActiveIndex(index)}
                      onClick={() => choose(project)}
                    >
                      <ProjectLogo id={project.id} name={project.name} size="sm" />
                      <span className="gw-switcher__name">{project.name}</span>
                      {mock && SAMPLE_IDS.includes(project.id) && (
                        <span className="gw-badge" title="Datos de ejemplo en memoria; nada se guarda.">
                          Ejemplo
                        </span>
                      )}
                      {isCurrent && <Check className="gw-switcher__check" aria-hidden="true" />}
                    </div>
                  );
                })}
              </div>
            )}
            {projects.isSuccess && items.length === 0 && (
              <p className="gw-switcher__empty">
                {trimmed && projects.data.length > 0 ? `Sin resultados para «${trimmed}»` : 'Sin proyectos'}
              </p>
            )}
          </div>
          <div className="gw-menu__sep" />
          <Link to={paths.projects()} className="gw-menu__item" onClick={() => close(false)}>
            Ver todos los proyectos
          </Link>
        </div>
      )}
    </div>
  );
}
