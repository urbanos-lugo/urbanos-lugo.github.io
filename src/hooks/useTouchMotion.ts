import { useEffect } from 'react';

/** «arrive» and «swap» (index.css), the lengths an animation made here has to be told. */
const BOUNCE_MS = 240;
const PRESS_MS = 160;
const EASE = 'cubic-bezier(0.2, 0.7, 0.2, 1)';
/** How much a list stretches at its end: for each px per ms it came at, at most, and the least worth drawing. */
const STRETCH = 0.01;
const MOST = 0.02;
const LEAST = 0.004;
/** What a press takes off a control's width, whatever its size: an icon and a whole row sink the same. */
const PRESS_PX = 6;
/** A scroll this long after the finger or the wheel is the page's own, and ends without a bounce. A busy page answered a wheel 233 ms late. */
const HAND_MS = 500;

/**
 * The two small answers every screen gives a hand, from one place: a list that comes fast to its
 * end stretches a little against it and settles, and what is pressed sinks and comes back. Neither under
 * `prefers-reduced-motion`, which the rule in index.css cannot say to an animation made here.
 */
export function useTouchMotion(): void {
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    // Safari, on a phone and on a computer, stretches every list past its end by itself.
    const stretches = CSS.supports('font', '-apple-system-body');
    let handAt = -Infinity;
    let last = { el: null as Element | null, top: 0, at: 0, speed: 0 };

    const onHand = (e: Event) => {
      handAt = e.timeStamp;
    };
    const onScroll = ({ target: el, timeStamp: at }: Event) => {
      if (!(el instanceof HTMLElement)) return;
      const top = el.scrollTop;
      // A list not scrolled yet starts at its top: a hard wheel takes a short one to its end in one step.
      const was = last.el === el ? last : { top: 0, at, speed: 0 };
      const moved = top - was.top;
      const since = at - was.at;
      // The fastest of the last moments: a wheel's glide, and a list cut short by its end, arrive slow.
      // After a rest, the first step took a frame or so, not the rest.
      const speed = Math.max(Math.abs(moved) / Math.min(Math.max(since, 8), 50), was.speed * 0.5 ** (since / 60));
      last = { el, top, at, speed };
      // The glide after a flick is the hand's too, for as long as it runs.
      if (at - handAt > HAND_MS) return;
      handAt = at;

      const end = el.scrollHeight - el.clientHeight;
      const atEnd = moved > 0 && top >= end - 1;
      const stretch = Math.min(MOST, speed * STRETCH);
      if (!(atEnd || (moved < 0 && top <= 0)) || stretch < LEAST || stretches || reduced.matches) return;
      // What moves holds a `fixed` sheet opened from inside it, and would take it along.
      const modal = document.querySelector('[aria-modal=true]');
      if (modal && !modal.contains(el)) return;
      last.speed = 0;
      // Stretched from the end it met, which stays put, as Android does. Moved whole instead, the list
      // grew or shrank by as much, and the scroll went after it: Firefox took back most of the bounce,
      // or left the list 3 px short of its end.
      const edge = el.getBoundingClientRect()[atEnd ? 'bottom' : 'top'];
      for (const child of el.children) {
        // A tab's screen is wrapped in a box that is not drawn (ui/Kept).
        const parts = getComputedStyle(child).display === 'contents' ? child.children : [child];
        for (const part of parts) {
          const { top: from, height } = part.getBoundingClientRect();
          const hold = (from + height / 2 - edge) * stretch;
          part.animate({ transform: ['none', `translateY(${hold}px) scaleY(${1 + stretch})`, 'none'], offset: [0, 0.35, 1] }, { duration: BOUNCE_MS, easing: EASE });
        }
      }
    };
    // On the click, not on the way down: shrunk under the finger, a tap on the edge would land outside.
    const onClick = (e: MouseEvent) => {
      const el = e.target instanceof Element && e.target.closest<HTMLElement>('button, a[href], summary, [role=option]');
      // A map's pins are placed by their transform, which a scale would multiply.
      if (!el || reduced.matches || getComputedStyle(el).transform !== 'none') return;
      el.animate({ scale: [1 - PRESS_PX / Math.max(el.offsetWidth, PRESS_PX * 10), 1] }, { duration: PRESS_MS, easing: EASE });
    };

    const quiet = { capture: true, passive: true };
    document.addEventListener('wheel', onHand, quiet);
    document.addEventListener('touchmove', onHand, quiet);
    document.addEventListener('scroll', onScroll, quiet);
    document.addEventListener('click', onClick, quiet);
    return () => {
      document.removeEventListener('wheel', onHand, quiet);
      document.removeEventListener('touchmove', onHand, quiet);
      document.removeEventListener('scroll', onScroll, quiet);
      document.removeEventListener('click', onClick, quiet);
    };
  }, []);
}
