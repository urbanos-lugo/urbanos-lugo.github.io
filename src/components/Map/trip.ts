import type { LngLatBounds, Map as MapLibreMap } from 'maplibre-gl';
import { escapeHtml } from '../../utils/html';
import { DRAW } from './palette';

/** Room the fit leaves around the trip: more at the top, clear of the zoom bar on the right, of the
    enlarge and locate buttons on the left (low on a phone: with the left edge bare, «Ampliar o mapa»
    covered the trip's start and the reader's dot on board) and of the attribution. */
export const FIT = {
  padding: { top: DRAW.fit.tripTop, left: DRAW.fit.trip + DRAW.fit.zoomBar, bottom: DRAW.fit.trip + DRAW.fit.credit, right: DRAW.fit.trip + DRAW.fit.zoomBar },
  maxZoom: 15,
  linear: true,
};
/** The same fit drawn in place: a map's first, and the one a resize puts back. */
export const FIT_NOW = { ...FIT, duration: 0 };
/** A fit only where the canvas has room inside the padding. Squeezed under the answer's sheet at 320 by 256
    it had none, and MapLibre warned in the console and left the view as it was; the resize that gives it
    room fits it then. */
export const fitTrip = (map: MapLibreMap, bounds: LngLatBounds, options: typeof FIT) => {
  const { clientWidth, clientHeight } = map.getContainer();
  const { top, bottom, left, right } = FIT.padding;
  if (clientHeight > top + bottom && clientWidth > left + right) map.fitBounds(bounds, options);
};

/** Rough relative luminance of a #rrggbb colour, enough to pick black or white ink. */
function isLight(hex: string): boolean {
  const n = parseInt(hex.replace('#', ''), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.35;
}

/** A trip's pin: A, B, or the number of the line boarded there. */
export function pinElement(color: string, label: string): HTMLElement {
  const ink = isLight(color) ? 'border-on-pale-pin text-on-pale-pin' : 'border-on-line text-on-line';
  const el = document.createElement('div');
  el.className = 'route-map-pin';
  el.innerHTML = `<div class="flex size-full items-center justify-center rounded-pill border-strong font-sans text-map-pin font-bold shadow-pin ${ink}" style="background:${escapeHtml(color)}">${escapeHtml(label)}</div>`;
  return el;
}
