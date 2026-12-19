import { useCallback, useEffect, useState } from 'react';
import { keysBelongElsewhere } from './tools/keys';

/** The browser lets the page go full screen (not inside some frames, nor on some phones). */
export function fullscreenAvailable(doc: Document = document): boolean {
  return doc.fullscreenEnabled === true && typeof doc.documentElement.requestFullscreen === 'function';
}

/**
 * Full screen of the editor: `toggle` puts the element of `getTarget` full screen, or leaves it;
 * `active` follows the browser, so Esc (which the browser handles itself) keeps it in step.
 * The key F does the same, unless the keys belong to a field, a dialog or a panel, or come with
 * Ctrl, Cmd or Alt (Ctrl+F is the browser's search). Nothing here handles Esc.
 */
export function useFullscreen(getTarget: () => Element | null, enabled: boolean) {
  const [active, setActive] = useState(() => document.fullscreenElement != null);

  useEffect(() => {
    const onChange = () => setActive(document.fullscreenElement != null);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggle = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch((error: unknown) => console.error('exitFullscreen failed', error));
      return;
    }
    getTarget()
      ?.requestFullscreen()
      .catch((error: unknown) => console.error('requestFullscreen failed', error));
  }, [getTarget]);

  useEffect(() => {
    if (!enabled) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'f' || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.repeat || event.defaultPrevented || keysBelongElsewhere(event.target)) return;
      event.preventDefault();
      toggle();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled, toggle]);

  return { active, toggle };
}
