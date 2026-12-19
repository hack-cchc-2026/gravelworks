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
  const slot = useContext(PageActionsSlot);
  if (slot === undefined) return <>{children}</>;
  if (slot === null) return null;
  return createPortal(children, slot);
}
