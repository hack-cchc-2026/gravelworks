import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useApi } from '../api/context';
import { queryKeys } from '../api/queries';
import { getGestionStore } from '../gestion/store';
import type { ProyectoDatos } from './carga';

/**
 * The management of every project of the list, read from the browser and read again when something is saved
 * (here or in another tab) and when the window comes back. With `enabled` false it asks for nothing: the bell of
 * the top bar stays quiet until someone says who they are.
 */
export function useProyectosGestion(enabled = true): { proyectos: ProyectoDatos[]; cargando: boolean; error: unknown } {
  const api = useApi();
  // The same cache entry as the list of projects: no request of its own when that list is already there.
  const projects = useQuery({ queryKey: queryKeys.projects, queryFn: () => api.listProjects(), enabled });
  const [version, setVersion] = useState(0);
  const ids = (projects.data ?? []).map((project) => project.id).join('|');

  useEffect(() => {
    if (!enabled) return;
    const bump = () => setVersion((value) => value + 1);
    const store = getGestionStore();
    const stops = ids === '' ? [] : ids.split('|').map((projectId) => store.subscribe(projectId, bump));
    window.addEventListener('focus', bump);
    return () => {
      stops.forEach((stop) => stop());
      window.removeEventListener('focus', bump);
    };
  }, [enabled, ids]);

  const proyectos = useMemo(() => {
    // `version` only forces a new read of what was saved.
    void version;
    const store = getGestionStore();
    return (projects.data ?? []).map((project): ProyectoDatos => ({ projectId: project.id, nombre: project.name, state: store.get(project.id) }));
  }, [projects.data, version]);

  return { proyectos, cargando: enabled && projects.isPending, error: projects.error };
}
