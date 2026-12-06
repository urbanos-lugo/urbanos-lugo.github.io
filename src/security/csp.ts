/**
 * One Content Security Policy, used in both places it has to exist: inside the page for
 * GitHub Pages, which sets no headers, and as a real header from `server.ts`.
 *
 * No remote origin is here but the API's, when the build is given one. Google Fonts, OSM's foot
 * router, tile.openstreetmap.org (a raster map for a device with no WebGL2, which now says the
 * map cannot be drawn instead) and OpenFreeMap's host (its tiles are in public/map now) used to
 * be here and are not; buslugo.com never was, only the server reaches it. Scripts are same-origin
 * plus exactly one hash, the theme script, which admits one byte sequence and is computed here
 * from the same export the page inlines.
 * `worker-src` stays at 'self' because Vite emits the map's worker as a same-origin
 * module: if that stops holding the map goes blank and the console says so.
 *
 * Only ever imported by Node (vite.config.ts, server.ts, the test suite), never the
 * browser, which is why `process.env` and `node:crypto` are fine here.
 */
import { createHash } from 'node:crypto';
import { THEME_INIT_SOURCE } from './themeInit';

/**
 * The Worker's address, when the static build is pointed at one: then the policy admits
 * exactly that origin. The origin alone, so a stray path or query cannot widen it.
 */
const apiOrigin = (() => {
  const raw = process.env.VITE_API_ORIGIN;
  if (!raw) return '';
  try {
    return ` ${new URL(raw).origin}`;
  } catch {
    return '';
  }
})();

/** The digest of the one inline script, in the form CSP wants. */
export const THEME_INIT_HASH = `sha256-${createHash('sha256').update(THEME_INIT_SOURCE, 'utf8').digest('base64')}`;

const DIRECTIVES = [
  "default-src 'self'",
  // No page here has a <base>, so none may be added: an injected one would re-root every relative URL.
  "base-uri 'none'",
  "object-src 'none'",
  "form-action 'self'",
  `script-src 'self' '${THEME_INIT_HASH}'`,
  "worker-src 'self'",
  "manifest-src 'self'",
  // 'unsafe-inline' is load-bearing: stop popups are built as HTML with style attributes.
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  // blob: because the renderer decodes sprites and glyphs into object URLs before drawing.
  "img-src 'self' data: blob:",
  // Sent as a header, this policy is also the service worker's, and a worker's fetch answers to
  // connect-src, as the map worker's does: what either asks for has to be admitted here.
  `connect-src 'self'${apiOrigin}`,
  // No upgrade-insecure-requests: every source here is 'self' or the API's https origin, so on
  // https the lines above already refuse an http:// request and it had nothing to upgrade, while
  // over http (server.ts self-hosted) it sent the page's own files to an https port that is not
  // there, in WebKit even on localhost, and the app never started.
];

/** For the `<meta>` tag, which ignores `frame-ancestors` and would log an error for every visitor. */
export const CSP_META = DIRECTIVES.join('; ');

/** For the response header, where `frame-ancestors` is honoured. */
export const CSP_HEADER = [...DIRECTIVES.slice(0, 3), "frame-ancestors 'none'", ...DIRECTIVES.slice(3)].join('; ');
