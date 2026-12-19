import { useCallback, useEffect, useState } from 'react';
import { keysBelongElsewhere } from './tools/keys';

/** The browser lets the page go full screen (not inside some frames, nor on some phones). */
export function fullscreenAvailable(doc: Document = document): boolean {
  return doc.fullscreenEnabled === true && typeof doc.documentElement.requestFullscreen === 'function';
}

/**
 * The editor put the page full screen, so leaving the editor may take it back. Full screen that
 * something else started (a video, the browser's own F11) is not ours to leave.
 */
let enteredByEditor = false;

function ours(): boolean {
  return enteredByEditor && document.fullscreenElement === document.documentElement;
}

function leave() {
  enteredByEditor = false;
  document.exitFullscreen().catch((error: unknown) => console.error('exitFullscreen failed', error));
}

/**
 * Full screen of the page: `toggle` puts the whole document full screen, or leaves it. Only the
 * browser's bars go away: the app's top bar stays («Preguntar», search, help), and toasts and
 * popovers portalled to body stay visible. `active` follows the browser, so Esc (which the
 * browser handles itself) keeps it in step. The key F does the same, unless the keys belong to a
 * field, a dialog or a panel, or come with Ctrl, Cmd or Alt (Ctrl+F is the browser's search).
 * Nothing here handles Esc.
 */
export function useFullscreen(enabled: boolean) {
  const [active, setActive] = useState(() => document.fullscreenElement != null);

  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) enteredByEditor = false;
      setActive(document.fullscreenElement != null);
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggle = useCallback(() => {
    if (document.fullscreenElement) {
      leave();
      return;
    }
    document.documentElement
      .requestFullscreen()
      .then(() => {
        enteredByEditor = true;
      })
      .catch((error: unknown) => console.error('requestFullscreen failed', error));
  }, []);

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

/**
 * For the editor screen: leaving it (unmount) leaves full screen, but only when the editor put
 * the page there. Changing sheets keeps it, since the screen stays mounted.
 */
export function useLeaveFullscreenOnUnmount() {
  useEffect(
    () => () => {
      if (ours()) leave();
    },
    [],
  );
}
