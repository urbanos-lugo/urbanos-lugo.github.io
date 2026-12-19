import type { ReactNode } from 'react';
import { useDialog } from '../../hooks/useDialog';
import { Scrim } from './controls';

/**
 * The saved stops and lines, over a scrim, on the dialogs' layer, with the keyboard kept inside.
 * On a phone a sheet from the bottom, rising from the star in the search above the tabs, as every
 * sheet there does (ui/Sheet); on a computer a panel from the right, which keeps a strip of page
 * to its left.
 */
export function Drawer({ open, onClose, label, closeLabel, children }: { open: boolean; onClose: () => void; label: string; closeLabel: string; children: ReactNode }) {
  const dialogRef = useDialog(open, onClose);
  if (!open) return null;

  return (
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={label} className="fixed inset-0 z-dialog overflow-hidden">
      <Scrim label={closeLabel} onClose={onClose} className="absolute" />
      {/* The strip of page to the left stops growing with the type, and the panel may be
          narrower than its content wants: at 200% text it was 80 px wider than the screen
          and hid its own close button. */}
      <div className="fixed inset-x-0 bottom-0 flex max-h-sheet-max lg:inset-y-0 lg:left-auto lg:max-h-none lg:max-w-full lg:pl-cap-10">
        <div className="@container anim-drawer flex w-screen min-w-0 flex-col overflow-hidden rounded-t-sheet border-t border-edge bg-bg pb-sheet-foot shadow-overlay lg:max-w-drawer lg:rounded-none lg:border-l lg:border-t-0 lg:pb-0">{children}</div>
      </div>
    </div>
  );
}
