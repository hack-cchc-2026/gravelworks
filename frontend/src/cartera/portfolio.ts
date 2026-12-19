import type { Project } from '../api/types';
import { addDays, type Day } from '../resumen/days';
import type { RowFigures } from '../resumen/rowFigures';
import { DEFAULT_ESTADO, type Cartera, type Estado } from './store';

/** One project of the list with what the team chose for it and what is counted about it. */
export type PortfolioRow = {
  project: Project;
  estado: Estado;
  responsable: string | null;
  figures: RowFigures;
};

export function buildRows(projects: readonly Project[], cartera: Cartera, figuresOf: (projectId: string) => RowFigures): PortfolioRow[] {
  return projects.map((project) => {
    const entry = cartera.projects[project.id];
    return { project, estado: entry?.estado ?? DEFAULT_ESTADO, responsable: entry?.responsable ?? null, figures: figuresOf(project.id) };
  });
}

export type Filters = {
  estado: Estado | null;
  responsable: string | null;
  /** Only the projects that close in the next seven days. */
  cierraPronto: boolean;
  /** Only the projects with open alerts. */
  conAlertas: boolean;
};

export const NO_FILTERS: Filters = { estado: null, responsable: null, cierraPronto: false, conAlertas: false };

export const CIERRE_PRONTO_DIAS = 7;

const closesSoon = (row: PortfolioRow, today: Day): boolean => {
  const cierre = row.figures.gestion?.fechas.cierre ?? null;
  return cierre !== null && cierre >= today && cierre <= addDays(today, CIERRE_PRONTO_DIAS);
};

export function filterRows(rows: readonly PortfolioRow[], filters: Filters, today: Day): PortfolioRow[] {
  return rows.filter(
    (row) =>
      (filters.estado === null || row.estado === filters.estado) &&
      (filters.responsable === null || row.responsable === filters.responsable) &&
      (!filters.cierraPronto || closesSoon(row, today)) &&
      (!filters.conAlertas || row.figures.alertCount > 0),
  );
}

export type PortfolioFigures = {
  /** Projects still being studied. */
  enEstudio: number;
  /** Projects whose tender closes in the next seven days. */
  cierres: number;
  /** Open alerts of every project, the same ones each summary shows. */
  alertas: number;
};

/** The figures of the whole portfolio: the rows without filters, so a filter does not change what the team has. */
export function portfolioFigures(rows: readonly PortfolioRow[], today: Day): PortfolioFigures {
  return {
    enEstudio: rows.filter((row) => row.estado === 'estudio').length,
    cierres: rows.filter((row) => closesSoon(row, today)).length,
    alertas: rows.reduce((sum, row) => sum + row.figures.alertCount, 0),
  };
}

/** The people in charge that the projects have, once each, in alphabetical order. */
export function responsables(rows: readonly PortfolioRow[]): string[] {
  return [...new Set(rows.flatMap((row) => (row.responsable ? [row.responsable] : [])))].sort((a, b) => a.localeCompare(b, 'es'));
}
