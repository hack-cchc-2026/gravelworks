import { useEffect, useState } from 'react';
import { DEFAULT_TOOL, useToolStore } from './toolStore';
import { keysBelongElsewhere } from './tools/keys';

function matches(target: EventTarget | null, selector: string): boolean {
  return target instanceof Element && target.closest(selector) !== null;
}

/** The person is typing or choosing a value: the keys belong to the field. */
function isField(target: EventTarget | null): boolean {
  return matches(target, 'input, textarea, select, [contenteditable=""], [contenteditable="true"]');
}

/** Controls that the space bar activates by itself, custom widgets (anything in the tab order) included. */
function usesSpace(target: EventTarget | null): boolean {
  return matches(target, 'button, a[href], summary, [role="button"], [tabindex]:not([tabindex="-1"])');
}

/**
 * Keyboard of the plan viewer: Escape returns to the select tool and the space bar,
 * while held, turns dragging into panning. Nothing acts while the focus is in a field.
 *
 * FE-07 may revisit the space bar: with measuring tools it could instead switch
 * between select and the last tool used.
 */
export function useViewerKeys(): { spaceHeld: boolean } {
  const [spaceHeld, setSpaceHeld] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isField(event.target) || keysBelongElsewhere(event.target)) return;
      if (event.key === 'Escape') {
        useToolStore.getState().setTool(DEFAULT_TOOL);
        return;
      }
      if (event.code !== 'Space' || event.ctrlKey || event.metaKey || event.altKey) return;
      if (usesSpace(event.target)) return;
      event.preventDefault(); // the space bar would scroll the page
      if (!event.repeat) setSpaceHeld(true);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') setSpaceHeld(false);
    };
    const release = () => setSpaceHeld(false);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', release);
    };
  }, []);

  return { spaceHeld };
}
