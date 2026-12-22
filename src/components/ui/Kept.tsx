import { memo, type ReactNode } from 'react';

/**
 * A tab's screen, kept mounted behind `hidden` once opened, so it is as it was left, and not drawn
 * again while nobody sees it: every state of the app above it (the search opened, a star, the
 * minute's clock) redrew all the tabs ever opened, inside the tap that changed it. It is drawn once
 * as it goes, to be told it is hidden, and as it comes back, with whatever changed meanwhile. Its
 * own state, its timers and the language still reach it. `live` is what it needs even hidden.
 */
export const Kept = memo(
  ({ shown, children }: { shown: boolean; live?: unknown; children: ReactNode }) => <div className={shown ? 'contents' : 'hidden'}>{children}</div>,
  (was, is) => !was.shown && !is.shown && was.live === is.live,
);
