import { useQuery } from '@tanstack/react-query';
import { Search, X } from 'lucide-react';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { errorMessage } from '../api';
import { useApi } from '../api/context';
import { queryKeys } from '../api/queries';
import { useCurrentView } from '../app/currentView';
import { paths } from '../app/paths';
import { useSetActiveCondition } from '../conditions/store';
import { setArmedCondition } from '../editor/tools/takeoffStore';
import { useToolStore } from '../editor/toolStore';
import { search, type SearchItem } from './search';
import './search.css';

/** Where «/» must keep its meaning: typing in a field, or inside a dialog. */
const KEEPS_SLASH =
  'input, textarea, select, [contenteditable=""], [contenteditable="true"], dialog, [role="dialog"], [role="alertdialog"]';

function isOwnSlash(event: globalThis.KeyboardEvent): boolean {
  if (event.target instanceof Element && event.target.closest(KEEPS_SLASH)) return true;
  // A modal dialog owns the keyboard even if the focus slipped out of it.
  return document.querySelector('dialog[open], [aria-modal="true"]') !== null;
}

/**
 * Search of the top bar, on the client: projects, and the sheets and conditions
 * of the open project. «/» focuses it from anywhere; Escape clears it and lets go.
 * `compact` (a phone-wide bar): folded into a round «Buscar» button that unfolds the same field
 * over the whole bar; Escape, the close button or leaving it folds it back.
 */
export function SearchBox({ compact = false }: { compact?: boolean }) {
  const api = useApi();
  const navigate = useNavigate();
  const setActiveCondition = useSetActiveCondition();
  const view = useCurrentView();
  const projectId = 'projectId' in view ? view.projectId : '';
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [unfolded, setUnfolded] = useState(false);
  // A bar that stops being compact (a phone turned) leaves the search folded for the next time.
  const [wasCompact, setWasCompact] = useState(compact);
  if (compact !== wasCompact) {
    setWasCompact(compact);
    setUnfolded(false);
  }
  const input = useRef<HTMLInputElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const listboxId = useId();
  const optionId = useId();

  // Nothing is asked until the person comes to the search.
  const wanted = focused || query !== '';
  const projects = useQuery({ queryKey: queryKeys.projects, queryFn: () => api.listProjects(), enabled: wanted });
  const pages = useQuery({
    queryKey: queryKeys.pages(projectId),
    queryFn: () => api.listPages(projectId),
    enabled: wanted && projectId !== '',
  });
  const conditions = useQuery({
    queryKey: queryKeys.conditions(projectId),
    queryFn: () => api.listConditions(projectId),
    enabled: wanted && projectId !== '',
  });

  const groups = useMemo(
    () =>
      search(query, {
        projects: projects.data,
        pages: projectId ? pages.data : undefined,
        conditions: projectId ? [...(conditions.data ?? [])].sort((a, b) => a.sort_index - b.sort_index) : undefined,
      }),
    [query, projects.data, pages.data, conditions.data, projectId],
  );
  const items = groups.flatMap((group) => group.items);
  // Position of the first option of each group in `items`, for the ids of the options.
  const starts = groups.map((_, i) => groups.slice(0, i).reduce((sum, group) => sum + group.items.length, 0));
  const trimmed = query.trim();
  const open = focused && trimmed !== '';
  const active = items.length > 0 ? Math.min(activeIndex, items.length - 1) : -1;
  const expanded = open && items.length > 0;

  const sources = projectId ? [projects, pages, conditions] : [projects];
  const failed = sources.find((source) => source.isError)?.error;
  // With no option to show, say why: still asking, a failed request, or nothing matches.
  const message = !open || items.length > 0
    ? null
    : sources.some((source) => source.isPending)
      ? 'Buscando'
      : failed
        ? errorMessage(failed)
        : `Sin resultados para «${trimmed}»`;
  const announcement = !open ? '' : (message ?? (items.length === 1 ? '1 resultado' : `${items.length} resultados`));

  useEffect(() => {
    if (failed) console.error(failed);
  }, [failed]);

  useEffect(() => {
    if (!expanded || active < 0) return;
    document.getElementById(`${optionId}-${active}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [expanded, active, optionId]);

  useEffect(() => {
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      if (isOwnSlash(event)) return;
      event.preventDefault();
      // Folded, the field is not in the page yet: it takes the focus once it unfolds (below).
      if (compact) setUnfolded(true);
      input.current?.focus();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [compact]);

  useEffect(() => {
    if (compact && unfolded) input.current?.focus();
  }, [compact, unfolded]);

  /** Folds the compact search back into its button, cleared; `returnFocus` gives the button the focus. */
  function fold(returnFocus: boolean) {
    setQuery('');
    setActiveIndex(0);
    setUnfolded(false);
    if (returnFocus) toggle.current?.focus();
  }

  function leave() {
    setQuery('');
    setActiveIndex(0);
    input.current?.blur();
  }

  function choose(item: SearchItem) {
    switch (item.type) {
      case 'project':
        navigate(paths.resumen(item.id));
        break;
      case 'page':
        // Only a ready sheet opens in the editor; the others are seen in the project.
        navigate(item.ready ? paths.page(item.projectId, item.id) : paths.project(item.projectId));
        break;
      case 'condition': {
        // Made active from the search, the partida is not armed: the tool stays on Seleccionar.
        setArmedCondition(null);
        useToolStore.getState().setTool('select');
        setActiveCondition(item.id);
        // Already measuring in this project: stay on this sheet. Else the first ready one.
        if (view.name === 'editor' && view.projectId === item.projectId) break;
        const first = pages.data?.find((page) => page.status === 'ready');
        navigate(first ? paths.page(item.projectId, first.id) : paths.project(item.projectId));
        break;
      }
    }
    leave();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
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
        if (!open || active < 0) return;
        event.preventDefault();
        choose(items[active]);
        break;
      case 'Escape':
        // The editor also listens to Escape; this one is only for the search.
        event.preventDefault();
        event.stopPropagation();
        leave();
        if (compact) fold(true);
        break;
    }
  }

  const field = (
    <div className="gw-input-icon gw-input-icon--end">
      <Search aria-hidden="true" />
      <input
        ref={input}
        className="gw-input gw-input--sm"
        type="text"
        role="combobox"
        aria-label="Buscar proyectos, hojas y partidas"
        aria-expanded={expanded}
        aria-controls={expanded ? listboxId : undefined}
        aria-autocomplete="list"
        aria-activedescendant={expanded && active >= 0 ? `${optionId}-${active}` : undefined}
        placeholder="Buscar"
        autoComplete="off"
        spellCheck={false}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActiveIndex(0);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={onKeyDown}
      />
      {!focused && !query && (
        <span className="gw-kbd gw-input-icon__end" aria-hidden="true">
          /
        </span>
      )}
    </div>
  );

  // Always in the page, so screen readers hear each change of its text. Only aria-live, no
  // role="status": the screens keep theirs as the one status of the page.
  const live = (
    <p className="gw-sr-only" aria-live="polite" aria-atomic="true">
      {announcement}
    </p>
  );

  const menu = open && (
    // A press anywhere in the menu keeps the focus in the field: the menu closes when the field loses it.
    <div className="gw-menu gw-search__menu" onMouseDown={(event) => event.preventDefault()}>
      {expanded ? (
        <div id={listboxId} role="listbox" aria-label="Resultados">
          {groups.map((group, groupIndex) => (
            <div key={group.type} role="group" aria-labelledby={`${listboxId}-${group.type}`}>
              <div id={`${listboxId}-${group.type}`} className="gw-menu__label">
                {group.label}
              </div>
              {group.items.map((item, itemIndex) => {
                const position = starts[groupIndex] + itemIndex;
                return (
                  <div
                    key={item.id}
                    id={`${optionId}-${position}`}
                    role="option"
                    aria-selected={position === active}
                    className="gw-menu__item"
                    onMouseMove={() => setActiveIndex(position)}
                    onClick={() => choose(item)}
                  >
                    {item.type === 'condition' && (
                      <span className="gw-swatch" style={{ '--swatch': item.color } as CSSProperties} aria-hidden="true" />
                    )}
                    <span className="gw-truncate">{item.label}</span>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      ) : (
        // Read by the live region above; here only for the eyes.
        <p className="gw-search__empty" aria-hidden="true">
          {message}
        </p>
      )}
    </div>
  );

  if (!compact) {
    return (
      <div className="gw-menu-anchor gw-search">
        {field}
        {live}
        {menu}
      </div>
    );
  }

  return (
    <div className="gw-menu-anchor gw-search gw-search--compact">
      {/* Stays in the page while unfolded (under the field, out of the tab order) so the focus can come back to it. */}
      <button
        ref={toggle}
        type="button"
        className="gw-icon-btn"
        aria-label="Buscar"
        aria-keyshortcuts="/"
        aria-expanded={unfolded}
        tabIndex={unfolded ? -1 : undefined}
        onClick={() => setUnfolded(true)}
      >
        <Search aria-hidden="true" />
      </button>
      {live}
      {unfolded && (
        <div
          className="gw-search__over"
          onBlur={(event: FocusEvent<HTMLDivElement>) => {
            // Leaving the search (a tap elsewhere) folds it; moving between the field and «Cerrar» does not.
            if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) {
              fold(false);
            }
          }}
          onKeyDown={(event) => {
            // The field handles its own Escape; this one is for the close button.
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            fold(true);
          }}
        >
          <div className="gw-menu-anchor gw-search__field">
            {field}
            {menu}
          </div>
          <button
            type="button"
            className="gw-icon-btn gw-icon-btn--sm"
            aria-label="Cerrar la búsqueda"
            // Keeps the focus in the field until the click lands.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => fold(true)}
          >
            <X aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
