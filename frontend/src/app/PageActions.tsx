import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Where a section layout puts the actions of the view below it. `undefined`: no layout around, the actions render in
 * place. `null`: the layout has not mounted its slot yet.
 */
export const PageActionsSlot = createContext<HTMLElement | null | undefined>(undefined);

/**
 * The actions of a view («Nuevo proyecto», «Agregar por código»), shown in the head of its section layout. The head,
 * the title and the tabs stay mounted while the user moves between views; only these buttons change.
 */
export function PageActions({ children }: { children: ReactNode }) {
  return <InSlot slot={useContext(PageActionsSlot)}>{children}</InSlot>;
}

/** Where a section layout puts the filters of the view below it: the right end of the row of its tabs. */
export const PageFiltersSlot = createContext<HTMLElement | null | undefined>(undefined);

/** The filters of a view, in the row of the tabs of its section layout, so they take no row of their own. */
export function PageFilters({ children }: { children: ReactNode }) {
  return <InSlot slot={useContext(PageFiltersSlot)}>{children}</InSlot>;
}

function InSlot({ slot, children }: { slot: HTMLElement | null | undefined; children: ReactNode }) {
  if (slot === undefined) return <>{children}</>;
  if (slot === null) return null;
  return createPortal(children, slot);
}
