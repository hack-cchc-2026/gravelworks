import { useEffect, useSyncExternalStore } from 'react';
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

function leave() {
  enteredByEditor = false;
  document.exitFullscreen().catch((error: unknown) => console.error('exitFullscreen failed', error));
}

/**
 * Full screen of the page, or back. The whole document goes full screen: only the browser's bars
 * go away, so the app's top bar («Preguntar», search, help) and the toasts and popovers
 * portalled to body stay visible.
 */
export function toggleFullscreen() {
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
}

function subscribe(onChange: () => void) {
  document.addEventListener('fullscreenchange', onChange);
  return () => document.removeEventListener('fullscreenchange', onChange);
}

/** Whether the page is full screen. It follows the browser, so Esc (the browser's) keeps it in step. */
export function useFullscreenActive(): boolean {
  return useSyncExternalStore(subscribe, () => document.fullscreenElement != null);
}

/**
 * For the editor screen, mounted while the image loads or after it failed too. The key F toggles
 * full screen, unless the keys belong to a field, a dialog or a panel, or come with Ctrl, Cmd or
 * Alt (Ctrl+F is the browser's search). Leaving the screen (unmount) leaves full screen, but only
 * when the editor put the page there; changing sheets keeps it, since the screen stays mounted.
 * Nothing here handles Esc.
 */
export function useEditorFullscreen() {
  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) enteredByEditor = false;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'f' || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.repeat || event.defaultPrevented || keysBelongElsewhere(event.target)) return;
      if (!fullscreenAvailable()) return;
      event.preventDefault();
      toggleFullscreen();
    };
    document.addEventListener('fullscreenchange', onChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      window.removeEventListener('keydown', onKeyDown);
      if (enteredByEditor && document.fullscreenElement === document.documentElement) leave();
    };
  }, []);
}
