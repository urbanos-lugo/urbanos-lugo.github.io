/**
 * The first screen a first-time reader gets, rendered at build into each language's stops
 * pages (vite.config.ts, emit-spa-fallback), so its words paint as soon as the stylesheet
 * arrives rather than after the bundle has downloaded and run. It ships hidden; the head script
 * (security/themeInit.ts) shows it only when the app is about to draw this very screen, and
 * React replaces it on mount. Measured on 30 November 2026 on /es/paradas/, phone viewport,
 * Slow 4G, CPU 4x, cold, served as GitHub Pages serves it, three loads each alternating: LCP
 * 3,572 ms without it, 2,132 ms with it, layout shift 0 in both.
 *
 * Only the build imports this. It renders the real App in Node, so what it writes is what the
 * app draws for nobody in particular: the given address, nothing stored, and a fixed weekday
 * noon, when the network is never at rest and no night banner shows. The globals it fakes are
 * put back before it returns.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import App from './App';

/** A Monday at noon in Lugo: a service day for every line, so the screen has no night banner. */
const NOON = Date.parse('2026-11-30T12:00:00+01:00');

/** Storage with nothing in it: a first visit. */
const EMPTY_STORAGE = { getItem: () => null, setItem() {}, removeItem() {} };

export function firstScreenHtml(pathname: string, language: string): string {
  class FixedDate extends Date {
    constructor(...args: [] | [string | number | Date]) {
      if (args.length === 0) super(NOON);
      else super(args[0]);
    }
    static now() {
      return NOON;
    }
  }
  const scope = globalThis as Record<string, unknown>;
  const fakes: Record<string, unknown> = {
    Date: FixedDate,
    window: { location: { pathname, search: '', hash: '', href: pathname, origin: '' }, history: { state: null }, addEventListener() {}, removeEventListener() {} },
    navigator: { userAgent: '', language },
    localStorage: EMPTY_STORAGE,
    sessionStorage: EMPTY_STORAGE,
  };
  const saved = Object.keys(fakes).map((key) => [key, Object.getOwnPropertyDescriptor(scope, key)] as const);
  for (const [key, value] of Object.entries(fakes)) Object.defineProperty(scope, key, { value, configurable: true, writable: true });
  try {
    return renderToStaticMarkup(<App />);
  } finally {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(scope, key, descriptor);
      else delete scope[key];
    }
  }
}
