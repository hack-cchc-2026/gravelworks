import { createContext, useContext } from 'react';
import { useCompactBar } from '../app/useMediaQuery';

/** The two slots of the head. They are DOM nodes owned by the layout; the tabs fill them through portals. */
export type Slots = {
  actions: HTMLElement | null;
  note: HTMLElement | null;
  /** The actions do not fit beside the name on this width: they go in the ⋮, as on a phone. */
  inMenu: boolean;
};

export const SlotsContext = createContext<Slots>({ actions: null, note: null, inMenu: false });

/**
 * Whether the actions of the tab are in the ⋮: on a phone, or on a wider screen where the buttons would take the room of
 * the name. What a tab keeps out of the ⋮ because it must stay in sight (the currency) goes in its body when this is true.
 */
export function useActionsCollapsed(): boolean {
  const { inMenu } = useContext(SlotsContext);
  return useCompactBar() || inMenu;
}
