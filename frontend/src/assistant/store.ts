import { create } from 'zustand';

/** Whether the assistant column of the editor is open. Shared by the header button and the panel. */
type AssistantUiState = {
  isOpen: boolean;
  open: () => void;
  close: () => void;
  toggle: () => void;
};

export const useAssistantStore = create<AssistantUiState>()((set) => ({
  isOpen: false,
  open: () => set({ isOpen: true }),
  close: () => set({ isOpen: false }),
  toggle: () => set((state) => ({ isOpen: !state.isOpen })),
}));

/** Ids shared by the header button and the panel, for `aria-controls` and for giving focus back. */
export const ASSISTANT_PANEL_ID = 'gw-assistant-panel';
export const ASSISTANT_BUTTON_ID = 'gw-assistant-button';

/** For tests: closed. */
export function resetAssistantStore(): void {
  useAssistantStore.setState({ isOpen: false });
}
