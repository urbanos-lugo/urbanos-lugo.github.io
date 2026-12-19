import { createContext, useContext, type ReactNode, type Ref } from 'react';
import type { LucideIcon } from 'lucide-react';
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

/**
 * A round button in the row above the tabs, the capsule's own look: an icon alone (the search's
 * 🔍, a screen's ⋯), or an icon and a word (the lines' filter, the map's layers). `expanded` makes
 * it the opener of a sheet, said with aria-haspopup and aria-expanded. The name holds the words.
 * children follow the words: the map's picked lines, as their badges.
 */
export function DockButton({ icon: Icon, label, text, expanded, onClick, buttonRef, children }: { icon: LucideIcon; label: string; text?: string; expanded?: boolean; onClick: () => void; buttonRef?: Ref<HTMLButtonElement>; children?: ReactNode }) {
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onClick}
      aria-label={label}
      title={text ? undefined : label}
      aria-haspopup={expanded === undefined ? undefined : 'dialog'}
      aria-expanded={expanded}
      className={`capsule shrink-0 justify-center gap-2 ${text ? 'px-4 text-label font-bold text-ink' : 'w-bar-field text-ink-2'}`}
    >
      <Icon className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
      {text}
      {children}
    </button>
  );
}
