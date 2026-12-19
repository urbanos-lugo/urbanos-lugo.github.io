import { useLayoutEffect, type MouseEvent, type ReactNode } from 'react';
import { ChevronDown, type LucideIcon } from 'lucide-react';
import { CloseButton, Scrim } from './controls';
import { useDialog } from '../../hooks/useDialog';

/**
 * A sheet from the bottom, the one the app has: its title, the line under it that says what it
 * is, and the chevron that puts it away; Escape and the back gesture put it away too (useDialog),
 * so nobody has to drag it (2.5.7). Two places for it:
 * - in the map's card (the default): what a tap on the map opens, a stop or a line, with the map
 *   still behind it; a sheet on a phone and a panel over the map on a desktop. A line tapped
 *   opened a popup instead, which in the centre listed eleven lines over 578 px and ran under
 *   the search bar.
 * - `modal`, over the whole screen and a scrim, on the dialogs' layer: what a button in the
 *   phone's row above the tabs opens (the app's «Máis», a board's or a line's actions, the
 *   lines' filter), rising from where it was asked for.
 */
export function Sheet({
  label,
  title,
  hint,
  closeLabel,
  onClose,
  onHeight,
  modal = false,
  children,
}: {
  /** The dialog's name, for a screen reader. */
  label: string;
  title: ReactNode;
  hint?: ReactNode;
  closeLabel: string;
  onClose: () => void;
  /** Its height once drawn, so the map can keep what was tapped in sight above it. */
  onHeight?: (px: number) => void;
  modal?: boolean;
  children: ReactNode;
}) {
  const dialogRef = useDialog(true, onClose);
  useLayoutEffect(() => {
    if (dialogRef.current) onHeight?.(dialogRef.current.offsetHeight);
    // Measured once, as it opens: what was tapped is moved into sight then, not chased afterwards.
  }, []);

  const sheet = (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      className={`anim-sheet-up inset-x-0 bottom-0 overflow-y-auto rounded-t-sheet border-t border-edge bg-bg shadow-overlay ${modal ? 'fixed z-dialog max-h-sheet-max pb-sheet-foot' : 'absolute z-map-sheet max-h-stop-sheet-max'}`}
    >
      <div className="flex items-start justify-between gap-2 px-3.5 pt-3">
        <div className="min-w-0">
          <h2 className="break-words text-body font-bold text-ink">{title}</h2>
          {hint && <p className="text-label text-ink-3">{hint}</p>}
        </div>
        <CloseButton label={closeLabel} onClick={onClose} icon={ChevronDown} className="-mr-1" />
      </div>
      {children}
    </div>
  );
  if (!modal) return sheet;
  return (
    <>
      <Scrim label={closeLabel} onClose={onClose} className="fixed z-dialog" />
      {sheet}
    </>
  );
}

/**
 * One thing to do in a modal sheet: an icon, the whole label in words, the full width. `on` makes
 * it a switch said with aria-pressed (saved, the alarm set), its icon filled and warm; `href`
 * makes it a link (a screen of the app), with `onClick` keeping it in the app.
 */
export function SheetItem({
  icon: Icon,
  label,
  name,
  on,
  onClick,
  href,
  iconClassName = '',
  children,
}: {
  icon: LucideIcon;
  label: string;
  /** The name for a screen reader, where the row also shows a count. */
  name?: string;
  on?: boolean;
  // A method, so a link's own handler (tabLink's, typed for an anchor) fits it.
  onClick(event: MouseEvent<HTMLElement>): void;
  href?: string;
  iconClassName?: string;
  /** After the label: a count, a chevron. */
  children?: ReactNode;
}) {
  const inner = (
    <>
      <Icon className={`h-5 w-5 shrink-0 ${on ? 'stroke-filled text-warn-ink' : 'text-ink-2'} ${iconClassName}`} fill={on ? 'currentColor' : 'none'} aria-hidden="true" />
      <span className="min-w-0 flex-1 break-words">{label}</span>
      {children}
    </>
  );
  const className = `flex min-h-14 w-full items-center gap-4 rounded-card px-cap-3 py-2 text-left text-body font-semibold ${on ? 'text-warn-ink' : 'text-ink'}`;
  return href ? (
    <a href={href} onClick={onClick} aria-label={name} className={className}>
      {inner}
    </a>
  ) : (
    <button type="button" onClick={onClick} aria-pressed={on} aria-label={name} className={className}>
      {inner}
    </button>
  );
}
