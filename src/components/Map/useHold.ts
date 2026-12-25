import { useEffect, useRef, useState } from 'react';
import type { Map as MapLibre, MapMouseEvent } from 'maplibre-gl';
import { claim, isClaimed } from './mapLayers';

/** Street level: what the map comes to when it is taken to a point, a few streets round it. */
export const STREET_ZOOM = 15;
/** How near the reader's dot a tap is on it: half the 44 px the app gives every control. */
const REACH_PX = 22;

type LngLat = [number, number];

/**
 * `view`: the map as it was framed, moved only to keep the reader's dot in sight. `held`: the dot
 * in the middle at every fix. `free`: a hand moved the map, and it stays where the hand left it.
 */
type HoldMode = 'view' | 'held' | 'free';

export interface Hold {
  held: boolean;
  /** The same, as it is now and not at the last render. */
  mode(): HoldMode;
  set(mode: HoldMode): void;
  /** Goes to the reader, close enough to see the street, and stays on them. */
  take(at?: LngLat | null): void;
  /** A fix, or null once there is none. True when keeping the dot in sight is left to the caller. */
  moved(at: LngLat | null): boolean;
  /** The centre to keep through a turn of the map, which cuts short any move under way. */
  centre(): { center?: LngLat };
}

/**
 * A trip's map held on the reader. A tap on their dot takes hold, as the map's button does; a
 * drag, an arrow key or a tap elsewhere lets go, because a map centred again every second could
 * not be moved. A stop, a name or a pin under the dot takes the tap first.
 */
export function useHold(map: MapLibre | null): Hold {
  const [held, setHeld] = useState(false);
  const now = useRef<{ map: MapLibre | null; mode: HoldMode; at: LngLat | null }>({ map, mode: 'view', at: null });
  now.current.map = map;

  // Made once: the watch's callbacks and the map's outlive any one render.
  const [actions] = useState(() => {
    const set = (mode: HoldMode) => {
      now.current.mode = mode;
      setHeld(mode === 'held');
    };
    return {
      set,
      mode: () => now.current.mode,
      take(at: LngLat | null = now.current.at) {
        now.current.at = at;
        set('held');
        const { map } = now.current;
        if (map && at) map.easeTo({ center: at, zoom: Math.max(map.getZoom(), STREET_ZOOM) });
      },
      moved(at: LngLat | null) {
        now.current.at = at;
        const { map, mode } = now.current;
        // Stepped, not glided, as the dot is (DRAW.me.slideAfter). Not under two fingers: the next fix is a second away.
        if (map && at && mode === 'held' && !map.isZooming() && !map.isRotating()) map.jumpTo({ center: at });
        return mode === 'view';
      },
      centre: () => (now.current.mode === 'held' && now.current.at ? { center: now.current.at } : {}),
    };
  });

  useEffect(() => {
    if (!map) return;
    const letGo = () => {
      if (now.current.at) actions.set('free');
    };
    const onMoveStart = (e: { originalEvent?: Event }) => {
      if (e.originalEvent instanceof KeyboardEvent) letGo();
    };
    // A turn later, once whatever is under the finger has claimed the tap or not; claimed here, the
    // map's own pan to the spot (useMapLibre) stands aside.
    const onClick = (e: MapMouseEvent) => {
      window.setTimeout(() => {
        const { at } = now.current;
        const dot = at && map.project(at);
        if (isClaimed(e) || !dot || Math.hypot(dot.x - e.point.x, dot.y - e.point.y) > REACH_PX) return letGo();
        claim(e);
        actions.take();
      }, 0);
    };
    map.on('dragstart', letGo);
    map.on('movestart', onMoveStart);
    map.on('click', onClick);
    return () => {
      map.off('dragstart', letGo);
      map.off('movestart', onMoveStart);
      map.off('click', onClick);
    };
  }, [map]);

  return { held, ...actions };
}
