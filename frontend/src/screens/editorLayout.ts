import { useEffect } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/**
 * Layout of the editor frame that the person chooses: whether the conditions panel
 * is hidden. Remembered for the browser session, across sheets and reloads.
 */
type EditorLayoutState = {
  sideHidden: boolean;
  toggleSide: () => void;
};

export const EDITOR_LAYOUT_KEY = 'gw-editor-layout';

export const useEditorLayoutStore = create<EditorLayoutState>()(
  persist(
    (set) => ({
      sideHidden: false,
      toggleSide: () => set((state) => ({ sideHidden: !state.sideHidden })),
    }),
    {
      name: EDITOR_LAYOUT_KEY,
      storage: createJSONStorage(() => sessionStorage),
      partialize: (state) => ({ sideHidden: state.sideHidden }),
    },
  ),
);

/** For tests: panel visible and nothing remembered. */
export function resetEditorLayoutStore(): void {
  useEditorLayoutStore.setState({ sideHidden: false });
  sessionStorage.removeItem(EDITOR_LAYOUT_KEY);
}

/** The person is typing or choosing a value: the keys belong to the field. */
function isField(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]') !== null
  );
}

/**
 * `[` shows or hides the conditions panel, except while typing in a field.
 * Ctrl and Alt are not checked: on Spanish layouts `[` comes with AltGr (Ctrl + Alt on Windows).
 * Meta is: Cmd + [ is the browser's Back on macOS.
 */
export function useSidePanelShortcut(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '[' || event.metaKey || event.defaultPrevented || event.repeat || isField(event.target)) return;
      event.preventDefault();
      useEditorLayoutStore.getState().toggleSide();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
