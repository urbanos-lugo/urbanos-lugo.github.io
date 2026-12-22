import { useState, type ReactNode } from 'react';
import { SearchBar, type SearchBarProps } from './SearchBar';
import { BottomNav, type BottomNavProps } from './BottomNav';
import { MoreSheet, type MoreSheetProps } from './MoreSheet';

interface AppBarsProps {
  search: Omit<SearchBarProps, 'open' | 'onOpen'>;
  tabs: Omit<BottomNavProps, 'hidden' | 'onMore' | 'moreOpen'>;
  more: Omit<MoreSheetProps, 'onClose'>;
  /** The screen between them. */
  children: ReactNode;
}

/**
 * The search, the tabs and «Máis», around the screen, and which of them is open. Held here and not
 * in the app, so opening one does not draw the screen under it again, inside the tap that opened it.
 */
export function AppBars({ search, tabs, more, children }: AppBarsProps) {
  /** The search's rows are open: on a phone the tabs make way for the keyboard. */
  const [searching, setSearching] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  return (
    <>
      <SearchBar {...search} open={searching} onOpen={setSearching} />
      {children}
      <BottomNav {...tabs} hidden={searching} onMore={() => setMoreOpen(true)} moreOpen={moreOpen} />
      {moreOpen && <MoreSheet {...more} onClose={() => setMoreOpen(false)} />}
    </>
  );
}
