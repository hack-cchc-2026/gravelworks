import { getAjustesStore } from '../cotizaciones/condiciones/ajustes';
import { alertasDelProyecto } from '../cotizaciones/condiciones/ajustes';
import { readTargetSettings } from '../comparables/target';
import { getGastosStore } from '../gastos/store';
import { gastosProgress } from '../gastos/model';
import { todayDay, type Day } from '../gestion/dates';
import { getNotasStore } from '../notas/store';
import { notasProgress } from '../notas/model';
import { getPendientesStore } from '../pendientes/store';
import { getAclaracionesStore } from '../pendientes/aclaraciones/store';
import { avanceDelEstudio } from '../resumen/avance';
import { readSnapshot } from '../resumen/snapshot';
import { leerSnapshot } from '../tablero/fuentes';
import { accionesDeProyecto, type DatosProyecto } from './fuentes';
import { compararAcciones } from './prioridad';
import { fuentesRegistradas } from './registro';
import type { Accion, ContextoFuente, ProyectoRef } from './types';

/** Los proyectos que la app conoce. Un gancho los llena cuando la lista llega; sin ella, quien pregunta por una sola vista pasa el suyo. */
let conocidos: readonly ProyectoRef[] = [];

export function setProyectosConocidos(proyectos: readonly ProyectoRef[]): void {
  conocidos = proyectos;
}

export const proyectosConocidos = (): readonly ProyectoRef[] => conocidos;

function leerEnNavegador(clave: string): string | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(clave);
  } catch {
    return null;
  }
}

/** Lo que cada módulo guardó de un proyecto. Es lo único del motor que toca el navegador. */
export function leerDatosProyecto(proyecto: ProyectoRef, hoy: Day): DatosProyecto {
  const tablero = leerSnapshot({ id: proyecto.id, name: proyecto.nombre });
  const cotizaciones = tablero.cotizaciones;
  const snapshot = readSnapshot(proyecto.id);
  const consultas = getPendientesStore().get(proyecto.id);
  const respuestas = getAclaracionesStore().get(proyecto.id).items;
  const target = readTargetSettings(leerEnNavegador(`gw:comparables:${proyecto.id}`));
  const gastos = getGastosStore().get(proyecto.id);
  const notas = getNotasStore().get(proyecto.id);
  return {
    proyecto,
    gestion: tablero.gestion,
    entregables: tablero.entregables,
    cotizaciones,
    condiciones: cotizaciones ? alertasDelProyecto(proyecto.id, cotizaciones, getAjustesStore().get(proyecto.id), { hoy }) : [],
    avance: avanceDelEstudio(proyecto.id),
    consultasPendientes: consultas.custom
      .filter((consulta) => !consultas.resolved.includes(consulta.id) && !respuestas.some((respuesta) => respuesta.queryId === consulta.id && !respuesta.stillOpen))
      .map((consulta) => consultas.edits[consulta.id] ?? consulta.text),
    gastos: gastos.rows.length > 0 ? gastosProgress(gastos.rows) : null,
    notas: notas.items.length > 0 ? notasProgress(notas.items) : null,
    sinPrecio: snapshot?.sinPrecio ?? null,
    comparablesListo: target.type !== null && target.areaM2 !== null,
  };
}

/** Pura: de los datos de cada proyecto y de lo que otras ramas registraron, las acciones ordenadas por prioridad. */
export function construirAcciones(datos: readonly DatosProyecto[], hoy: Day, contexto: ContextoFuente, extras: readonly Accion[] = []): Accion[] {
  const propias = datos.flatMap((item) => accionesDeProyecto(item, hoy));
  const unicas = new Map<string, Accion>();
  for (const accion of [...propias, ...extras]) if (!unicas.has(accion.id)) unicas.set(accion.id, accion);
  void contexto;
  return [...unicas.values()].sort((a, b) => compararAcciones(a, b, hoy));
}

export type EntradaAcciones = {
  /** Solo un proyecto; sin él, todos los que la app conoce. */
  projectId?: string;
  hoy?: Day;
  /** Para quien ya tiene la lista de proyectos (la pantalla, las pruebas). Sin ella, los que la app conoce. */
  proyectos?: readonly ProyectoRef[];
};

/**
 * Lo que el subgerente propone hoy: lo que ya detectan los módulos, más lo que registraron las fuentes de otras ramas.
 * Una fuente que falla no tumba a las demás.
 */
export function accionesPropuestas({ projectId, hoy = todayDay(), proyectos }: EntradaAcciones = {}): Accion[] {
  const todos = proyectos ?? conocidos;
  const lista = projectId === undefined ? todos : todos.filter((proyecto) => proyecto.id === projectId);
  const refs = projectId !== undefined && lista.length === 0 ? [{ id: projectId, nombre: 'Proyecto' }] : lista;
  const contexto: ContextoFuente = { hoy, proyectos: refs };
  const datos = refs.flatMap((proyecto) => {
    try {
      return [leerDatosProyecto(proyecto, hoy)];
    } catch (error) {
      console.warn(`El subgerente no pudo leer el proyecto ${proyecto.id}`, error);
      return [];
    }
  });
  const extras = fuentesRegistradas().flatMap(({ nombre, fn }) => {
    try {
      return fn(contexto).filter((accion) => projectId === undefined || accion.proyecto.id === projectId);
    } catch (error) {
      console.warn(`La fuente «${nombre}» del subgerente falló`, error);
      return [];
    }
  });
  return construirAcciones(datos, hoy, contexto, extras);
}
