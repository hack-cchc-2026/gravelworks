import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';

/** Class of the row of the task a link (`?tarea=<id>`) points to. */
export const DESTACADA = 'is-destacada';

/**
 * Brings into view the task that the address points to (`?tarea=<id>`), for example from Entregables, and marks its row.
 * Nothing happens when there is no such task in the list on screen. `ready` is false while the list is not drawn yet.
 */
export function useTareaDestacada(tareaIds: readonly string[], ready = true): void {
  const [params] = useSearchParams();
  const id = params.get('tarea');
  const present = id !== null && tareaIds.includes(id);
  useEffect(() => {
    if (!ready || !present || id === null) return;
    const row = document.querySelector<HTMLElement>(`[data-tarea-id="${CSS.escape(id)}"]`);
    if (!row) return;
    row.classList.add(DESTACADA);
    row.scrollIntoView?.({ block: 'center' });
    return () => row.classList.remove(DESTACADA);
  }, [id, present, ready]);
}
