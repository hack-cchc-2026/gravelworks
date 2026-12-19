import { useEffect, useState } from 'react';
import { useProjects } from '../api/queries';
import { useCartera } from '../cartera/store';
import { todayDay } from '../gestion/dates';
import { gestionSource } from '../resumen/sources/gestion';
import { avanceDelEstudio } from './avance';
import { esEjemplo } from './ejemplo';
import { buildFilas, type FilaEstudio } from './estudios';
import { getEstudioStore } from './store';

/**
 * The studies of the team: every project with its type, its state and its progress. What the browser keeps is read
 * again when another tab or another screen saved something and when the window comes back.
 */
export function useFilasEstudios() {
  const projects = useProjects();
  const cartera = useCartera();
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const bump = () => setVersion((value) => value + 1);
    window.addEventListener('storage', bump);
    window.addEventListener('focus', bump);
    return () => {
      window.removeEventListener('storage', bump);
      window.removeEventListener('focus', bump);
    };
  }, []);
  const today = todayDay();
  // `version` only forces a new read of what the browser keeps.
  void version;
  const filas: FilaEstudio[] = projects.data
    ? buildFilas(projects.data, cartera, today, {
        estudioOf: (projectId) => getEstudioStore().get(projectId),
        cierreGestionOf: (projectId) => gestionSource.read(projectId)?.fechas.cierre ?? null,
        avanceOf: avanceDelEstudio,
        esEjemplo,
      })
    : [];
  return { projects, filas, today };
}
