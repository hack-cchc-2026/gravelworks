import { useEffect, useMemo, useState } from 'react';
import { getCotizacionesStore } from '../cotizaciones/store';
import { getEntregablesStore } from '../entregables/store';
import { getGestionStore } from '../gestion/store';
import { leerSnapshot } from './fuentes';
import type { ProjectRef, Snapshot } from './types';

/**
 * What every project holds in Gestión, Entregables and Cotizaciones, read again when any of them saves (here or in
 * another tab) and when the window comes back. The snapshots are rebuilt only then, so a render does not read them twice.
 */
export function useSnapshots(projects: readonly ProjectRef[] | undefined): Snapshot[] {
  const [version, setVersion] = useState(0);
  const ids = projects?.map((project) => project.id).join('|') ?? '';
  useEffect(() => {
    const bump = () => setVersion((value) => value + 1);
    const stops = ids === '' ? [] : ids.split('|').flatMap((id) => [getGestionStore().subscribe(id, bump), getEntregablesStore().subscribe(id, bump), getCotizacionesStore().subscribe(id, bump)]);
    window.addEventListener('focus', bump);
    return () => {
      stops.forEach((stop) => stop());
      window.removeEventListener('focus', bump);
    };
  }, [ids]);
  // `version` only forces a new read of the saved modules.
  return useMemo(() => (projects ?? []).map((project) => leerSnapshot(project)), [projects, version]); // eslint-disable-line react-hooks/exhaustive-deps
}
