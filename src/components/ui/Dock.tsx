import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** The slot in the phone's row above the tabs, beside the search (SearchBar renders it). */
export const DockContext = createContext<HTMLElement | null>(null);

/**
 * A screen's own controls in the row above the tabs, on a phone: the board's view toggle and
 * its actions, the lines' filter, the map's layers. Drawn there from inside the screen, so they
 * keep its state; only while the screen is on show, since the tabs stay mounted behind `hidden`.
 * Nothing from lg up: the slot is not drawn there, and each screen keeps its controls in place.
 */
export function Dock({ shown, children }: { shown: boolean; children: ReactNode }) {
  const slot = useContext(DockContext);
  return shown && slot ? createPortal(children, slot) : null;
}
