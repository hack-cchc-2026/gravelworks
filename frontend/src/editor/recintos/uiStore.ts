import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/**
 * What the person chose about the rooms in the editor: whether the labels are shown (remembered for
 * the browser session, like the layout of the frame), whether the table is open, and which room the
 * table is pointing at on the plan.
 */
type RoomsUiState = {
  labelsOn: boolean;
  panelOpen: boolean;
  highlightId: string | null;
  toggleLabels: () => void;
  togglePanel: () => void;
  closePanel: () => void;
  /** Points at a room; the same room again clears it. */
  highlight: (id: string | null) => void;
};

export const ROOMS_UI_KEY = 'gw-rooms-ui';

export const useRoomsUi = create<RoomsUiState>()(
  persist(
    (set) => ({
      labelsOn: true,
      panelOpen: false,
      highlightId: null,
      toggleLabels: () => set((state) => ({ labelsOn: !state.labelsOn })),
      togglePanel: () => set((state) => ({ panelOpen: !state.panelOpen, highlightId: state.panelOpen ? null : state.highlightId })),
      closePanel: () => set({ panelOpen: false, highlightId: null }),
      highlight: (id) => set((state) => ({ highlightId: id === state.highlightId ? null : id })),
    }),
    {
      name: ROOMS_UI_KEY,
      storage: createJSONStorage(() => sessionStorage),
      partialize: (state) => ({ labelsOn: state.labelsOn }),
    },
  ),
);

/** For tests: labels on, the table closed and nothing remembered. */
export function resetRoomsUi(): void {
  useRoomsUi.setState({ labelsOn: true, panelOpen: false, highlightId: null });
  sessionStorage.removeItem(ROOMS_UI_KEY);
}
