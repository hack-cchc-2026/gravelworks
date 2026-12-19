import { useCallback, useSyncExternalStore } from 'react';

/**
 * Below this width the top bar goes compact: the search folds into an icon, «Preguntar» keeps
 * only its icon and the brand only its mark. The same number is written in app/shell.css and
 * search/search.css, and listed with the other breakpoints in styles/tokens.css.
 */
export const COMPACT_BAR_QUERY = '(width < 720px)';

/** Whether `query` matches now, following its changes. False where there is no matchMedia (jsdom). */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (typeof window.matchMedia !== 'function') return () => {};
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    [query],
  );
  const matches = () => typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
  return useSyncExternalStore(subscribe, matches, () => false);
}

/** The top bar is in its compact, phone layout. */
export function useCompactBar(): boolean {
  return useMediaQuery(COMPACT_BAR_QUERY);
}
