import { useEffect } from 'react';

/** Less than this between the window and what is visible is the browser's own bars moving, not a keyboard. */
const KEYBOARD_MIN_PX = 120;

/**
 * The phone's search sits at the foot of the screen, where the keyboard comes up. Chromium shrinks
 * the page for it (`interactive-widget=resizes-content`, which the head script adds there only:
 * security/themeInit.ts) and the shell, pinned to the screen's edges, shrinks with it. Safari,
 * and any browser that lays the keyboard over the page, leaves only the visual viewport, so the
 * shell is fitted to it while the keyboard is up (`.keyboard-over` in index.css). A pinch zoom also shrinks the
 * visual viewport, and is left alone: its scale is not 1.
 */
export function useKeyboardFit() {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    const fit = () => {
      const over = vv.scale === 1 && window.innerHeight - vv.height > KEYBOARD_MIN_PX;
      root.classList.toggle('keyboard-over', over);
      if (!over) return;
      root.style.setProperty('--shell-top', `${vv.offsetTop}px`);
      root.style.setProperty('--shell-height', `${vv.height}px`);
    };
    fit();
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    return () => {
      vv.removeEventListener('resize', fit);
      vv.removeEventListener('scroll', fit);
    };
  }, []);
}
