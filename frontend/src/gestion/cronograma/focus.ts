import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import './focus.css';

/** How long the row that was reached from the cronograma stays highlighted. */
const FLASH_MS = 2200;

/** Takes the screen to the element that carries `[attr="id"]`, gives it the focus and highlights it for a moment. */
export function enfocarFila(attr: string, id: string): boolean {
  const found = document.querySelector<HTMLElement>(`[${attr}="${id.replace(/["\\]/g, '\\$&')}"]`);
  if (found === null) return false;
  if (typeof found.scrollIntoView === 'function') found.scrollIntoView({ block: 'center', behavior: 'smooth' });
  found.setAttribute('tabindex', '-1');
  found.focus({ preventScroll: true });
  found.classList.add('gw-crono-flash');
  window.setTimeout(() => found.classList.remove('gw-crono-flash'), FLASH_MS);
  return true;
}

/**
 * Once the rows are there, goes to the one named by `?<param>=<id>` in the address: how the cronograma takes someone to a
 * deliverable. `ready` changes when the rows appear (for example the number of items), so a row that loads late is found.
 */
export function useEnfocarDesdeUrl(param: string, attr: string, ready: unknown): void {
  const [params] = useSearchParams();
  const id = params.get(param);
  const done = useRef<string | null>(null);
  useEffect(() => {
    if (id === null || done.current === id) return;
    if (enfocarFila(attr, id)) done.current = id;
  }, [id, attr, ready]);
}
