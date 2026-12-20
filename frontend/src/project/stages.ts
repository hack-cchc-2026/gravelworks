/**
 * The tabs of a project, grouped in the three stages of the work. This list is the one place that says which
 * tab belongs to which stage: the head of the project (ProjectLayout) and the assistant read it.
 *
 * A tab is its route segment under `projects/:projectId` ('' is the index, the sheets). A tab whose route is
 * not in the router is not shown, so a new screen joins its stage by adding its child route and nothing else.
 */
export type StageId = 'medir' | 'presupuestar' | 'licitar';

/** The stage of the developer (the mandante), which only shows on a project in «modo inmobiliaria»; see DESARROLLAR_STAGE. */
export type DevelopStageId = 'desarrollar';

export type StageTab = {
  /** The path of the child route under `projects/:projectId`; '' is the index route. */
  segment: string;
  label: string;
};

export type Stage<Id extends string = StageId> = {
  id: Id;
  label: string;
  tabs: readonly StageTab[];
  /** Other routes of the project that belong to the stage without being a tab (the editor of a sheet). */
  alsoSegments?: readonly string[];
  /**
   * Tabs shown together under one name (INI-108): the row of the stage lists the groups, and the group open lists its
   * tabs. A tab in no group is a group of its own.
   */
  groups?: readonly StageGroup[];
};

export type StageGroup = { label: string; segments: readonly string[] };

/**
 * The summary of the project: before the stages and outside of them. It shows only if its route exists.
 * When the summary takes the index route of the project, its segment becomes '' and the sheets move to 'hojas'.
 */
export const OVERVIEW_TAB: StageTab = { segment: 'resumen', label: 'Resumen' };

export const STAGES: readonly Stage[] = [
  {
    id: 'medir',
    label: 'Medir',
    tabs: [
      { segment: '', label: 'Hojas' },
      // 3D is disabled for now: its route and screen stay in place, only the tab is hidden.
      // { segment: '3d', label: '3D' },
      { segment: 'cubicacion', label: 'Cubicación' },
    ],
    // The 3D route keeps its stage while its tab is hidden.
    alsoSegments: ['pages', '3d'],
  },
  {
    id: 'presupuestar',
    label: 'Presupuestar',
    // The licitación is a page inside the itemizado, so it keeps this tab.
    tabs: [
      { segment: 'itemizado', label: 'Itemizado' },
      { segment: 'precios', label: 'Precios unitarios' },
      { segment: 'materiales', label: 'Materiales' },
      { segment: 'gastos', label: 'Gastos generales' },
      { segment: 'presupuesto', label: 'Presupuesto' },
      { segment: 'flujo', label: 'Flujo de caja' },
      // Supuestos replaces Estructura (structural pre-design): its route stays, its tab is hidden.
      { segment: 'supuestos', label: 'Supuestos' },
      { segment: 'propuesta', label: 'Propuesta' },
      { segment: 'notas', label: 'Notas' },
    ],
    // Nine tabs read as nine places; four groups read as the order of the work (INI-108).
    groups: [
      { label: 'Costos', segments: ['precios', 'materiales', 'gastos'] },
      { label: 'Presupuesto', segments: ['presupuesto', 'flujo', 'supuestos'] },
      { label: 'Propuesta', segments: ['propuesta', 'notas'] },
    ],
    alsoSegments: ['estructura'],
  },
  {
    id: 'licitar',
    label: 'Licitar',
    tabs: [
      { segment: 'gestion', label: 'Gestión' },
      { segment: 'entregables', label: 'Entregables' },
      { segment: 'norma', label: 'Norma' },
      { segment: 'pendientes', label: 'Pendientes' },
      { segment: 'revision', label: 'Revisión' },
      { segment: 'versiones', label: 'Versiones' },
      { segment: 'cotizaciones', label: 'Cotizaciones' },
    ],
  },
];

/**
 * The stage of the mandante: it follows the project from the award of the construction to the after-sale. It is not in
 * STAGES: it joins the head only on a project that was awarded or already has a chain (the «modo inmobiliaria»), so the
 * head of every other project keeps its three stages. It has one tab; its views are a segmented control inside it.
 */
export const DESARROLLAR_STAGE: Stage<DevelopStageId> = {
  id: 'desarrollar',
  label: 'Desarrollar',
  tabs: [{ segment: 'inmobiliaria', label: 'Cadena de valor' }],
};

/** A stage with the tabs whose route exists. */
export type AvailableStage<Id extends string = StageId> = Omit<Stage<Id>, 'tabs'> & { tabs: readonly StageTab[] };

/** The stages that have at least one tab with a route, each with only those tabs. */
export function availableStages<Id extends string = StageId>(segments: readonly string[], stages: readonly Stage<Id>[] = STAGES as readonly Stage<Id>[]): AvailableStage<Id>[] {
  const available = new Set(segments);
  return stages
    .map((stage) => ({ ...stage, tabs: stage.tabs.filter((tab) => available.has(tab.segment)) }))
    .filter((stage) => stage.tabs.length > 0);
}

/** A group of tabs of a stage, as the head shows it: its name and the tabs of it that have a route. */
export type TabGroup = { label: string; tabs: readonly StageTab[] };

/** The groups of the available tabs, in the order of their first tab; a tab in no group is a group of its own. */
export function tabGroups(stage: Pick<Stage<string>, 'tabs' | 'groups'>): TabGroup[] {
  const out: { label: string; tabs: StageTab[] }[] = [];
  const byGroup = new Map<StageGroup, { label: string; tabs: StageTab[] }>();
  for (const tab of stage.tabs) {
    const group = stage.groups?.find((candidate) => candidate.segments.includes(tab.segment));
    if (!group) {
      out.push({ label: tab.label, tabs: [tab] });
      continue;
    }
    let entry = byGroup.get(group);
    if (!entry) {
      entry = { label: group.label, tabs: [] };
      byGroup.set(group, entry);
      out.push(entry);
    }
    entry.tabs.push(tab);
  }
  return out;
}

/** The summary, if its route exists. */
export function availableOverview(segments: readonly string[]): StageTab | null {
  return segments.includes(OVERVIEW_TAB.segment) ? OVERVIEW_TAB : null;
}

/** The route segments of the children of the project route: what the router offers as tabs. */
export function routeSegments(children: readonly { index?: boolean; path?: string }[]): string[] {
  return children.flatMap((child) => (child.index ? [''] : child.path ? [child.path] : []));
}

/** The `handle` of the project route: the layout reads it to know which tabs have a route. */
export type ProjectRouteHandle = { tabs: readonly string[] };

export function projectRouteHandle(children: readonly { index?: boolean; path?: string }[]): ProjectRouteHandle {
  return { tabs: routeSegments(children) };
}

/** Where the tab lives, for a project. */
export function tabPath(projectId: string, tab: StageTab): string {
  return tab.segment === '' ? `/projects/${projectId}` : `/projects/${projectId}/${tab.segment}`;
}

/** The part of the path under `/projects/:projectId`, without slashes at the ends; null outside a project. */
function projectSegment(pathname: string): string | null {
  const match = /^\/projects\/[^/]+(?:\/(.*?))?\/?$/.exec(pathname);
  return match ? (match[1] ?? '') : null;
}

function isUnder(relative: string, segment: string): boolean {
  return relative === segment || relative.startsWith(`${segment}/`);
}

/** The tab a path belongs to, or null. A deeper path belongs to the tab it starts with. */
export function tabOfPath(pathname: string, stage: Pick<Stage<string>, 'tabs'>): StageTab | null {
  const relative = projectSegment(pathname);
  if (relative === null) return null;
  return stage.tabs.find((tab) => (tab.segment === '' ? relative === '' : isUnder(relative, tab.segment))) ?? null;
}

/** Whether the path is the summary or under it. */
export function isOverviewPath(pathname: string): boolean {
  const relative = projectSegment(pathname);
  return relative !== null && isUnder(relative, OVERVIEW_TAB.segment);
}

/** The stage a path belongs to (the editor of a sheet counts as Medir), or null outside the project. */
export function stageOfPath<Id extends string = StageId>(pathname: string, stages: readonly Stage<Id>[] = STAGES as readonly Stage<Id>[]): Stage<Id> | null {
  const relative = projectSegment(pathname);
  if (relative === null) return null;
  return (
    stages.find((stage) => tabOfPath(pathname, stage) !== null || (stage.alsoSegments ?? []).some((segment) => isUnder(relative, segment))) ??
    null
  );
}
