import { useSyncExternalStore } from 'react';

/** Two panes side by side from lg up, followed as the window changes: below it Ruta and the ride are a sheet over a map. */
const WIDE = '(width >= 64rem)';
const onWideChange = (changed: () => void) => {
  const media = window.matchMedia(WIDE);
  media.addEventListener('change', changed);
  return () => media.removeEventListener('change', changed);
};

export const useWide = (): boolean => useSyncExternalStore(onWideChange, () => window.matchMedia(WIDE).matches, () => false);
