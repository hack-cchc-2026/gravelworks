import { useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ProjectLogo } from '../ui/ProjectLogo';
import { createPortal } from 'react-dom';
import { Outlet, useLocation, useParams } from 'react-router-dom';
import { errorMessage } from '../api';
import { useProject } from '../api/queries';
import { paths } from '../app/paths';
import { useCompactBar } from '../app/useMediaQuery';
import { ProjectStages, ProjectTabs } from '../screens/ProjectTabs';
import { OverflowMenu, type OverflowMenuProps } from '../ui/OverflowMenu';
import { PageHeader } from '../ui/PageHeader';
import { actionsFit, filtersGoUp, rowWidth } from './actionsFit';
import { SlotsContext } from './slots';
import { spanIn, stripScrollLeft } from './stripScroll';
import './project.css';
import { ErrorAlert } from '../ui/ErrorAlert';

/** The room the head promises to the name: about 28 characters, with the back button. A longer name goes on two lines. */
const TITLE_CAP_REM = 22;

/** The names the tabs (revision.css) and the tests know the parts of the head by. */
const HEAD_PARTS = {
  title: { className: 'gw-project__title' },
  nav: { className: 'gw-project__nav', testId: 'project-nav' },
  summary: { className: 'gw-project__note', testId: 'project-note' },
  aside: { testId: 'project-filters-up' },
  actions: { className: 'gw-project__actions', testId: 'project-actions' },
};

/** The width of the text of an element on one line, in its own font, whatever room it has now. */
function textWidth(element: HTMLElement): number {
  const context = document.createElement('canvas').getContext('2d');
  if (!context) return element.getBoundingClientRect().width;
  // The shorthand is empty when a part of it cannot be written back, so the font is built from its parts.
  const look = getComputedStyle(element);
  context.font = `${look.fontStyle} ${look.fontWeight} ${look.fontSize} ${look.fontFamily}`;
  return context.measureText(element.textContent ?? '').width;
}

/** What the name of the project needs on one line, with the back button beside it. */
function titleNeed(head: HTMLElement): number {
  const title = head.querySelector<HTMLElement>('.gw-project__title');
  const heading = title?.querySelector<HTMLElement>('h1');
  if (!title || !heading) return 0;
  return textWidth(heading) + title.getBoundingClientRect().width - heading.getBoundingClientRect().width;
}

/**
 * Whether the actions of the tab fit on the row of the name. They are measured once, laid out on one line, and compared
 * with the head every time it changes size; a tab that does not fit shows them in the ⋮ so the name keeps its room.
 * The answer belongs to the tab it was measured on: another tab is measured again.
 */
function useActionsInMenu(bar: React.RefObject<HTMLDivElement | null>, actions: HTMLElement | null, pathname: string, name: string | undefined): boolean {
  const [menu, setMenu] = useState({ path: '', on: false });
  const wide = useRef({ path: '', width: 0 });
  const inMenu = menu.path === pathname && menu.on;

  useLayoutEffect(() => {
    const head = bar.current;
    if (!head || !actions) return;
    const evaluate = () => {
      // No layout (a test, a hidden page): nothing to compare, nothing to hide.
      if (head.clientWidth <= 0) return;
      const style = getComputedStyle(head);
      if (!inMenu) {
        const width = rowWidth([...actions.children].map((child) => child.getBoundingClientRect().width), parseFloat(getComputedStyle(actions).columnGap) || 0);
        if (width > 0) wide.current = { path: pathname, width };
      }
      const need = titleNeed(head);
      const fit = actionsFit({
        bar: head.clientWidth,
        actions: wide.current.path === pathname ? wide.current.width : 0,
        title: need,
        titleCap: TITLE_CAP_REM * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16),
        gap: parseFloat(style.columnGap) || 0,
      });
      setMenu((before) => (before.path === pathname && before.on === !fit ? before : { path: pathname, on: !fit }));
    };
    evaluate();
    const resized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(evaluate);
    resized?.observe(head);
    // The buttons of a tab arrive after the head, and the ⋮ replaces them: measure again each time.
    const changed = typeof MutationObserver === 'undefined' ? null : new MutationObserver(evaluate);
    changed?.observe(actions, { childList: true });
    return () => {
      resized?.disconnect();
      changed?.disconnect();
    };
  }, [bar, actions, pathname, inMenu, name]);

  return inMenu;
}

/**
 * Whether the filters of the tab go up to the first row, beside the note: when the stages, the tabs and the filters do
 * not fit on the row of the tabs, and the name still fits on one line beside them (filtersGoUp). Otherwise they stay at
 * the end of the row of the tabs, on a line of their own if need be. On a phone they always stay there. The width of the
 * filters is kept, so the answer does not swing while they move from one slot to the other.
 */
function useFiltersUp(bar: React.RefObject<HTMLDivElement | null>, nav: React.RefObject<HTMLDivElement | null>, down: HTMLElement | null, up: HTMLElement | null, pathname: string, compact: boolean, name: string | undefined): boolean {
  const [state, setState] = useState({ path: '', up: false });
  const wide = useRef({ path: '', width: 0 });
  const isUp = !compact && state.path === pathname && state.up;

  useLayoutEffect(() => {
    const row = nav.current;
    if (!row || !down || compact) return;
    const evaluate = () => {
      // No layout (a test, a hidden page): nothing to compare.
      if (row.clientWidth <= 0) return;
      const holder = isUp ? up : down;
      const measured = holder?.getBoundingClientRect().width ?? 0;
      if (measured > 0) wide.current = { path: pathname, width: measured };
      const width = wide.current.path === pathname ? wide.current.width : 0;
      const stages = row.querySelector<HTMLElement>('.gw-project-stages');
      const strip = row.querySelector<HTMLElement>('.gw-project-tabs');
      const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
      const head = bar.current;
      const note = head?.querySelector<HTMLElement>('.gw-project__note');
      const actions = head?.querySelector<HTMLElement>('.gw-project__actions');
      const goUp = filtersGoUp({
        navRow: row.clientWidth,
        navUsed: (stages?.getBoundingClientRect().width ?? 0) + gap + (strip?.scrollWidth ?? 0),
        bar: head?.clientWidth ?? 0,
        title: head ? titleNeed(head) : 0,
        note: note && note.textContent ? textWidth(note) : 0,
        actions: actions?.getBoundingClientRect().width ?? 0,
        filters: width,
        gap: head ? parseFloat(getComputedStyle(head).columnGap) || 0 : gap,
      });
      setState((before) => (before.path === pathname && before.up === goUp ? before : { path: pathname, up: goUp }));
    };
    evaluate();
    const resized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(evaluate);
    const changed = typeof MutationObserver === 'undefined' ? null : new MutationObserver(evaluate);
    for (const element of [row, down, up]) {
      if (!element) continue;
      resized?.observe(element);
      if (element !== row) changed?.observe(element, { childList: true, subtree: true });
    }
    return () => {
      resized?.disconnect();
      changed?.disconnect();
    };
  }, [bar, nav, down, up, pathname, isUp, compact, name]);

  return isUp;
}

/**
 * Parent route of the project: one head (back button, name, stages, tabs, note and actions) that stays mounted while the
 * tab changes, and the tab itself below it. The editor of a sheet is full screen and lives outside of it.
 *
 * Below 720 px (COMPACT_BAR_QUERY) the same head goes in rows, by CSS only: the name and one ⋮ with the actions of the
 * tab; under them Resumen and the stages, always in sight; and under those the tabs, on a line that scrolls sideways.
 */
export function ProjectLayout() {
  const { projectId = '' } = useParams();
  const project = useProject(projectId);
  const [actions, setActions] = useState<HTMLElement | null>(null);
  const [note, setNote] = useState<HTMLElement | null>(null);
  const [filtersDown, setFiltersDown] = useState<HTMLElement | null>(null);
  const [filtersUp, setFiltersUp] = useState<HTMLElement | null>(null);
  const nav = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();
  const inMenu = useActionsInMenu(bar, actions, pathname, project.data?.name);
  const filtersGoUp = useFiltersUp(bar, nav, filtersDown, filtersUp, pathname, useCompactBar(), project.data?.name);
  const filters = filtersGoUp ? filtersUp : filtersDown;

  // When the tabs do not fit (a phone, or the agent docked beside the page) their line scrolls sideways instead of
  // wrapping: each time the route changes it moves as little as it can to show the current tab. It moves that line only, never the page, and without sliding, so nobody sees it
  // move when they asked for less motion. It settles after the first paint (the font, the scrollbar of the page, a
  // count beside a label), so the tab is placed again when the line or one of its tabs resizes.
  useEffect(() => {
    const strip = nav.current?.querySelector<HTMLElement>('.gw-project-tabs');
    if (!strip) return;
    let live = true;
    const place = () => {
      const current = strip.querySelector<HTMLElement>('[aria-current="page"]');
      if (!live || !current) return;
      const margin = parseFloat(getComputedStyle(strip).paddingInlineStart) || 0;
      const target = stripScrollLeft(spanIn(strip, current), strip.scrollLeft, strip.clientWidth, margin);
      const left = Math.max(0, Math.min(target, strip.scrollWidth - strip.clientWidth));
      if (left !== strip.scrollLeft) strip.scrollLeft = left;
    };
    place();
    const resized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    for (const element of [strip, ...strip.children]) resized?.observe(element);
    void document.fonts?.ready.then(place);
    return () => {
      live = false;
      resized?.disconnect();
    };
  }, [pathname]);

  return (
    <div className="gw-page gw-project">
      <PageHeader
        ref={bar}
        className="gw-project__bar"
        back={{ to: paths.projects(), label: 'Volver a proyectos' }}
        title={
          project.data ? (
            <span className="gw-project__title">
              <ProjectLogo id={project.data.id} name={project.data.name} />
              {project.data.name}
            </span>
          ) : project.isError ? (
            'Proyecto'
          ) : (
            <span className="gw-skeleton gw-skeleton--title" style={{ width: 260 }} />
          )
        }
        titleTip={project.data?.name}
        navRef={nav}
        nav={
          <>
            <ProjectStages projectId={projectId} />
            <ProjectTabs projectId={projectId} />
            <div ref={setFiltersDown} className="gw-project__filters" data-testid="project-filters" />
          </>
        }
        summarySlot={setNote}
        actionsSlot={setActions}
        asideSlot={filtersGoUp ? setFiltersUp : undefined}
        parts={HEAD_PARTS}
      />

      {project.isError ? (
        <ErrorAlert onRetry={() => void project.refetch()}>{errorMessage(project.error)}</ErrorAlert>
      ) : (
        <SlotsContext.Provider value={{ actions, note, filters, inMenu }}>
          <Outlet />
        </SlotsContext.Provider>
      )}
    </div>
  );
}

type ProjectActionsProps = {
  /** The buttons of the tab, as they show on a wide screen. */
  children: ReactNode;
  /**
   * The same actions as options of one ⋮, for a phone (below 720 px) and for any width where the buttons would take the
   * room of the name: the head keeps its first row for the name. Every action of `children` is here, with its confirmation, link or download. Without it, the children stay.
   */
  compactItems?: OverflowMenuProps['items'];
};

/** Buttons of the current tab, shown at the right end of the project head. Renders nothing outside the layout. */
export function ProjectActions({ children, compactItems }: ProjectActionsProps) {
  const { actions, inMenu } = useContext(SlotsContext);
  const compact = useCompactBar();
  if (!actions) return null;
  return createPortal((compact || inMenu) && compactItems ? <OverflowMenu items={compactItems} /> : children, actions);
}

/**
 * The filters and views of the current tab, at the right end of the row of the tabs: they take no row of their own.
 * Renders nothing outside the layout.
 */
export function ProjectFilters({ children }: { children: ReactNode }) {
  const { filters } = useContext(SlotsContext);
  return filters ? createPortal(children, filters) : null;
}

/** A short note of the current tab, shown in the tabs row of the project head. Renders nothing outside the layout. */
export function ProjectNote({ children }: { children: ReactNode }) {
  const { note } = useContext(SlotsContext);
  return note ? createPortal(children, note) : null;
}
