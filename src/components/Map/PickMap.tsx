import { useEffect, useRef } from 'react';
import { MapPin } from 'lucide-react';
import { LUGO_CENTER } from '../../data/transitData';
import { useMapLibre } from '../../hooks/useMapLibre';
import { MapUnavailable } from './MapUnavailable';

/** Street by street: a spot is picked where the doors can be told apart. */
const PICK_ZOOM = 16;
/** The city whole, behind the planner's form. */
const CITY_ZOOM = 12.5;

/**
 * Ruta's map: Lugo behind the form on a phone, which nobody moves, and the map a point is picked
 * on, with a pin fixed in the middle and the map moved under it. Moved by dragging, by a tap on
 * the spot (useMapLibre, WCAG 2.5.7), and by the arrow keys once the map has the focus, which is
 * MapLibre's own (2.1.1); the zoom bar is the renderer's. `onCentre` hears the point under the pin
 * as picking starts and each time the map comes to rest.
 */
export function PickMap({ picking, region, onCentre, className }: { picking: boolean; region: string; onCentre: (lat: number, lng: number) => void; /** Positioned: the pin is laid over it. */ className: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { map, unavailable } = useMapLibre(containerRef, { center: LUGO_CENTER, zoom: CITY_ZOOM, region });
  const tellRef = useRef(onCentre);
  tellRef.current = onCentre;

  useEffect(() => {
    if (!map || !picking) return;
    const tell = () => {
      const { lat, lng } = map.getCenter();
      tellRef.current(lat, lng);
    };
    if (map.getZoom() < PICK_ZOOM - 1) map.jumpTo({ zoom: PICK_ZOOM });
    tell();
    map.on('moveend', tell);
    return () => {
      map.off('moveend', tell);
    };
  }, [map, picking]);

  if (unavailable) return <MapUnavailable className={className} />;
  return (
    // Behind the form it is a picture: out of the Tab order and the reading order until it is picked on.
    <div className={className} inert={!picking}>
      <div ref={containerRef} className="size-full" />
      {/* The pin's foot on the middle of the map: the point that is picked. */}
      {picking && (
        <span className="pointer-events-none absolute inset-x-0 top-0 bottom-1/2 flex items-end justify-center" aria-hidden="true">
          <MapPin className="size-10 fill-accent stroke-bg drop-shadow-marker" />
        </span>
      )}
    </div>
  );
}
