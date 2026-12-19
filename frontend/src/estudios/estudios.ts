import type { Project } from '../api/types';
import type { Cartera, Estado } from '../cartera/store';
import { DEFAULT_ESTADO } from '../cartera/store';
import { diffDays, type Day } from '../gestion/dates';
import { formatDayShort, relativeDay } from '../resumen/days';
import { AREA_IDS, AREA_LABEL, NO_APLICA, type AreaId, type AvancePorArea } from './areas';
import type { AvanceEstudio } from './avance';
import { avancePermiso, documentosDe } from './permisos';
import type { Estudio } from './store';
import { isLicitacion, isPermiso, type TipoOSinDefinir } from './tipos';

/** A study on the list: a project with what the team knows about it and how far it has got. */
export type FilaEstudio = {
  projectId: string;
  nombre: string;
  ejemplo: boolean;
  tipo: TipoOSinDefinir;
  mandante: string;
  estado: Estado;
  cierre: Day | null;
  /** Days from today to the cierre: negative once it passed, `null` without a cierre. */
  dias: number | null;
  /** Percent of the whole study, `null` when nothing was counted. */
  total: number | null;
  porArea: AvancePorArea;
};

export const DIAS_CIERRE_PROXIMO = 14;

/** Days from `today` to `cierre`, or `null` when there is no cierre. */
export function diasAlCierre(cierre: Day | null, today: Day): number | null {
  return cierre === null ? null : diffDays(today, cierre);
}

/** The cierre of a study: for a tender, the one of Gestión when it has it; otherwise the one saved with the study. */
export function cierreDe(estudio: Pick<Estudio, 'tipo' | 'cierre'>, cierreGestion: Day | null): Day | null {
  return isLicitacion(estudio.tipo) && cierreGestion !== null ? cierreGestion : estudio.cierre;
}

/** The total of a study: a permit is measured by its documents; every other one by the progress of its areas. */
export function totalDe(estudio: Estudio, avance: AvanceEstudio): number | null {
  if (!isPermiso(estudio.tipo)) return avance.total;
  return avancePermiso(documentosDe(estudio.tipo, estudio.documentos), estudio.hechos);
}

export type Fuentes = {
  estudioOf: (projectId: string) => Estudio;
  /** The cierre of the tender in Gestión, `null` when it has none. */
  cierreGestionOf: (projectId: string) => Day | null;
  avanceOf: (projectId: string) => AvanceEstudio;
  esEjemplo: (projectId: string) => boolean;
};

export function buildFilas(projects: readonly Project[], cartera: Cartera, today: Day, fuentes: Fuentes): FilaEstudio[] {
  return projects.map((project) => {
    const estudio = fuentes.estudioOf(project.id);
    const avance = fuentes.avanceOf(project.id);
    const cierre = cierreDe(estudio, fuentes.cierreGestionOf(project.id));
    return {
      projectId: project.id,
      nombre: project.name,
      ejemplo: fuentes.esEjemplo(project.id),
      tipo: estudio.tipo,
      mandante: estudio.mandante,
      estado: cartera.projects[project.id]?.estado ?? DEFAULT_ESTADO,
      cierre,
      dias: diasAlCierre(cierre, today),
      total: totalDe(estudio, avance),
      porArea: avance.porArea,
    };
  });
}

export type Filtros = { tipo: TipoOSinDefinir | null; estado: Estado | null };

export const SIN_FILTROS: Filtros = { tipo: null, estado: null };

export function filtrar(filas: readonly FilaEstudio[], filtros: Filtros): FilaEstudio[] {
  return filas.filter((fila) => (filtros.tipo === null || fila.tipo === filtros.tipo) && (filtros.estado === null || fila.estado === filtros.estado));
}

/** By the nearest cierre: first the ones still to come, from the closest; then the ones that passed, the latest first; last those without a date. */
export function ordenar(filas: readonly FilaEstudio[]): FilaEstudio[] {
  const group = (fila: FilaEstudio) => (fila.dias === null ? 2 : fila.dias >= 0 ? 0 : 1);
  return [...filas].sort((a, b) => {
    const byGroup = group(a) - group(b);
    if (byGroup !== 0) return byGroup;
    if (a.dias !== null && b.dias !== null && a.dias !== b.dias) return group(a) === 0 ? a.dias - b.dias : b.dias - a.dias;
    return a.nombre.localeCompare(b.nombre, 'es');
  });
}

/** A study that has not been decided yet: it is being studied or it was submitted and waits for an answer. */
export const estaAbierto = (estado: Estado): boolean => estado === 'estudio' || estado === 'enviada';

export type Cifras = {
  /** Studies still being studied (state «En estudio»). */
  enCurso: number;
  /** Open studies whose cierre or expiry is today or in the next 14 days. */
  cierres: number;
  /** Open permits: a permit, anteproyecto or recepción final that is being prepared or already submitted. */
  permisosEnTramite: number;
  /** Studies won whose cierre is in the current year. */
  adjudicadasEnElAnio: number;
};

/** The numbers of the whole list: they do not change with the filters. */
export function cifras(filas: readonly FilaEstudio[], today: Day): Cifras {
  const year = today.slice(0, 4);
  return {
    enCurso: filas.filter((fila) => fila.estado === 'estudio').length,
    cierres: filas.filter((fila) => estaAbierto(fila.estado) && fila.dias !== null && fila.dias >= 0 && fila.dias <= DIAS_CIERRE_PROXIMO).length,
    permisosEnTramite: filas.filter((fila) => isPermiso(fila.tipo) && estaAbierto(fila.estado)).length,
    adjudicadasEnElAnio: filas.filter((fila) => fila.estado === 'adjudicada' && fila.cierre !== null && fila.cierre.slice(0, 4) === year).length,
  };
}

export const SIN_INICIAR = 'Sin iniciar';

/** «42 %», or «Sin iniciar» for a study with nothing counted: never «0 %». */
export function formatAvance(percent: number | null): string {
  return percent === null || percent <= 0 ? SIN_INICIAR : `${Math.round(percent)} %`;
}

/** What an area says to a screen reader and in its tooltip: «Legal: 40 %». */
export function areaTexto(area: AreaId, percent: AvancePorArea[AreaId]): string {
  if (percent === NO_APLICA) return `${AREA_LABEL[area]}: no aplica en estas bases`;
  return `${AREA_LABEL[area]}: ${percent === null || percent <= 0 ? 'sin iniciar' : `${Math.round(percent)} %`}`;
}

export const AREAS_EN_ORDEN: readonly AreaId[] = AREA_IDS;

/** «28 dic · en 9 días» for a study that is still open; only the date once it was decided; «Sin fecha» without one. */
export function cierreTexto(fila: Pick<FilaEstudio, 'cierre' | 'dias' | 'estado'>, today: Day): string {
  if (fila.cierre === null) return 'Sin fecha';
  const date = formatDayShort(fila.cierre);
  return estaAbierto(fila.estado) ? `${date} · ${relativeDay(today, fila.cierre)}` : date;
}
