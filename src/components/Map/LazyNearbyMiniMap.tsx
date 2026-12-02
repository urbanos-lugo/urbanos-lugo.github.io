import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { useSeen } from '../../hooks/useSeen';
import type { NearbyMiniMapProps } from './NearbyMiniMap';

/**
 * The mini map, and nothing of it until it is on screen. `lazy()` alone defers the chunk
 * until the component renders, and below lg the board stays mounted behind `hidden` — so
 * the map (Leaflet then) was being built inside `display: none` on every cold start (255 KB, 700 ms of
 * blocked main thread).
 */
const NearbyMiniMap = lazy(() => import('./NearbyMiniMap').then((m) => ({ default: m.NearbyMiniMap })));

/** The map's own height, so nothing moves when it arrives. */
const Placeholder = () => <div className="h-map-card w-full bg-surface" />;

/** Framed here, the control corner and the hairline; the space above it is the caller's. */
export function LazyNearbyMiniMap({ className, defer = false, ...props }: NearbyMiniMapProps & { className: string; defer?: boolean }) {
  const holder = useRef<HTMLDivElement>(null);
  const seen = useSeen(holder);
  const [ready, setReady] = useState(!defer);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (!defer) setReady(true);
  }, [defer]);

  useEffect(() => {
    if (ready) return;
    const wake = () => setReady(true);
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
    for (const ev of events) window.addEventListener(ev, wake, { passive: true, once: true });
    document.addEventListener('scroll', wake, { capture: true, passive: true, once: true });
    return () => {
      for (const ev of events) window.removeEventListener(ev, wake);
      document.removeEventListener('scroll', wake, { capture: true });
    };
  }, [ready]);

  useEffect(() => {
    if (!seen || !ready || mounted) return;
    let timer = 0;
    const raf = requestAnimationFrame(() => {
      timer = window.setTimeout(() => setMounted(true), 0);
    });
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [seen, ready, mounted]);

  return (
    <div ref={holder} className={`overflow-hidden rounded-control border border-edge ${className}`}>
      {mounted ? (
        <Suspense fallback={<Placeholder />}>
          <NearbyMiniMap {...props} />
        </Suspense>
      ) : (
        <Placeholder />
      )}
    </div>
  );
}
