import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApi } from '../api/context';
import { queryKeys } from '../api/queries';
import { useCurrentView } from '../app/currentView';
import { paths } from '../app/paths';
import { useSetActiveCondition } from '../conditions/store';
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
 */
export function SearchBox() {
  const api = useApi();
  const navigate = useNavigate();
  const setActiveCondition = useSetActiveCondition();
  const view = useCurrentView();
  const projectId = view.name === 'project' || view.name === 'editor' ? view.projectId : '';
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);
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
  const trimmed = query.trim();
  const open = focused && trimmed !== '';
  const active = items.length > 0 ? Math.min(activeIndex, items.length - 1) : -1;

  useEffect(() => {
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      if (isOwnSlash(event)) return;
      event.preventDefault();
      input.current?.focus();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  function leave() {
    setQuery('');
    setActiveIndex(0);
    input.current?.blur();
  }

  function choose(item: SearchItem) {
    switch (item.type) {
      case 'project':
        navigate(paths.project(item.id));
        break;
      case 'page':
        // Only a ready sheet opens in the editor; the others are seen in the project.
        navigate(item.ready ? paths.page(item.projectId, item.id) : paths.project(item.projectId));
        break;
      case 'condition': {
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
        break;
    }
  }

  let index = -1;
  return (
    <div className="gw-menu-anchor gw-search">
      <div className="gw-input-icon gw-input-icon--end">
        <Search aria-hidden="true" />
        <input
          ref={input}
          className="gw-input gw-input--sm"
          type="text"
          role="combobox"
          aria-label="Buscar proyectos, hojas y partidas"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={open && active >= 0 ? `${optionId}-${active}` : undefined}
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
      {open && (
        <div className="gw-menu gw-search__menu">
          {/* The listbox stays in the page while open, so `aria-controls` always points at it. */}
          <div id={listboxId} role="listbox" aria-label="Resultados">
            {groups.map((group) => (
              <div key={group.type} role="group" aria-labelledby={`${listboxId}-${group.type}`}>
                <div id={`${listboxId}-${group.type}`} className="gw-menu__label">
                  {group.label}
                </div>
                {group.items.map((item) => {
                  index += 1;
                  const position = index;
                  return (
                    <div
                      key={item.id}
                      id={`${optionId}-${position}`}
                      role="option"
                      aria-selected={position === active}
                      className="gw-menu__item"
                      // Keep the focus in the field: the list closes when the field loses it.
                      onMouseDown={(event) => event.preventDefault()}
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
          {items.length === 0 && (
            <p className="gw-search__empty" role="status">
              Sin resultados para «{trimmed}»
            </p>
          )}
        </div>
      )}
    </div>
  );
}
