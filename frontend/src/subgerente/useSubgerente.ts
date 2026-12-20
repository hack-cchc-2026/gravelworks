import { useCallback, useEffect, useMemo, useState } from 'react';
import { useProjects } from '../api/queries';
import { todayDay } from '../gestion/dates';
import { isTestProjectName } from '../project/testProjects';
import { eventosDe } from '../tablero/eventos';
import { SIN_FILTRO } from '../tablero/tareas';
import type { TableroEvent } from '../tablero/types';
import { useSnapshots } from '../tablero/useSnapshots';
import { dependenciasReales, deshacerHecha, ejecutarAccion, type Dependencias, type Edicion } from './ejecutar';
import { descartar, getAlmacenSubgerente, marcarVistas, posponer, quitarPospuesta, useEstadoSubgerente } from './estado';
import { accionesPropuestas, setProyectosConocidos } from './motor';
import { armarPortada, type Filtros, type Portada } from './portada';
import { loQueViene, type Venidero } from './resumenDia';
import type { Accion, ProyectoRef } from './types';
import type { EstadoSubgerente, Hecha } from './estado';

export type UseSubgerente = {
  cargando: boolean;
  hoy: string;
  proyectos: readonly ProyectoRef[];
  acciones: Accion[];
  portada: Portada;
  estado: EstadoSubgerente;
  eventos: TableroEvent[];
  venideros: Venidero[];
  aprobar(accion: Accion, edicion?: Edicion): Hecha | null;
  posponer(accion: Accion): void;
  quitarPosposicion(accion: Accion): void;
  descartar(accion: Accion): void;
  deshacer(hecha: Hecha): void;
  marcarVistas(): void;
};

/**
 * Lo que el subgerente propone, leído de lo que cada módulo guardó. Se vuelve a calcular cuando un módulo guarda o cuando
 * la ventana vuelve. `dependencias` solo se cambia en las pruebas.
 */
export function useSubgerente({ projectId, filtros = {}, dependencias = dependenciasReales }: { projectId?: string; filtros?: Filtros; dependencias?: Dependencias } = {}): UseSubgerente {
  const proyectosApi = useProjects();
  // Test projects stay out of the agent (INI-108): only the one the person is inside, if it is one.
  const proyectos = useMemo<ProyectoRef[]>(
    () =>
      (proyectosApi.data ?? [])
        .filter((proyecto) => proyecto.id === projectId || !isTestProjectName(proyecto.name))
        .map((proyecto) => ({ id: proyecto.id, nombre: proyecto.name })),
    [proyectosApi.data, projectId],
  );
  const refs = useMemo(() => proyectos.map((proyecto) => ({ id: proyecto.id, name: proyecto.nombre })), [proyectos]);
  const snapshots = useSnapshots(proyectosApi.data ? refs : undefined);
  const { estado } = useEstadoSubgerente();
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const bump = () => setVersion((value) => value + 1);
    window.addEventListener('focus', bump);
    return () => window.removeEventListener('focus', bump);
  }, []);
  useEffect(() => {
    setProyectosConocidos(proyectos);
  }, [proyectos]);

  const hoy = todayDay();
  // `snapshots` cambia cuando un módulo guarda; `version`, cuando la ventana vuelve.
  const acciones = useMemo(
    () => {
      if (!proyectosApi.data) return [];
      // What other modules register can name any project: keep only the ones listed.
      const ids = new Set(proyectos.map((proyecto) => proyecto.id));
      return accionesPropuestas({ projectId, hoy, proyectos }).filter((accion) => ids.has(accion.proyecto.id) || !isTestProjectName(accion.proyecto.nombre));
    },
    [proyectosApi.data, proyectos, projectId, hoy, snapshots, version], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const portada = useMemo(() => armarPortada(acciones, estado, hoy, { ...filtros, projectId: projectId ?? filtros.projectId }), [acciones, estado, hoy, filtros, projectId]);
  const eventos = useMemo(() => eventosDe(snapshots, { ...SIN_FILTRO, projectId: projectId ?? '' }, null), [snapshots, projectId]);
  const venideros = useMemo(() => loQueViene(eventos, estado.agenda.filter((item) => (projectId === undefined ? !isTestProjectName(item.proyecto.nombre) : item.proyecto.id === projectId)), hoy), [eventos, estado.agenda, hoy, projectId]);

  const almacen = getAlmacenSubgerente();
  return {
    cargando: proyectosApi.isLoading,
    hoy,
    proyectos,
    acciones,
    portada,
    estado,
    eventos,
    venideros,
    aprobar: useCallback((accion, edicion) => ejecutarAccion(accion, almacen, dependencias, todayDay(), 'aprobada', edicion), [almacen, dependencias]),
    posponer: useCallback((accion) => almacen.update((actual) => posponer(actual, accion.id, todayDay())), [almacen]),
    quitarPosposicion: useCallback((accion) => almacen.update((actual) => quitarPospuesta(actual, accion.id)), [almacen]),
    descartar: useCallback((accion) => almacen.update((actual) => descartar(actual, accion.id, new Date())), [almacen]),
    deshacer: useCallback((hecha) => deshacerHecha(hecha, almacen, dependencias), [almacen, dependencias]),
    marcarVistas: useCallback(() => almacen.update((actual) => marcarVistas(actual, acciones.filter((accion) => accion.prioridad === 1).map((accion) => accion.id), new Date())), [almacen, acciones]),
  };
}
