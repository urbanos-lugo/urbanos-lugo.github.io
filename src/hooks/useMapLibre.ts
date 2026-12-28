import { useEffect, useRef, useState, type RefObject } from 'react';
import { Map as MapLibre, NavigationControl, type MapMouseEvent } from 'maplibre-gl';
import { CONTEXT_GRACE_MS, MAP_STYLES, REBUILD_AFTER_MS, askWebGL2Again, giveUpOnWebGL, hasWebGL2 } from '../components/Map/mapStyle';
import { isClaimed } from '../components/Map/mapLayers';
import { linkShadersAside } from '../components/Map/shadersAside';
import { useIsDark } from './useIsDark';
import { useT, type Dict } from '../i18n';
import { AROUND_LUGO, TILE_ZOOMS } from '../utils/geo';

interface MapOptions {
  /** [lat, lng], as the app keeps its places. */
  center: [number, number];
  zoom: number;
  /** A small map inside a scrolling page should scroll the page, not zoom the city. */
  scrollZoom?: boolean;
  /** What this map is, for a reader who will never see it. */
  region: string;
  /** Turns with two fingers, a right drag or Shift and the arrows, and shows the compass. The map near you stays north up. */
  turns?: boolean;
}

export interface MapHandle {
  map: MapLibre | null;
  /** Counts the styles loaded: the first, and each palette after it; 0 while the palette's own is loading. Layers are drawn again when it moves. */
  styled: number;
  /** No WebGL2, or a context lost and not given back: the map is a notice (MapUnavailable). */
  unavailable: boolean;
}

/** Long enough for the second click of a double click, which zooms, to cancel the pan of the first. */
export const PAN_AFTER_CLICK_MS = 300;
/** The longest the old palette's picture waits for the new style before it fades anyway. */
const STILL_MAX_MS = 3000;

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The renderer's own words, in the reader's language (WCAG 3.1.2): it writes them in English otherwise. */
const uiStrings = (t: Dict, region: string): Record<string, string> => ({
  'Map.Title': region,
  'NavigationControl.ZoomIn': t.map.zoomIn,
  'NavigationControl.ZoomOut': t.map.zoomOut,
  'NavigationControl.ResetBearing': t.map.resetNorth,
  'Popup.Close': t.map.closePopup,
});

/**
 * One MapLibre map on a container, drawn from coordinates so it can turn: the style for the
 * palette, the zoom bar and, on the maps that turn, the compass, which shows once the map is
 * turned and puts north back; the accessible chrome; and the map the callers draw their
 * layers on. A context lost and not given back is a map built again, where the last one was
 * looking. Without WebGL2, or with that one lost too, there is no map: the caller draws
 * MapUnavailable where it would be.
 */
export function useMapLibre(containerRef: RefObject<HTMLDivElement | null>, { center, zoom, scrollZoom = true, region, turns = false }: MapOptions): MapHandle {
  const [map, setMap] = useState<MapLibre | null>(null);
  const [loaded, setLoaded] = useState<{ dark: boolean; count: number } | null>(null);
  const [unavailable, setUnavailable] = useState(() => !hasWebGL2());
  const isDark = useIsDark();
  const t = useT();
  const palette = useRef(isDark);
  /** Counts the maps built on this container: the first, and one for each context not given back. */
  const [build, setBuild] = useState(0);
  /** Built again since the page was come back to: once, so a context that keeps going is said and not chased. */
  const rebuilt = useRef(false);
  /** Where the map before this one was looking. */
  const left = useRef<Pick<MapOptions, 'center' | 'zoom'> & { bearing: number }>({ center, zoom, bearing: 0 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el || unavailable) return;
    const from = left.current;
    const noMap = () => {
      giveUpOnWebGL();
      setUnavailable(true);
    };
    const options: ConstructorParameters<typeof MapLibre>[0] = {
      container: el,
      style: isDark ? MAP_STYLES.dark : MAP_STYLES.light,
      center: [from.center[1], from.center[0]],
      zoom: from.zoom,
      bearing: from.bearing,
      // Every zoom in the app is MapLibre's: its world is 512 px across at zoom 0 where Leaflet's
      // was 256, so each is one less than the Leaflet zoom that showed the same streets.
      maxZoom: 18,
      minZoom: TILE_ZOOMS.min,
      maxBounds: AROUND_LUGO,
      // Turned, never tilted: a tilted map of a small city reads worse, and two fingers moving apart tilted it by accident.
      maxPitch: 0,
      pitchWithRotate: false,
      touchPitch: false,
      dragRotate: turns,
      scrollZoom,
      renderWorldCopies: false,
      // Followed below, where a map behind another tab is left alone.
      trackResize: false,
      attributionControl: { compact: false },
      locale: uiStrings(t, region),
    };
    let instance: MapLibre;
    try {
      instance = new MapLibre(options);
    } catch {
      // A browser that answered the probe and refuses the map's own context: the screen fell over with it.
      return noMap();
    }
    // Behind another tab the box measures nothing, and the renderer took that for 400×300: it wiped
    // the picture, asked for other tiles, and drew it all again in front of the reader coming back.
    const resize = instance.resize.bind(instance);
    instance.resize = (...how) => (el.clientWidth ? resize(...how) : instance);
    const linking = linkShadersAside(instance);
    palette.current = isDark;
    if (!turns) {
      instance.touchZoomRotate.disableRotation();
      instance.keyboard.disableRotation();
    }
    instance.addControl(new NavigationControl({ showCompass: turns, showZoom: true, visualizePitch: false }), 'bottom-right');
    instance.on('style.load', () => setLoaded((was) => ({ dark: palette.current, count: (was?.count ?? 0) + 1 })));

    // The compass is there once the map is turned, and only then.
    const turned = () => el.classList.toggle('map-turned', Math.abs(instance.getBearing()) > 0.5);
    instance.on('rotate', turned);
    // Where the map is looking, written where the browser audit reads it (its pan check).
    const view = () => {
      const c = instance.getCenter();
      el.dataset.view = [c.lng.toFixed(6), c.lat.toFixed(6), instance.getZoom().toFixed(2), instance.getBearing().toFixed(1)].join(',');
    };
    instance.on('moveend', view);
    // And once on load, so a map nobody has moved yet has a view to compare against.
    instance.once('load', view);
    // Whether the map has drawn all it was asked to, for the browser audit's taps: a tap on a
    // stop has to wait for the stop to be there, as an eye would. A fixed pause did, until the
    // stops took a worker's processing to appear, and on a throttled phone the tap came first.
    instance.on('idle', () => void (linking() || (el.dataset.idle = 'true')));
    for (const busy of ['dataloading', 'movestart'] as const) instance.on(busy, () => delete el.dataset.idle);

    // WCAG 2.5.7: the map moved only by dragging it, and a drag is the one gesture some hands
    // cannot make. A click or tap on the map brings that spot to the middle, unless a stop, a
    // name, a route or a marker took it, which is asked when the pan would start: those
    // layers hear the click after this listener does. Not the first click of a double click.
    let pending = 0;
    const onClick = (e: MapMouseEvent) => {
      window.clearTimeout(pending);
      pending = window.setTimeout(() => {
        if (!isClaimed(e)) instance.easeTo({ center: e.lngLat, duration: reduced() ? 0 : 300 });
      }, PAN_AFTER_CLICK_MS);
    };
    instance.on('click', onClick);
    instance.on('dblclick', () => window.clearTimeout(pending));

    // A context lost and not given back in time, counted while the page shows.
    let lost = false;
    let grace = 0;
    const arm = () => {
      window.clearTimeout(grace);
      grace = window.setTimeout(
        () => {
          if (!lost || document.visibilityState !== 'visible') return;
          if (rebuilt.current) return noMap();
          rebuilt.current = true;
          setBuild((n) => n + 1);
        },
        rebuilt.current ? CONTEXT_GRACE_MS : REBUILD_AFTER_MS,
      );
    };
    instance.on('webglcontextlost', () => {
      lost = true;
      if (document.visibilityState === 'visible') arm();
    });
    instance.on('webglcontextrestored', () => {
      lost = false;
      window.clearTimeout(grace);
    });
    // The map stays mounted behind display:none between tab visits, and a phone unlocked again resized nothing.
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return void (rebuilt.current = false);
      instance.resize();
      if (lost) arm();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', onVisible);
    // Drawn in the same frame as its new size, which wipes it; back at the size it left with, its picture is still there.
    const measure = () => `${el.clientWidth}x${el.clientHeight}`;
    let size = measure();
    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (!el.clientWidth || measure() === size) return;
            size = measure();
            instance.resize();
            instance.redraw();
          })
        : null;
    observer?.observe(el);

    setMap(instance);
    return () => {
      window.clearTimeout(pending);
      window.clearTimeout(grace);
      observer?.disconnect();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', onVisible);
      const { lng, lat } = instance.getCenter();
      left.current = { center: [lat, lng], zoom: instance.getZoom(), bearing: instance.getBearing() };
      instance.remove();
      setMap(null);
      // The next map's style is not loaded yet: drawn for the last one's, its layers had no style to go on.
      setLoaded(null);
    };
    // Built once, and once for each context not given back: a later centre moves the view rather than rebuilding the map.
  }, [unavailable, build]);

  // What could not be drawn is tried again on coming back to the page: it took a reload to have the map again.
  useEffect(() => {
    if (!unavailable) return;
    const again = () => {
      if (document.visibilityState === 'visible' && askWebGL2Again()) setUnavailable(false);
    };
    document.addEventListener('visibilitychange', again);
    return () => document.removeEventListener('visibilitychange', again);
  }, [unavailable]);

  // The other palette's style, loaded whole: the layers drawn over it come back with `styled`.
  useEffect(() => {
    if (!map || palette.current === isDark) return;
    palette.current = isDark;
    const swap = () => map.setStyle(isDark ? MAP_STYLES.dark : MAP_STYLES.light, { diff: false });
    const canvas = map.getCanvas();
    if (!canvas.clientWidth || reduced()) return void swap();
    // The old picture is held over the new style until that has drawn, then faded: loaded
    // whole, the new style showed its bare background for as long as its tiles took, a flash
    // on every change of theme. Copied in the frame that drew it, the one moment a WebGL
    // canvas can be read; under the markers and the names, which change palette on their own.
    map.once('render', () => {
      const still = document.createElement('canvas');
      still.className = 'map-still';
      still.setAttribute('aria-hidden', 'true');
      still.width = canvas.width;
      still.height = canvas.height;
      still.getContext('2d')?.drawImage(canvas, 0, 0);
      canvas.after(still);
      swap();
      let gone = false;
      const fade = () => {
        if (gone) return;
        gone = true;
        still.classList.add('map-still-gone');
        // Not on `transitionend`, which never comes with the map behind another tab: the copy stayed over it, unseen, one for each change of theme.
        void Promise.allSettled(still.getAnimations().map((a) => a.finished)).then(() => still.remove());
      };
      map.once('idle', fade);
      // A style that never finishes (offline, its tiles not kept) does not keep the old picture.
      window.setTimeout(fade, STILL_MAX_MS);
    });
    map.triggerRepaint();
  }, [map, isDark]);

  // A language switch relabels a live map: its region, and the renderer's words.
  useEffect(() => {
    const el = map && containerRef.current;
    if (!el) return;
    // The landmark is the renderer's canvas, the map's one Tab stop, which it makes a region named
    // Map.Title: named on the container too, the map was two nested regions of the same name.
    map.getCanvas().setAttribute('aria-label', region);
    const strings = uiStrings(t, region);
    // The renderer reads its words from here each time it writes one (a popup's close button).
    (map as unknown as { _locale: Record<string, string> })._locale = { ...(map as unknown as { _locale: Record<string, string> })._locale, ...strings };
    for (const [selector, key] of [
      ['.maplibregl-ctrl-zoom-in', 'NavigationControl.ZoomIn'],
      ['.maplibregl-ctrl-zoom-out', 'NavigationControl.ZoomOut'],
      ['.maplibregl-ctrl-compass', 'NavigationControl.ResetBearing'],
    ] as const) {
      const node = el.querySelector(selector);
      node?.setAttribute('title', strings[key]);
      node?.setAttribute('aria-label', strings[key]);
    }
  }, [map, containerRef, region, t]);

  // Nothing while the other palette's style loads: a caller drawing for the new palette in the
  // same commit as setStyle added its sources to a style not loaded yet, and the screen fell over.
  return { map, styled: loaded?.dark === isDark ? loaded.count : 0, unavailable };
}

/** The map's zoom, read at the end of each gesture. */
export function useMapZoom(map: MapLibre | null): number {
  const [zoom, setZoom] = useState(() => map?.getZoom() ?? 13);
  useEffect(() => {
    if (!map) return;
    const sync = () => setZoom(map.getZoom());
    sync();
    map.on('zoomend', sync);
    return () => {
      map.off('zoomend', sync);
    };
  }, [map]);
  return zoom;
}
