import { useEffect, useState } from 'react';
import { useProjects } from '../api/queries';
import { todayDay } from '../resumen/days';
import { rowFigures } from '../resumen/rowFigures';
import { buildRows, type PortfolioRow } from './portfolio';
import { useCartera } from './store';

/**
 * The projects with what the team chose and what is counted about them. Everything but the list of projects comes from
 * the browser, read again when another tab or another screen saved something and when the window comes back.
 */
export function useCarteraRows() {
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
  // `version` only forces a new read of the saved modules.
  void version;
  const rows: PortfolioRow[] = projects.data ? buildRows(projects.data, cartera, (projectId) => rowFigures(projectId, today)) : [];
  return { projects, cartera, rows, today, refresh: () => setVersion((value) => value + 1) };
}
