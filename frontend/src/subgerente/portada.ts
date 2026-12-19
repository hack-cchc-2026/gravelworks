import { type Day } from '../gestion/dates';
import { estaPendiente, type EstadoSubgerente, type Hecha } from './estado';
import type { Accion, Area, Prioridad } from './types';

/** Lo más importante de hoy: más que esto no se lee. El resto queda detrás de «Ver las demás». */
export const MAX_DEL_DIA = 9;

export type Filtros = { projectId?: string; area?: Area };

export type Portada = {
  /** Todo lo que sigue esperando a la persona. */
  pendientes: Accion[];
  /** Lo más importante de hoy, con filtros aplicados. */
  delDia: Accion[];
  /** Lo que quedó fuera del tope. */
  restantes: Accion[];
  /** «Mientras no estabas hice esto»: lo que hizo solo y no se ha deshecho. */
  hechasSolo: Hecha[];
  /** «Ya hecho hoy»: lo que la persona aprobó hoy. */
  hechasHoy: Hecha[];
  /** Prioridad 1 que la persona aún no ha visto. */
  nuevasUrgentes: Accion[];
  /** Áreas que tienen algo, para ofrecer solo esas. */
  areas: Area[];
  porPrioridad: Record<Prioridad, number>;
};

const pasa = (accion: Accion | Hecha, filtros: Filtros): boolean =>
  (filtros.projectId === undefined || filtros.projectId === '' || accion.proyecto.id === filtros.projectId) && (filtros.area === undefined || accion.area === filtros.area);

export function armarPortada(acciones: readonly Accion[], estado: EstadoSubgerente, hoy: Day, filtros: Filtros = {}): Portada {
  const pendientesTodas = acciones.filter((accion) => estaPendiente(estado, accion.id, hoy));
  const pendientes = pendientesTodas.filter((accion) => pasa(accion, filtros));
  return {
    pendientes,
    delDia: pendientes.slice(0, MAX_DEL_DIA),
    restantes: pendientes.slice(MAX_DEL_DIA),
    hechasSolo: estado.hechas.filter((hecha) => hecha.modo === 'auto' && !hecha.deshecha && pasa(hecha, filtros)),
    hechasHoy: estado.hechas.filter((hecha) => hecha.modo === 'aprobada' && hecha.dia === hoy && pasa(hecha, filtros)),
    nuevasUrgentes: pendientesTodas.filter((accion) => accion.prioridad === 1 && !estado.vistas.includes(accion.id)),
    areas: [...new Set(pendientesTodas.map((accion) => accion.area))],
    porPrioridad: {
      1: pendientes.filter((accion) => accion.prioridad === 1).length,
      2: pendientes.filter((accion) => accion.prioridad === 2).length,
      3: pendientes.filter((accion) => accion.prioridad === 3).length,
    },
  };
}

/** Una línea por proyecto en riesgo: el que tiene prioridad 1 pendiente. */
export function proyectosEnRiesgo(pendientes: readonly Accion[]): { proyecto: Accion['proyecto']; urgentes: number; primera: Accion }[] {
  const grupos = new Map<string, { proyecto: Accion['proyecto']; urgentes: number; primera: Accion }>();
  for (const accion of pendientes) {
    if (accion.prioridad !== 1) continue;
    const actual = grupos.get(accion.proyecto.id);
    grupos.set(accion.proyecto.id, actual ? { ...actual, urgentes: actual.urgentes + 1 } : { proyecto: accion.proyecto, urgentes: 1, primera: accion });
  }
  return [...grupos.values()];
}
