import { useEffect, useRef } from 'react';
import { MapPin } from 'lucide-react';
import type { MapMouseEvent, MapTouchEvent } from 'maplibre-gl';
import { BUS_STOPS, LUGO_CENTER } from '../../data/transitData';
import type { BusStop } from '../../types';
import { useMapLibre } from '../../hooks/useMapLibre';
import { claim, isClaimed } from './mapLayers';
import { MapUnavailable } from './MapUnavailable';
import { StopLayer } from './StopLayer';

/** Street by street: a spot is picked where the doors can be told apart. */
const PICK_ZOOM = 16;
/** The city whole, behind the planner's form. */
const CITY_ZOOM = 12.5;
/** A finger held this long on one spot picks it. */
const LONG_PRESS_MS = 500;
/** A held finger that drifts further than this is a drag, not a press. */
const PRESS_SLOP_PX = 8;

interface PickMapProps {
  picking: boolean;
  region: string;
  onCentre: (lat: number, lng: number) => void;
  /** The map moved by the reader while it rests behind the form: dragged, tapped, held, zoomed or moved by the keys. Picking starts. */
  onWake: () => void;
  /** A stop's dot or name tapped. */
  onStop: (stop: BusStop) => void;
  /** The stop whose card is up, drawn over the rest. */
  selected?: BusStop;
  /** Positioned: the pin is laid over it. */
  className: string;
}

/**
 * Ruta's map: Lugo and its stops behind the form on a phone, and the map a point is picked on,
 * with a pin fixed in the middle and the map moved under it. Moving it at rest is how picking
 * starts (a drag, a tap on the spot, a finger held on it), so the map is never a picture that
 * looks usable and is not. Moved by dragging, by a tap on the spot (useMapLibre, WCAG 2.5.7), and
 * by the arrow keys once the map has the focus, which is MapLibre's own (2.1.1); the zoom bar is
 * the renderer's. `onCentre` hears the point under the pin as picking starts and each time the
 * map comes to rest.
 */
export function PickMap({ picking, region, onCentre, onWake, onStop, selected, className }: PickMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { map, styled, unavailable } = useMapLibre(containerRef, { center: LUGO_CENTER, zoom: CITY_ZOOM, region });
  const tellRef = useRef(onCentre);
  tellRef.current = onCentre;
  const wakeRef = useRef(onWake);
  wakeRef.current = onWake;
  const pickingRef = useRef(picking);
  pickingRef.current = picking;

  // What wakes the map at rest, and a held finger, which picks its spot at rest and while picking.
  useEffect(() => {
    if (!map) return;
    const wake = () => {
      if (!pickingRef.current) wakeRef.current();
    };
    const pickAt = (at: MapMouseEvent['lngLat']) => {
      map.easeTo({ center: at, zoom: Math.max(map.getZoom(), PICK_ZOOM) });
      wake();
    };
    // Only what the reader did: a resize or the zoom after a wake moves it too, with no event of theirs.
    const onMoveStart = (e: { originalEvent?: Event }) => {
      if (e.originalEvent) wake();
    };
    // A tap at rest picks its spot at street level, unless a stop or its name took it (StopLayer
    // claims on the same click, so this waits a turn for it). Claimed here, the map's own pan to
    // the spot (useMapLibre) stands aside for this one, which zooms in as well.
    const onClick = (e: MapMouseEvent) => {
      window.setTimeout(() => {
        if (pickingRef.current || isClaimed(e)) return;
        claim(e);
        pickAt(e.lngLat);
      }, 0);
    };
    let held = 0;
    let from: { x: number; y: number } | null = null;
    const release = () => {
      window.clearTimeout(held);
      from = null;
    };
    const onPress = (e: MapTouchEvent) => {
      release();
      if (e.points.length !== 1) return;
      from = e.point;
      const at = e.lngLat;
      held = window.setTimeout(() => pickAt(at), LONG_PRESS_MS);
    };
    const onDrift = (e: MapTouchEvent) => {
      if (from && Math.hypot(e.point.x - from.x, e.point.y - from.y) > PRESS_SLOP_PX) release();
    };
    // A mouse's right button, and the press Android turns into one.
    const onMenu = (e: MapMouseEvent) => {
      e.preventDefault();
      release();
      pickAt(e.lngLat);
    };
    map.on('movestart', onMoveStart);
    map.on('click', onClick);
    map.on('touchstart', onPress);
    map.on('touchmove', onDrift);
    map.on('touchend', release);
    map.on('touchcancel', release);
    map.on('contextmenu', onMenu);
    return () => {
      release();
      map.off('movestart', onMoveStart);
      map.off('click', onClick);
      map.off('touchstart', onPress);
      map.off('touchmove', onDrift);
      map.off('touchend', release);
      map.off('touchcancel', release);
      map.off('contextmenu', onMenu);
    };
  }, [map]);

  useEffect(() => {
    if (!map || !picking) return;
    const tell = () => {
      const { lat, lng } = map.getCenter();
      tellRef.current(lat, lng);
    };
    // Down to the streets once the hand lets go: a drag over the whole city ends where the doors can be told apart.
    const toStreets = () => {
      if (map.getZoom() < PICK_ZOOM - 1) map.easeTo({ zoom: PICK_ZOOM });
    };
    if (map.isMoving()) map.once('moveend', toStreets);
    else toStreets();
    tell();
    map.on('moveend', tell);
    return () => {
      map.off('moveend', toStreets);
      map.off('moveend', tell);
    };
  }, [map, picking]);

  if (unavailable) return <MapUnavailable className={className} />;
  return (
    <div className={className}>
      <div ref={containerRef} className="size-full" />
      <StopLayer map={map} styled={styled} stops={BUS_STOPS} visibleLineIds={null} selectedStop={selected} showStops onTapStop={onStop} />
      {/* The pin's foot on the middle of the map: the point that is picked. */}
      {picking && (
        <span className="pointer-events-none absolute inset-x-0 top-0 bottom-1/2 flex items-end justify-center" aria-hidden="true">
          <MapPin className="size-10 fill-accent stroke-bg drop-shadow-marker" />
        </span>
      )}
    </div>
  );
}
