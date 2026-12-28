/**
 * Every screen and every state of the app, against WCAG 2.2 at levels A and AA and against
 * this project's own bar.
 *
 *   pnpm build && PORT=3002 pnpm start     # in another terminal
 *   pnpm run audit:browser                 # the whole matrix
 *   pnpm run audit:browser quick           # phone, Galician, both themes: for an edit loop
 *
 * The matrix is the app as people meet it: a phone and a desktop, Galician, Spanish and
 * English, light and dark, each state reached the way a person reaches it -- a search, an
 * open stop, the QR link, a planned trip, the ride screen, every dialog, the night, the
 * notices with the server down and with no network at all. In each one:
 *
 *   axe-core, every rule tagged WCAG 2.0, 2.1 or 2.2 at A or AA;
 *   the contrast of every text, its opacity and the backdrop it really sits on, resolved by
 *   painting the colour to a canvas (the app is written in oklch() and a regex over rgb()
 *   silently scores 1.00 everywhere);
 *   every control named, and named with the words it shows (2.5.3, which axe leaves off);
 *   targets of 24 px or their spacing (2.5.8), and 44 px, which is this project's own bar;
 *   reflow at 320 px (1.4.10), text at 200 % (1.4.4) and the text-spacing overrides
 *   (1.4.12): sideways scroll, and words cut by an ellipsis, a line clamp or the edge;
 *   a real Tab through every focusable thing: the focus has to show (2.4.7), with 3:1 for
 *   an outline (1.4.11), and not sit entirely behind something (2.4.11); nothing reachable
 *   only with a pointer (2.1.1), no way in without a way out (2.1.2);
 *   the page's title, its lang, one <h1>, the same navigation in the same order (3.2.3);
 *   what a state has to announce, announced (4.1.3);
 *   and the console, per fresh load.
 *
 * Then the things that need a sequence rather than a state: the map's hover labels have to
 * stay under the pointer and leave on Escape (1.4.13), the map has to move without a drag
 * (2.5.7), a pressed button has to look pressed in forced colours, nothing may keep moving
 * under reduced motion, and the app has to draw with site data refused.
 *
 * Nothing here reads anybody else's server. Every request that leaves the host being
 * audited is refused at the browser, the two API answers are fixtures, and the page's
 * clock is pinned (a Tuesday at 09:12, or 03:00 for the night), so a run is the same at any
 * hour and on any machine, and can run on every push. The basemap's tiles come empty,
 * though they are this site's: the map is measured for its controls, never its picture, and
 * with the streets drawn in software CI's runner was left without frames for the rest.
 * AUDIT_STREETS=1 lets them through, and one sequence always does (ownMap).
 *
 * Exits 1 on any WCAG finding, any state not reached and any check that proved nothing;
 * the 44 px and 12 px bars are this project's own and are printed, not gated.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { BASE, findChromium, launch, PHONE, withBrowser, type Browser, type Session } from './cdp';
import { sleep } from './lib';
import { gl } from '../src/i18n/gl';
import { es } from '../src/i18n/es';
import { en } from '../src/i18n/en';
import { BUS_LINES, BUS_STOPS, LUGO_CENTER } from '../src/data/transitData';
import { packAlerts } from '../src/utils/boardAlerts';
import { getDistanceMeters } from '../src/utils/geo';

const AXE_SOURCE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'];
const DESKTOP = { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false };

export type Lang = 'gl' | 'es' | 'en';
export type Theme = 'light' | 'dark';

/**
 * What a finding can be, and the success criterion it answers to. `size` and `target44`
 * are this project's own bar, stricter than WCAG, and are reported rather than gated.
 */
const KINDS = {
  axe: 'axe-core rule',
  contrast: '1.4.3 contrast',
  target: '2.5.8 target size',
  name: '4.1.2 name',
  label: '2.5.3 label in name',
  alt: '1.1.1 text alternative',
  overflow: '1.4.10 / 1.4.4 / 1.4.12 reflow',
  cut: '1.4.4 / 1.4.10 / 1.4.12 text out of sight',
  lang: '3.1.1 language',
  headings: '1.3.1 one <h1>',
  title: '2.4.2 page title',
  nav: '3.2.3 consistent navigation',
  focus: '2.4.7 / 2.4.11 / 1.4.11 focus',
  keyboard: '2.1.1 / 2.1.2 / 2.4.3 keyboard',
  status: '4.1.3 / 3.3.1 announced',
  hover: '1.4.13 content on hover',
  drag: '2.5.7 dragging',
  forced: 'forced colours (1.4.1 / 1.4.11)',
  motion: '2.2.2 / 2.3 / reduced motion',
  console: 'console',
  privacy: 'what PRIVACY.md, DATA.md and SECURITY.md promise',
  reach: 'state not reached',
  size: 'house bar: text under 12 px',
  target44: 'house bar: target under 44 px',
  room: 'house bar: under 48 px left between the bars',
  flow: 'a task that cannot be finished: a step missing, covered or moving, or a screen with no way on (journeys.ts)',
  back: 'back, reload and coming back to a locked phone: where they land (journeys.ts)',
  thumb: 'house bar: a journey’s tap in the top quarter, or a field or its next step under the keyboard (journeys.ts)',
} as const;
export type Kind = keyof typeof KINDS;
const HOUSE: Kind[] = ['size', 'target44', 'room', 'thumb'];

/**
 * AUDIT_EVIDENCE=dir: the screen, and what was found on it, at the moment a finding that fails
 * the run is made. CI keeps the folder when the audit fails: a finding only its runner gave took
 * two to four pushes to explain from the log alone (round 42).
 */
export async function keepEvidence(page: Session, name: string, found: Finding[]): Promise<void> {
  const dir = process.env.AUDIT_EVIDENCE;
  const gated = found.filter((f) => !HOUSE.includes(f.kind));
  if (!dir || !gated.length) return;
  mkdirSync(dir, { recursive: true });
  const slug = name.normalize('NFD').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 120);
  // The findings first, whatever happens to the picture: a screen is drawn only on a frame, and a
  // page that has none to give, or a browser closing, kept the capture waiting for good.
  writeFileSync(`${dir}/${slug}.json`, JSON.stringify(gated, null, 1));
  const shot = await Promise.race([page.send<{ data: string }>('Page.captureScreenshot', { format: 'jpeg', quality: 70 }), sleep(5000).then(() => null)]);
  if (shot) writeFileSync(`${dir}/${slug}.jpg`, Buffer.from(shot.data, 'base64'));
}
/** Captures still on their way, for whoever closes the browser to wait for. */
export const pendingEvidence: Promise<unknown>[] = [];

/** What settle() ran to its end after waiting, summed over the run: how short of frames the pages were. */
export const unlanded = { animations: 0 };

export interface Finding {
  kind: Kind;
  where: string;
  detail: string;
}

/* ------------------------------------------------------------------------------------- */
/* The page, prepared before any of its own script runs                                  */
/* ------------------------------------------------------------------------------------- */

// The runner runs Node on UTC, so there these are 09:12 and 03:00 UTC; AUDIT_RUNNER reads them so.
if (process.env.AUDIT_RUNNER) process.env.TZ = 'UTC';
export const DAY = new Date(2026, 8, 29, 9, 12).getTime(); // a Tuesday, mid-morning, every line running
export const NIGHT = new Date(2026, 8, 29, 3, 0).getTime(); // the same day before the first bus

/**
 * Read from the address's fragment, then removed from it, before the app's own script: the
 * clock, the stored data, the location the phone would report and the language. One
 * navigation per state instead of two, and nothing for the app to see but the result.
 * Geolocation is faked in the page rather than granted to the browser, because the passes
 * run side by side and a permission is the browser's, shared by every page in it.
 */
export const PREPARE = `(() => {
  const at = location.hash.indexOf('#audit=');
  let set;
  if (at >= 0) {
    set = JSON.parse(decodeURIComponent(location.hash.slice(at + 7)));
    history.replaceState(history.state, '', location.pathname + location.search);
    try { localStorage.clear(); sessionStorage.clear(); for (const [k, v] of Object.entries(set.stored)) localStorage.setItem(k, v); } catch (e) {}
  } else if (window.name.startsWith('audit:')) {
    // A reload of a prepared page, which is what journeys.ts measures: the clock goes on from
    // where the page left it, carried in the tab's name, and what the page stored is left alone.
    set = JSON.parse(window.name.slice(6));
    if (!set.frozen) set.clock += Date.now() - set.realAt;
  } else return;
  const Real = Date;
  let offset = set.clock - Real.now();
  let later = 0;
  // Written on every change of the clock, since a reload does not wait for pagehide.
  const keep = () => { window.name = 'audit:' + JSON.stringify({ ...set, stored: {}, clock: set.frozen ? set.clock + later : Real.now() + offset, realAt: Real.now() }); };
  // A setup can move the clock on: the ride asks whether the bus was caught only once its
  // departure has gone by, and the pulse of the next stop exists only on the bus.
  window.__auditLater = (ms) => { offset += ms; later += ms; keep(); };
  // A phone locked for a while (journeys.ts): the page hidden, the time away gone by, the page
  // shown again. Its timers carry on where they were, as on an iPhone, whose timers run on a
  // clock that stops while the phone sleeps: only what the page does on being shown is new.
  window.__auditLock = (ms) => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    offset += ms;
    later += ms;
    keep();
    delete document.visibilityState;
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  };
  // Frozen, the clock does not tick at all: the buses on the map stand still, so two runs
  // photograph the same frame (visualDiff.ts).
  const now = () => (set.frozen ? set.clock + later : Real.now() + offset);
  class Pinned extends Real { constructor(...a) { if (a.length) super(...a); else super(now()); } static now() { return now(); } }
  window.Date = Pinned;
  keep();
  const where = set.geo === 'granted' ? { coords: { latitude: set.at[0], longitude: set.at[1], accuracy: 12 }, timestamp: Real.now() } : null;
  const answer = (ok, fail) => setTimeout(() => (where ? ok(where) : fail && fail({ code: 1, message: 'denied' })), set.fixMs ?? 60);
  // Counted: PRIVACY.md says the position is asked for only where the reader asks for it.
  window.__auditGeo = 0;
  navigator.geolocation.getCurrentPosition = (ok, fail) => { window.__auditGeo++; answer(ok, fail); };
  navigator.geolocation.watchPosition = (ok, fail) => { window.__auditGeo++; answer(ok, fail); return 1; };
  navigator.geolocation.clearWatch = () => {};
  if (navigator.permissions) {
    const query = navigator.permissions.query.bind(navigator.permissions);
    navigator.permissions.query = (d) => (d && d.name === 'geolocation' ? Promise.resolve({ state: set.geo === 'granted' ? 'granted' : 'prompt', addEventListener() {}, removeEventListener() {} }) : query(d));
  }
})();`;

export interface Prepared {
  clock: number;
  stored: Record<string, string>;
  geo: 'granted' | 'denied' | 'none';
  at: [number, number];
  frozen?: boolean;
  /** How long a fix takes, in ms: a GPS's first can take seconds, and some code has to wait for one. */
  fixMs?: number;
}

/** The keys PRIVACY.md says the app keeps on the device, by store: what a state leaves there is held to these. */
const PROMISED_KEYS = (() => {
  const privacy = readFileSync(new URL('../PRIVACY.md', import.meta.url), 'utf8');
  const table = (from: string, to: string) => [...privacy.slice(privacy.indexOf(from), privacy.indexOf(to)).matchAll(/^\| `([^`]+)` \|/gm)].map((m) => m[1]);
  const keys = { local: table('## Kept on your device', 'One more is kept'), session: table('One more is kept', '## Your location') };
  if (!keys.local.length || !keys.session.length) throw new Error('PRIVACY.md no longer has the two tables of keys this audit holds the page to');
  return keys;
})();

const busiest = [...BUS_STOPS].sort((a, b) => b.lines.length - a.lines.length);
/** Two saved stops, a saved line and a stop seen recently: what a regular rider's phone holds. */
const REGULAR = {
  urbanos_lugo_fav_stops: JSON.stringify([busiest[0].id, busiest[1].id]),
  urbanos_lugo_fav_lines: JSON.stringify([BUS_LINES[0].id]),
  'urbanos-lugo-recent-stops': JSON.stringify([busiest[2].id]),
};
/** One of the three Fonte dos Ranchos poles seen lately, and a trip from a door: what the search puts first. */
const USED_POLE = 'Fonte dos Ranchos 42-43';
const USED = {
  'urbanos-lugo-recent-stops': JSON.stringify([BUS_STOPS.find((s) => s.name === USED_POLE)!.id]),
  'urbanos-lugo-recent-routes': JSON.stringify([{ from: 'Rúa da Raíña, 12', to: 'HULA' }]),
};

/* ------------------------------------------------------------------------------------- */
/* The two API answers, as fixtures                                                      */
/* ------------------------------------------------------------------------------------- */

export type Api = 'incidents' | 'quiet' | 'down' | 'offline' | 'slow' | 'unread';

const iso = new Date(DAY).toISOString();
/** An operator notice written out line by line, and a council press note: every branch of the notices UI. */
const INCIDENTS = {
  status: 'active_incidents',
  lastSyncTime: iso,
  sourceUrl: 'https://buslugo.com',
  message: '',
  alerts: [
    {
      id: 'fixture-operator',
      title: 'Desvíos provisionales por obras',
      description: 'Corte desde el día 10/9/26 (previsión 2 semanas)',
      severity: 'warning',
      linesAffected: ['1.2', '3.1', '3.2', '5ES', '7', '8', '11'],
      date: iso,
      active: true,
      source: 'operator',
      sections: [
        { heading: 'Línea 1.2 : Campus USC – HULA', lines: ['1.2'], paragraphs: ['No efectuará parada provisionalmente en dos postes del recorrido.'] },
        { heading: 'Resto de líneas', lines: [], paragraphs: ['Sin cambios.'] },
      ],
    },
    {
      id: 'fixture-council',
      title: 'Corte de tráfico por unha proba deportiva',
      description: 'O domingo pola mañá, no centro.',
      severity: 'info',
      linesAffected: [],
      date: iso,
      active: true,
      source: 'concello',
      link: 'https://concellodelugo.gal/',
    },
  ],
};
const QUIET = { status: 'operational_normal', lastSyncTime: iso, sourceUrl: 'https://buslugo.com', message: '', alerts: [] };
const AGORA = { code: 'uilP', departures: [{ line: '6', towards: 'HULA', minutes: 4 }, { line: 'AVENIDA', towards: 'Estación', minutes: 12 }], fetchedAt: iso };

const audited = new URL(BASE).host;

/** What a request is answered with, whichever browser asked (auditWebkit.ts drives WebKit with the same answers). */
export type Answer = { through: true } | { refused: 'blocked' | 'offline' } | { empty: true } | { status: number; body: unknown; afterMs?: number };

/**
 * Its own host is let through, the API is answered from the fixtures, and anything else is
 * refused.
 */
export function answerFor(url: URL, m: Api, streets = !!process.env.AUDIT_STREETS): Answer {
  if (url.host !== audited) return { refused: 'blocked' };
  if (!streets && url.pathname.includes('/map/tiles/')) return { empty: true };
  if (url.pathname.endsWith('/alerts.json') && m === 'offline') return { refused: 'offline' };
  if (url.pathname.endsWith('/alerts.json') && m === 'unread') return { status: 200, body: { ...QUIET, fetchedAt: iso } };
  if (!url.pathname.includes('/api/')) return { through: true };
  if (m === 'offline') return { refused: 'offline' };
  if (m === 'down') return { status: 500, body: { error: 'fixture' } };
  if (url.pathname.includes('/agora')) return { status: 200, body: AGORA };
  // The operator does not answer whoever is not the reader, and takes its time about it.
  if (m === 'unread' && !url.searchParams.has('refresh')) return { status: 200, body: { ...QUIET, status: 'unreachable' }, afterMs: 1500 };
  if (m === 'slow') return { status: 200, body: INCIDENTS, afterMs: Number(process.env.AUDIT_SLOW_MS ?? 3000) };
  return { status: 200, body: m === 'quiet' || m === 'unread' ? QUIET : INCIDENTS };
}

/**
 * Every request the page makes goes through here, answered by answerFor. Service workers are
 * bypassed so no request can leave through one.
 */
async function guard(page: Session, mode: () => Api, seen: (url: URL) => void = () => {}, streets = !!process.env.AUDIT_STREETS): Promise<void> {
  await page.send('Network.setBypassServiceWorker', { bypass: true });
  await page.send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
  page.on('Fetch.requestPaused', (p) => {
    const requestId = p.requestId as string;
    const url = new URL((p.request as { url: string }).url);
    seen(url);
    const quietly = (method: string, params: Record<string, unknown> = {}) => void page.send(method, { requestId, ...params }).catch(() => undefined);
    const a = answerFor(url, mode(), streets);
    if ('refused' in a) return quietly('Fetch.failRequest', { errorReason: a.refused === 'blocked' ? 'BlockedByClient' : 'InternetDisconnected' });
    if ('through' in a) return quietly('Fetch.continueRequest');
    if ('empty' in a) return quietly('Fetch.fulfillRequest', { responseCode: 200, body: '' });
    const send = () =>
      quietly('Fetch.fulfillRequest', {
        responseCode: a.status,
        responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
        body: Buffer.from(JSON.stringify(a.body)).toString('base64'),
      });
    if (a.afterMs) setTimeout(send, a.afterMs);
    else send();
  });
}

/* ------------------------------------------------------------------------------------- */
/* What is measured in a state                                                           */
/* ------------------------------------------------------------------------------------- */

/** Shared by the probes: colours through a canvas, the backdrop behind an element, a label for a report. */
const HELPERS = `
  const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  paint.canvas.width = paint.canvas.height = 1;
  const cache = new Map();
  /** Any CSS colour -> [r,g,b,a], via the renderer rather than a regex. */
  const rgba = (css) => {
    if (cache.has(css)) return cache.get(css);
    paint.clearRect(0, 0, 1, 1);
    paint.fillStyle = '#000';
    paint.fillStyle = css;
    const resolved = paint.fillStyle;
    paint.clearRect(0, 0, 1, 1);
    paint.fillStyle = resolved;
    paint.fillRect(0, 0, 1, 1);
    const d = paint.getImageData(0, 0, 1, 1).data;
    const out = [d[0], d[1], d[2], d[3] / 255];
    cache.set(css, out);
    return out;
  };
  const lum = ([r, g, b]) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const over = (fg, bg) => {
    const a = fg[3];
    return [0, 1, 2].map((i) => fg[i] * a + bg[i] * (1 - a));
  };
  const ratio = (a, b) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  /** The colour actually behind an element: walk up until something is opaque. */
  const backdrop = (el) => {
    let node = el;
    let acc = null;
    while (node && node !== document.documentElement.parentElement) {
      const bg = rgba(getComputedStyle(node).backgroundColor);
      if (bg[3] > 0) acc = acc === null ? bg.slice() : over(acc, bg).concat(1);
      if (acc && acc[3] >= 0.999) return acc.slice(0, 3);
      node = node.parentElement;
    }
    return acc ? acc.slice(0, 3) : [255, 255, 255];
  };
  const label = (el) => {
    const id = el.id ? '#' + el.id : '';
    const cls = typeof el.className === 'string' && el.className
      ? '.' + el.className.trim().split(/\\s+/).slice(0, 3).join('.')
      : '';
    const text = ((el.getAttribute && el.getAttribute('aria-label')) || el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 34);
    return el.tagName.toLowerCase() + id + cls + (text ? ' "' + text + '"' : '');
  };
  const FOCUSABLE = 'a[href], button, input, select, textarea, summary, [tabindex]';
  /** Words, with accents, case and punctuation gone: how voice control and the eye compare labels. */
  const words = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
`;

/**
 * One state, measured once per theme. Everything a static look can find: the colours, the
 * sizes, the names and the shape of the page.
 */
const PROBE = `async function (expectLang) {
  ${HELPERS}

  /**
   * How much of an element the eye actually gets: its own opacity times every
   * ancestor's. A muted caption at opacity .6 measured at full strength scored 5.5 and
   * showed 3.6, and this probe called it fine. Disabled controls are left at 1, because
   * an inactive control has no contrast requirement and its dimming is the point.
   */
  const opacityOf = (el) => {
    let o = 1;
    for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
      if (node.matches(':disabled') || node.getAttribute('aria-disabled') === 'true') return 1;
      o *= parseFloat(getComputedStyle(node).opacity);
    }
    return o;
  };

  /**
   * The name a screen reader would announce, close enough to the accname algorithm to
   * catch the real cases: aria-labelledby, aria-label, a <label>, the text and alt text
   * inside, title, and for a text field its placeholder as the last resort.
   */
  const nameOf = (el) => {
    const ids = el.getAttribute('aria-labelledby');
    if (ids) {
      const t = ids.split(/\\s+/).map((id) => (document.getElementById(id) || {}).textContent || '').join(' ').trim();
      if (t) return t;
    }
    const aria = (el.getAttribute('aria-label') || '').trim();
    if (aria) return aria;
    if (/^(input|select|textarea)$/i.test(el.tagName)) {
      const byFor = el.id ? document.querySelector('label[for="' + CSS.escape(el.id) + '"]') : null;
      const lbl = byFor || el.closest('label');
      const t = lbl ? (lbl.textContent || '').trim() : '';
      if (t) return t;
      return (el.getAttribute('title') || el.getAttribute('placeholder') || '').trim();
    }
    const inner = [...el.querySelectorAll('img[alt], [aria-label]')]
      .filter((n) => !n.closest('[aria-hidden="true"]'))
      .map((n) => (n.getAttribute('alt') || n.getAttribute('aria-label') || '').trim())
      .join(' ');
    // The words a screen reader gets, so without what is hidden from it: the menu button with
    // its label taken off still "had a name" here, the count in its badge, which is aria-hidden.
    let words = '';
    const walk = (n) => {
      if (n.nodeType === 3) words += n.textContent;
      else if (n.nodeType === 1 && n.getAttribute('aria-hidden') !== 'true') for (const c of n.childNodes) walk(c);
    };
    walk(el);
    return (words + ' ' + inner + ' ' + (el.getAttribute('title') || '')).trim();
  };

  /** The words a control shows: everything rendered inside it, screen-reader text left out. */
  const shownWords = (el) => {
    let out = '';
    const walk = (n) => {
      if (n.nodeType === 3) { out += ' ' + n.textContent; return; }
      if (n.nodeType !== 1) return;
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden' || n.classList.contains('sr-only')) return;
      for (const c of n.childNodes) walk(c);
    };
    walk(el);
    return words(out);
  };

  const seen = new Set();
  const findings = [];
  const push = (kind, el, detail) => {
    const key = kind + '|' + label(el) + '|' + detail;
    if (seen.has(key)) return;
    seen.add(key);
    findings.push({ kind, where: label(el), detail });
  };
  const contrastOf = (el, colour, size, weight, what) => {
    const bg = backdrop(el);
    const raw = rgba(colour);
    const o = opacityOf(el);
    const fg = over([raw[0], raw[1], raw[2], raw[3] * o], bg);
    const large = size >= 24 || (size >= 18.66 && weight >= 700);
    const need = large ? 3 : 4.5;
    const got = ratio(fg, bg);
    const detail = what + colour + (o < 1 ? ' at opacity ' + o.toFixed(2) : '') + ' on rgb(' + bg.map(Math.round).join(',') + '): ' + got.toFixed(2) + ' of ' + need;
    return { got, need, detail };
  };

  // Proof the probe is looking: a clean report has to come with a count and the closest
  // thing to a failure it found, or it is indistinguishable from a probe that broke.
  let measured = 0;
  let named = 0;
  let tightest = { ratio: Infinity, where: '', detail: '' };

  // The map's picture is not measured; its controls and a popup laid over it are.
  const onCanvas = (el) => !!el.closest('.maplibregl-map') && !el.closest('.maplibregl-control-container, .maplibregl-popup');
  // Visually hidden until focused, so its 1x1 box is the point rather than a defect.
  const offscreen = (el) => !!el.closest('.sr-only');
  const targets = [];

  for (const el of document.querySelectorAll('*')) {
    const style = getComputedStyle(el);
    if (style.visibility === 'hidden' || style.display === 'none' || style.opacity === '0') continue;
    const box = el.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) continue;

    const tag = el.tagName.toLowerCase();
    const hiddenFromAt = !!el.closest('[aria-hidden="true"], [inert]');

    // Text: only the element that directly owns it, so a wrapper is not blamed twice.
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    // A field's text and its placeholder have no text node to own, so they were never
    // measured: the search box, the two planner fields and their hint text all scored
    // nothing. The placeholder is read through its pseudo-element.
    const field = /^(input|textarea)$/.test(tag) && !/^(checkbox|radio|range|hidden|submit|button)$/.test(el.type || '');
    const texts = [];
    if (own && !onCanvas(el)) texts.push({ colour: style.color, what: '' });
    if (field) {
      if (el.value) texts.push({ colour: style.color, what: 'typed text ' });
      if (el.getAttribute('placeholder') && !el.value) texts.push({ colour: getComputedStyle(el, '::placeholder').color, what: 'placeholder ' });
    }
    for (const t of texts) {
      const size = parseFloat(style.fontSize);
      const weight = Number(style.fontWeight) || 400;
      if (size < 12) push('size', el, size.toFixed(1) + ' px');
      const { got, need, detail } = contrastOf(el, t.colour, size, weight, t.what);
      measured++;
      // Held against the body-text bar for reporting, so a heading that only clears the
      // large-text bar still shows up as the tightest thing on the screen.
      if (got < tightest.ratio) tightest = { ratio: got, where: label(el), detail };
      if (got < need) push('contrast', el, detail);
    }

    // Touch targets. The roles are the ones this app hands out; a div React made
    // clickable with no role is invisible here and to a screen reader alike, which is the
    // same defect, and the pointer check below is where it would show.
    const role = el.getAttribute('role') || '';
    const tappable =
      /^(button|a|input|select|textarea|summary|label)$/.test(tag) ||
      /^(button|link|tab|menuitem|option|checkbox|switch|radio)$/.test(role) ||
      el.hasAttribute('tabindex');
    if (tappable && !onCanvas(el) && !offscreen(el) && !hiddenFromAt && el.getAttribute('tabindex') !== '-1' && !(tag === 'a' && !el.hasAttribute('href'))) {
      // A link inside a sentence is exempt from 2.5.8; it is still under this project's bar.
      const inline = tag === 'a' && style.display === 'inline' && [...el.parentElement.childNodes].some((n) => n !== el && n.nodeType === 3 && n.textContent.trim());
      targets.push({ el, box, inline });
    }

    // What a screen reader would announce for a control. An icon-only button with no
    // aria-label reads as "button", a link around an image as "link", a field with no
    // label as "edit text" -- and each of those looks perfectly fine on screen.
    const control =
      /^(button|select|textarea|summary)$/.test(tag) || (tag === 'a' && el.hasAttribute('href')) ||
      (tag === 'input' && !/^(hidden)$/.test(el.type || '')) ||
      /^(button|link|tab|menuitem|checkbox|switch|radio|textbox|searchbox|combobox)$/.test(role);
    if (control && !hiddenFromAt && !onCanvas(el)) {
      named++;
      if (!nameOf(el)) push('name', el, 'no accessible name');
      // 2.5.3: a control named apart from what it shows has to contain what it shows, or
      // "click 7" said to voice control finds nothing on a chip that reads 7.
      if ((el.getAttribute('aria-label') || el.getAttribute('aria-labelledby')) && !/^(input|select|textarea)$/.test(tag)) {
        const shown = shownWords(el);
        // Bracketed words out of the name first, as axe does: "Avisos (1)" does not contain the
        // 1 a badge shows, for a checker or for voice control software that reads it the same way.
        const name = words(nameOf(el).replace(/\\([^()]*\\)/g, ' '));
        if (shown && !(' ' + name + ' ').includes(' ' + shown + ' ')) push('label', el, 'shows "' + shown + '" but is named "' + name + '"');
      }
    }
    if (tag === 'img' && !hiddenFromAt && !el.hasAttribute('alt')) push('alt', el, (el.getAttribute('src') || '').split('/').pop() || 'img');

    // 2.1.1: something that answers a pointer and not the keyboard. The hand cursor is how
    // the app says "this does something"; under it there has to be a control. The map's
    // canvas is the one place a pointer does more, and its stops are lists elsewhere.
    if (style.cursor === 'pointer' && !onCanvas(el) && !el.closest(FOCUSABLE + ', label') && getComputedStyle(el.parentElement || el).cursor !== 'pointer') {
      push('keyboard', el, 'a pointer target with no keyboard way in');
    }
  }

  // 2.5.8: 24 by 24, or room enough that a 24 px circle on it touches no other target.
  const centre = (b) => [b.left + b.width / 2, b.top + b.height / 2];
  const distToBox = ([x, y], b) => Math.hypot(Math.max(b.left - x, 0, x - b.right), Math.max(b.top - y, 0, y - b.bottom));
  for (const t of targets) {
    const side = Math.min(t.box.width, t.box.height);
    if (side < 44) push('target44', t.el, Math.round(t.box.width) + 'x' + Math.round(t.box.height));
    // A box inside its <label> is pressed by pressing the label: the label is the target.
    if (side >= 24 || t.inline || (t.el.tagName === 'INPUT' && t.el.closest('label'))) continue;
    const c = centre(t.box);
    const crowded = targets.some((o) => {
      if (o === t || o.el.contains(t.el) || t.el.contains(o.el)) return false;
      if (distToBox(c, o.box) < 12) return true;
      return Math.min(o.box.width, o.box.height) < 24 && Math.hypot(c[0] - centre(o.box)[0], c[1] - centre(o.box)[1]) < 24;
    });
    if (crowded) push('target', t.el, Math.round(t.box.width) + 'x' + Math.round(t.box.height) + ', and its 24 px circle reaches another target');
  }

  // The page as a whole, once per state.
  const root = document.documentElement;
  const overX = root.scrollWidth - root.clientWidth;
  if (overX > 1) push('overflow', document.body, 'the page is ' + overX + ' px wider than the viewport');
  // The screens scroll inside <main>, not the document, so a block wider than the phone
  // never reaches the root's scrollWidth: the planner's form once ran 200 px past the
  // right edge of a 375 px phone and this audit reported overflow 0.
  const mainEl = document.querySelector('main');
  const overMain = mainEl ? mainEl.scrollWidth - mainEl.clientWidth : 0;
  if (overMain > 1) push('overflow', mainEl, 'the screen is ' + overMain + ' px wider than its scroller');
  // Nor downwards: <main> is the only thing that scrolls, so a page taller than the screen
  // scrolls the bars with it. The lines tab once made the page 1,392 px taller, through the
  // screen-reader text of its cards placed against the page, and a desktop scrollbar
  // narrowed the bottom bar every time the tab opened.
  const overY = root.scrollHeight - root.clientHeight;
  if (overY > 1) push('overflow', document.body, 'the page is ' + overY + ' px taller than the viewport, and scrolls under its bars');
  // Nor twice: an absolute box inside a pane that scrolls by itself has to take that pane,
  // or something in it, as its containing block. On a desktop the lines tab's took <main>,
  // escaped both panes' clip, and <main> scrolled 156 px past them at 1280 x 800 into an
  // empty page, a third scrollbar beside the panes' own.
  for (const pane of document.querySelectorAll('main *')) {
    if (!/auto|scroll/.test(getComputedStyle(pane).overflowY)) continue;
    const loose = [...pane.querySelectorAll('*')].find((a) => getComputedStyle(a).position === 'absolute' && a.offsetParent && !pane.contains(a.offsetParent));
    if (loose) push('overflow', loose, 'is placed against ' + loose.offsetParent.tagName.toLowerCase() + ', outside the pane that scrolls it, and stretches that instead');
  }
  const lang = (root.getAttribute('lang') || '').toLowerCase();
  if (lang !== expectLang) push('lang', root, '<html lang="' + lang + '">, the app speaks ' + expectLang);
  const h1s = document.querySelectorAll('h1').length;
  if (h1s !== 1) push('headings', document.body, h1s + ' <h1> elements');
  if (!document.title.trim()) push('title', document.body, 'the page has no title');
  // The navigation, in its order, wherever it is: 3.2.3 compares it across the states. By
  // where each link goes, since the Ruta link rightly adds "trip in progress" to its words.
  const nav = [...document.querySelectorAll('nav a[href]')].filter((a) => a.getClientRects().length).map((a) => new URL(a.href).pathname).join(' | ');

  return { findings, measured, named, tightest, title: document.title, nav };
}`;

export const REACH = `
  // Shown, not only laid out: the map's sheet is visibility:hidden while closed and keeps its
  // boxes, and its own close button, "Pechar filtros e capas", came before the button that
  // opens it. Pressed instead, it closed a closed sheet, and the sheet was never audited.
  const all = () => [...document.querySelectorAll('button, a, [role=button], summary')].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
  const seeText = (t) => all().find((e) => ((e.textContent || '').trim() + ' ' + (e.getAttribute('aria-label') || '')).toLowerCase().includes(t.toLowerCase()));
  const byLabel = (t) => all().find((e) => (e.getAttribute('aria-label') || '').toLowerCase().startsWith(t.toLowerCase()));
  /** Opened the way a keyboard opens it: focus on the control, then the activation, so a dialog knows where to give the focus back. */
  const press = (e) => { if (!e) return false; e.focus(); e.click(); return true; };
  const qrButton = () => byLabel(T.qr) || all().find((e) => e.closest('main') && (e.textContent || '').trim() === T.scanHome);
  const boardMap = async () => {
    if (press(byLabel(T.onMap))) return true;
    if (!press(byLabel(T.boardMore))) return false;
    if (!(await until(() => document.querySelector('[role=dialog][aria-modal=true]')))) return false;
    return press(all().find((e) => e.closest('[role=dialog]') && (e.textContent || '').trim() === T.onMap));
  };
  const fill = (el, value) => {
    const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    el.focus();
    set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  // performance.now, not Date: the page's Date is pinned, and frozen it never reaches the end.
  const until = async (test, ms = 6000) => { const end = performance.now() + ms; while (performance.now() < end) { if (test()) return true; await pause(100); } return false; };
  /** Ruta's time choice, on a phone in the row above the fields, which its control in the origin's row opens: opened as a tap opens it. Open already from lg up. */
  const openWhen = async () => { const b = document.getElementById('btn-plan-when'); if (!b || document.getElementById('plan-when')) return; b.click(); await until(() => document.getElementById('plan-when')); await pause(300); };
  /** Until what read() returns has stopped changing for 600 ms: a suggestion list fills in steps, and under load the first pick was a different place. */
  // Before anything is measured: every map on screen drawn, what moves landed and, asked for,
  // nothing at work. Four pages run side by side and one in the background gets few frames, CI's
  // runner most of all: what has not landed in the time given is run to its end, which is what a
  // reader sees a frame later, so a reading is the same on any machine. Loops are waits, left alone.
  const finite = (a) => a.playState === 'running' && Number.isFinite(a.effect && a.effect.getComputedTiming().endTime);
  const settle = async ({ ms = 1500, busy = false } = {}) => {
    const working = () => (busy && document.querySelector('[aria-busy="true"]')) || [...document.querySelectorAll('.maplibregl-map:not([data-idle])')].some((m) => m.getClientRects().length);
    for (const end = performance.now() + ms; (working() || document.getAnimations().some(finite)) && performance.now() < end; ) await pause(50);
    for (const a of document.getAnimations()) if (finite(a)) { try { a.finish(); window.__auditForced = (window.__auditForced || 0) + 1; } catch (e) {} }
  };
  const steady = async (read, ms = 5000) => { let last = read(), same = 0; const end = performance.now() + ms; while (performance.now() < end) { await pause(150); const now = read(); if (now === last) { if (++same >= 4) return true; } else { same = 0; last = now; } } return false; };
`;

/**
 * Words the reader cannot see, which no sideways scroll reports: inside <main>, which
 * clips, a name can be an ellipsis, spill over its neighbour, sit past the edge or be cut
 * off by a line clamp, and the page stays exactly as wide as the screen. A line's name was
 * "R…" at 200 %, and a route option printed its warning over its minutes. Judged on blocks
 * that hold words themselves; screen-reader text and the map clip on purpose.
 */
const LAYOUT = `async function (how) {${REACH}
  const root = document.documentElement;
  let undo = () => {};
  if (how === 'text200') {
    root.style.fontSize = '200%';
    undo = () => { root.style.fontSize = ''; };
  }
  if (how === 'spacing') {
    // The four overrides of 1.4.12, as a reader's own style sheet would set them.
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    undo = () => { document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet); };
  }
  await pause(450);
  // A pane that enters at the new width slides in, and a transform still running widens what
  // main can scroll: the reflow read 2 or 10 px over on a page short of frames.
  await settle();
  const applied = how !== 'spacing' || getComputedStyle(document.body).letterSpacing !== 'normal';
  const links = [...document.querySelectorAll('nav a[href]')].filter((a) => a.getBoundingClientRect().width > 0);
  const off = links.filter((a) => { const b = a.getBoundingClientRect(); return b.left < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1; }).length;
  const main = document.querySelector('main');
  const hasWords = (el) => [...el.childNodes].some((n) => (n.nodeType === 3 && n.textContent.trim()) || (n.nodeType === 1 && getComputedStyle(n).display === 'inline' && n.textContent.trim()));
  const sideScroller = (el) => { for (let n = el.parentElement; n; n = n.parentElement) { if (/auto|scroll/.test(getComputedStyle(n).overflowX) && n.scrollWidth > n.clientWidth + 1) return true; } return false; };
  const cut = [];
  for (const el of document.querySelectorAll('body *')) {
    if (!el.getClientRects().length || el.closest('.sr-only, [aria-hidden="true"], [inert], .maplibregl-map, svg, input, textarea')) continue;
    const style = getComputedStyle(el);
    if (style.display === 'inline' || style.display === 'contents' || style.visibility === 'hidden') continue;
    const words = '"' + (el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 40) + '"';
    const over = el.scrollWidth - el.clientWidth;
    const past = Math.round(el.getBoundingClientRect().right - innerWidth);
    const clamped = style.webkitLineClamp && style.webkitLineClamp !== 'none' && el.scrollHeight - el.clientHeight > 1;
    if (style.textOverflow === 'ellipsis' && over > 1) cut.push({ words, how: 'cut by an ellipsis', px: over });
    else if (clamped) cut.push({ words, how: 'cut by a line clamp', px: el.scrollHeight - el.clientHeight });
    else if (hasWords(el) && style.overflowX === 'visible' && over > 1) cut.push({ words, how: 'spilling out of its box', px: over });
    else if (hasWords(el) && past > 1 && !sideScroller(el)) cut.push({ words, how: 'past the right edge', px: past });
  }
  const out = {
    applied,
    over: root.scrollWidth - root.clientWidth,
    overMain: main ? main.scrollWidth - main.clientWidth : 0,
    // What reaches furthest past main's right edge, so an overflow names what overflows.
    overBy: main ? (() => { const edge = main.getBoundingClientRect().right; let worst = null, far = 1; for (const el of main.querySelectorAll('*')) { const r = el.getBoundingClientRect(); if (r.width && r.right - edge > far) { far = r.right - edge; worst = el; } } return worst ? worst.tagName.toLowerCase() + (worst.classList[0] ? '.' + worst.classList[0] : '') + ' "' + (worst.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 30) + '"' : ''; })() : '',
    mainHeight: main ? main.clientHeight : 0,
    nav: links.length,
    off,
    cut,
  };
  undo();
  return out;
}`;

interface Layout {
  applied: boolean;
  over: number;
  overMain: number;
  overBy: string;
  mainHeight: number;
  nav: number;
  off: number;
  cut: { words: string; how: string; px: number }[];
}

/** One layout, read and reported in the words of the criterion it answers to. */
function layoutFindings(got: Layout, sc: string, condition: string): Finding[] {
  const out: Finding[] = [];
  if (!got.applied) out.push({ kind: 'reach', where: condition, detail: 'the override never reached the page, so this proved nothing' });
  if (got.over > 1) out.push({ kind: 'overflow', where: 'body', detail: `${sc}: ${condition}, the page is ${got.over} px wider than the viewport` });
  if (got.overMain > 1) out.push({ kind: 'overflow', where: got.overBy || 'main', detail: `${sc}: ${condition}, the screen is ${got.overMain} px wider than its scroller` });
  if (got.off > 0) out.push({ kind: 'overflow', where: 'nav', detail: `${sc}: ${condition}, ${got.off} of ${got.nav} navigation links sit off screen` });
  for (const c of got.cut) out.push({ kind: 'cut', where: c.words, detail: `${sc}: ${condition}, ${c.how} (${c.px} px)` });
  return out;
}

/** axe-core, injected through CDP (which the page's policy does not govern), every WCAG A and AA rule. */
async function axe(page: Session): Promise<{ findings: Finding[]; passed: number; review: string[] }> {
  await page.evaluate(AXE_SOURCE);
  const r = await page.call<{ violations: { id: string; help: string; tags: string[]; nodes: { target: string[]; failureSummary?: string; underRows: boolean }[] }[]; passed: number; review: string[] }>(
    `(tags) => {
       // Whether a row of a planner field's open suggestions lies over some of the target: a
       // button inside the field's wrapper that is not its own trailing control.
       const fields = ['input-origin-query', 'input-dest-query'].map((id) => document.getElementById(id)?.parentElement).filter(Boolean);
       const underRows = (target) => {
         let el = null;
         try { el = document.querySelector(target[0]); } catch (e) { return false; }
         if (!el) return false;
         const b = el.getBoundingClientRect();
         for (let i = 1; i < 6; i++) for (let j = 1; j < 6; j++) {
           const row = document.elementFromPoint(b.left + (b.width * i) / 6, b.top + (b.height * j) / 6)?.closest('button');
           if (row && !el.contains(row) && fields.some((w) => w.contains(row) && row.parentElement !== w)) return true;
         }
         return false;
       };
       return axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations', 'incomplete'] })
         .then((r) => ({ violations: r.violations.map((v) => ({ id: v.id, help: v.help, tags: v.tags, nodes: v.nodes.map((n) => ({ target: n.target, failureSummary: n.failureSummary, underRows: v.id === 'target-size' && underRows(n.target) })) })),
                         passed: r.passes.length, review: r.incomplete.map((i) => i.id + ' x' + i.nodes.length) }));
     }`,
    AXE_TAGS,
  );
  const findings: Finding[] = [];
  for (const v of r.violations) {
    const sc = v.tags.filter((t) => /^wcag\d{3,4}$/.test(t)).map((t) => t.slice(4).split('').join('.')).join(', ');
    // A marker on a map sits where the thing it marks is: 2.5.8 exempts a target whose size
    // and place are essential to what it conveys, and a bus or a pin moved apart from its
    // neighbours to make room would be a lie about where it is.
    // And 2.5.8 does not apply to a target while it is covered by content the reader opened, a
    // combobox's suggestions being the Understanding document's own example. axe measures what
    // still shows of the field or button under Ruta's suggestions; the rows themselves still count.
    const nodes = v.id === 'target-size' ? v.nodes.filter((n) => !n.target.join(' ').includes('maplibregl-marker') && !(n.underRows && (n.failureSummary ?? '').includes('partially obscured'))) : v.nodes;
    for (const n of nodes) findings.push({ kind: 'axe', where: n.target.join(' '), detail: `${v.id} (${sc}): ${v.help}. ${(n.failureSummary ?? '').replace(/\s+/g, ' ').slice(0, 220)}` });
  }
  return { findings, passed: r.passed, review: r.review };
}

/* ------------------------------------------------------------------------------------- */
/* The focus, moved with the Tab key                                                     */
/* ------------------------------------------------------------------------------------- */

/** One key, down and up, through the browser's own focus handling. */
export async function press(page: Session, key: string, code: number, modifiers = 0): Promise<void> {
  const event = { key, code: key, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code, modifiers };
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', ...event });
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
}

/**
 * What every focusable thing looks like before the focus reaches it: the element, its
 * parent and its grandparent, because a field inside a bordered box shows its focus on the
 * box. The comparison afterwards is the whole test of 2.4.7: if nothing the eye can see
 * changed, there is no focus indicator, whatever the style sheet says.
 */
/**
 * Nothing focused while the "before" is taken: a control the setup had just pressed still
 * wore its ring, and compared with itself it showed no change. Not blur(): a time field keeps
 * the focus in its hour part and wore the ring through it. The focus goes to a stand-in at
 * the top of the page, which is then taken out, so the first Tab starts from the top. Run on
 * its own, before RECORD and a pause: a list that closes when the focus leaves it closes now,
 * and its rows are not counted as Tab stops the moment before they are gone.
 */
const UNFOCUS = `function () {
  const standIn = document.createElement('span');
  standIn.tabIndex = -1;
  document.body.prepend(standIn);
  standIn.focus({ preventScroll: true });
  standIn.remove();
}`;

const RECORD = `function () {
  ${HELPERS}
  for (const an of document.getAnimations()) { try { an.finish(); } catch (e) {} }
  const modal = document.querySelector('[role=dialog][aria-modal=true]');
  const scope = modal || document;
  // What can be seen, not what is declared: an outline whose style is none has a width and a
  // colour that draw nothing. The search fields got exactly that -- the focus rule set 2 px of
  // accent and a utility set the style to none -- and a raw comparison called it a change.
  const sig = (el) => [el, el.parentElement, el.parentElement && el.parentElement.parentElement].filter(Boolean).map((n) => {
    const s = getComputedStyle(n);
    const outline = s.outlineStyle === 'none' || parseFloat(s.outlineWidth) === 0 ? 'none' : [s.outlineStyle, s.outlineWidth, s.outlineColor, s.outlineOffset].join(' ');
    const border = ['Top', 'Right', 'Bottom', 'Left'].map((side) => (parseFloat(s['border' + side + 'Width']) > 0 && s['border' + side + 'Style'] !== 'none' ? s['border' + side + 'Width'] + ' ' + s['border' + side + 'Color'] : '-')).join(',');
    return [outline, s.boxShadow, border, s.backgroundColor, s.textDecorationLine, s.color].join('|');
  }).join('#');
  // Inside a closed <details> a control still has a box (the panel folds by height) but no
  // Tab stop, which is right; only its summary is reachable.
  const folded = (el) => { const d = el.closest('details:not([open])'); return !!d && !el.matches('summary') && el.closest('summary') === null; };
  const list = [...scope.querySelectorAll(FOCUSABLE)].filter((el) => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[inert]') && !folded(el));
  window.__auditSig = new Map(list.map((el) => [el, sig(el)]));
  window.__auditList = list;
  window.__auditSigOf = sig;
  window.__auditRun = [];
  return { count: list.length, modal: !!modal, visible: document.visibilityState };
}`;

/** Where the focus is after a Tab, and what is wrong with how it shows. */
const CHECK = `function () {
  ${HELPERS}
  for (const an of document.getAnimations()) { try { an.finish(); } catch (e) {} }
  const a = document.activeElement;
  if (!a || a === document.body || a === document.documentElement) return { at: -1, where: 'body', issues: [] };
  const issues = [];
  const modal = document.querySelector('[role=dialog][aria-modal=true]');
  if (modal && !modal.contains(a)) issues.push('2.4.3: focus left the open dialog for ' + label(a));
  const before = window.__auditSig.get(a);
  const now = window.__auditSigOf(a);
  if (before !== undefined && before === now) issues.push('2.4.7: nothing visible changes when it takes focus (' + now.split('#')[0].slice(0, 90) + (a.matches(':focus-visible') ? ', :focus-visible' : ', not :focus-visible') + ')');
  const s = getComputedStyle(a);
  if (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) {
    const got = ratio(rgba(s.outlineColor).slice(0, 3), backdrop(a.parentElement || a));
    if (got < 3) issues.push('1.4.11: the focus outline is ' + got.toFixed(2) + ':1 against what it sits on');
  }
  // 2.4.11: not entirely hidden. Five points across it; if none of them is the element or
  // inside it, something the page drew is on top of all of it.
  const b = a.getBoundingClientRect();
  if (b.width && b.height) {
    if (b.bottom < 0 || b.top > innerHeight || b.right < 0 || b.left > innerWidth) issues.push('2.4.11: focused but off screen');
    else {
      const inset = (v, lo, hi) => Math.min(Math.max(v, lo + 1), hi - 1);
      const pts = [[b.left + b.width / 2, b.top + b.height / 2], [b.left + 2, b.top + 2], [b.right - 2, b.top + 2], [b.left + 2, b.bottom - 2], [b.right - 2, b.bottom - 2]]
        .map(([x, y]) => [inset(x, 0, innerWidth), inset(y, 0, innerHeight)]);
      const hits = pts.map(([x, y]) => document.elementFromPoint(x, y));
      const visible = hits.some((h) => h && (h === a || a.contains(h) || h.contains(a)));
      if (!visible) issues.push('2.4.11: entirely behind ' + (hits[0] ? label(hits[0]) : 'nothing'));
    }
  }
  // 1.3.2 / 2.4.3: Tab follows the page's order, and CSS order can draw a block above one that
  // comes before it. The map's sheet on a phone did: the focus went down past locate and centre
  // and then back up to the filters drawn above them. So a stop must not sit above one reached
  // before it in the same column, in the page's own coordinates (scrolled boxes put back) --
  // any one, not only the last: centre is in the other column of its row, and judged against
  // it alone the climb back to the filters passed. Not judged: what is pinned (fixed, sticky),
  // which has no place in the flow, and a map's markers, which are placed by geography.
  const at = window.__auditList.indexOf(a);
  const pinned = (el) => {
    if (el.closest('.maplibregl-map')) return true;
    for (let n = el; n && n !== modal && n !== document.body; n = n.parentElement) if (/fixed|sticky/.test(getComputedStyle(n).position)) return true;
    return false;
  };
  let here = null;
  if (b.width && b.height && !pinned(a)) {
    let y = b.top, x = b.left;
    for (let n = a.parentElement; n; n = n.parentElement) { y += n.scrollTop; x += n.scrollLeft; }
    here = { at, top: y, left: x, right: x + b.width, label: label(a) };
  }
  // The run so far: it starts again where the order breaks (a wrap, a stop opened on the way,
  // something pinned).
  const run = window.__auditRun;
  // The same stop judged again, after a wait: judged against the ones before it, not itself.
  if (at >= 0 && run.length && run[run.length - 1].at === at) run.pop();
  const last = run[run.length - 1];
  if (!here || !last || at < 0 || at !== last.at + 1) run.length = 0;
  else {
    const over = run.find((s) => here.top < s.top - 8 && here.left < s.right && here.right > s.left);
    if (over) issues.push('2.4.3: this Tab stop is drawn ' + Math.round(over.top - here.top) + ' px above ' + over.label + ', which the focus reached before it, in the same column');
  }
  if (here) run.push(here);
  return { at, where: label(a), issues };
}`;

/**
 * A real Tab, as many times as there are things to reach and then some, through the
 * browser's own focus handling. Every stop is checked as it is reached; the ones never
 * reached are the 2.1.1 finding, and an open dialog has to keep the focus and give it back
 * on Escape.
 */
async function traverse(page: Session, dialog: boolean): Promise<{ findings: Finding[]; reached: number; of: number }> {
  const findings: Finding[] = [];
  await page.call(UNFOCUS);
  await sleep(300);
  const { count, modal, visible } = await page.call<{ count: number; modal: boolean; visible: string }>(RECORD);
  if (visible !== 'visible') findings.push({ kind: 'reach', where: 'page', detail: `the page is ${visible}: focus styles and frames are not what a reader gets` });
  const reached = new Set<number>();
  // Until every recorded stop has had the focus, with room for the ones a focus opens on its
  // way (a field's suggestions are Tab stops too), and a ceiling that a trap would hit.
  for (let i = 0; i < count * 2 + 20 && (reached.size < count || i < count); i++) {
    await press(page, 'Tab', 9);
    await sleep(60);
    // Judged at once, a map popup's controls too: the map brings a focused one into view in the
    // same task (VehicleLayer's keepClear). It waited 600 ms for an eased pan once, and on CI's
    // runner, short of frames, a pan can take longer than that to be drawn.
    let got = await page.call<{ at: number; where: string; issues: string[] }>(CHECK);
    // Inside a run Chrome sometimes withholds :focus-visible from a Tab into a time field, away
    // and back again included, where every reproduction outside one, and a screenshot, show it
    // given and the ring drawn. The question 2.4.7 asks is whether a keyboard focus shows, so
    // the state is put on the field the way DevTools' "force :focus-visible" does, and compared
    // again; a control with no focus style still fails.
    if (got.issues.some((i) => i.includes('not :focus-visible'))) {
      await page.send('DOM.getDocument', { depth: 0 });
      const { result } = await page.send<{ result: { objectId: string } }>('Runtime.evaluate', { expression: 'document.activeElement' });
      const { nodeId } = await page.send<{ nodeId: number }>('DOM.requestNode', { objectId: result.objectId });
      await page.send('CSS.enable');
      await page.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['focus', 'focus-visible'] });
      const forced = await page.call<{ at: number; where: string; issues: string[] }>(CHECK);
      await page.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] });
      got = { ...forced, issues: forced.issues.filter((i) => !i.startsWith('2.4.7')).concat(forced.issues.some((i) => i.startsWith('2.4.7')) ? [`2.4.7: nothing visible changes even with :focus-visible forced on it`] : []) };
    }
    if (got.at >= 0) reached.add(got.at);
    for (const issue of got.issues) findings.push({ kind: issue.startsWith('2.4.3') ? 'keyboard' : 'focus', where: got.where, detail: issue });
  }
  if (count && reached.size < count) {
    // The indices go in as an argument, not spliced into the code: CodeQL flagged the splice.
    // Only what is still on the page: a stop's row replaced at the board's 15 s refresh, its bus
    // gone, took its line's button with it, and the new one in its place is another element. The
    // old one was gone, not skipped, and the walk reported it missed in one run of two under load.
    const { missed, left, gone } = await page.call<{ missed: string[]; left: number; gone: number }>(
      `(seen) => { const out = window.__auditList.filter((el, i) => !seen.includes(i)); const left = out.filter((el) => el.isConnected);
        return { missed: left.slice(0, 6).map((el) => el.tagName.toLowerCase() + ' "' + ((el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)) + '"'), left: left.length, gone: out.length - left.length }; }`,
      [...reached],
    );
    if (left) findings.push({ kind: 'keyboard', where: missed.join(', '), detail: `2.1.1: Tab reached ${reached.size} of ${count - gone} focusable controls` });
  }
  if (dialog && !modal) findings.push({ kind: 'reach', where: 'dialog', detail: 'the dialog had closed before the keyboard reached it' });
  if (dialog && modal) {
    // The focus stays where the keyboard put it. Every open dialog put it back on its first
    // control whenever the page behind it re-rendered -- the map's clock, every 3 s -- so it is
    // left on the second control for longer than that tick and must still be there.
    await press(page, 'Tab', 9);
    await press(page, 'Tab', 9);
    const where = `(() => { const a = document.activeElement; return a ? a.tagName + ' ' + (a.getAttribute('aria-label') || a.textContent || '').trim().slice(0, 40) : ''; })()`;
    const before = await page.evaluate<string>(where);
    await sleep(3500);
    const later = await page.evaluate<string>(where);
    if (later !== before) findings.push({ kind: 'keyboard', where: before, detail: `2.4.3: with nothing pressed, the focus moved by itself to ${later}` });
    await press(page, 'Escape', 27);
    await sleep(400);
    const after = await page.evaluate<string>(
      `(() => { if (document.querySelector('[role=dialog][aria-modal=true]')) return 'the dialog is still open after Escape';
         const a = document.activeElement; return !a || a === document.body ? 'after Escape the focus fell to the page' : 'ok'; })()`,
    );
    if (after !== 'ok') findings.push({ kind: 'keyboard', where: 'dialog', detail: `2.1.2 / 2.4.3: ${after}` });
  }
  return { findings, reached: reached.size, of: count };
}

/* ------------------------------------------------------------------------------------- */
/* The states                                                                            */
/* ------------------------------------------------------------------------------------- */

/** In the page before every setup: find a control by what it says, type into a field, wait for something. */

/** The handful of interface words the setups look for, in the language of the pass. */
export const words = (d: typeof gl) => ({
  menu: d.nav.more,
  favourites: d.favourites.title,
  qr: d.search.qr,
  byLine: d.arrivals.viewByLine,
  atTime: d.arrivals.atTimeSummary,
  onMap: d.arrivals.map,
  boardMore: d.arrivals.moreActions,
  lineMore: d.lines.moreActions,
  lineFilter: d.lines.filter,
  lineNow: d.lines.when.now,
  lineNoneNow: d.lines.noneNow,
  lineSeeToday: d.lines.seeToday,
  nightClosedHead: d.nightBanner.closed('|', '|').split('|')[0],
  lineSearch: d.lines.searchLines,
  locate: d.stopHome.locate,
  scanHome: d.stopHome.scan,
  buses: d.map.layerBuses,
  stopsLayer: d.map.layerStops,
  routesLayer: d.map.layerRoutes,
  controls: d.map.controls,
  calculate: d.planner.calculate,
  depart: d.planner.timeModes.depart,
  gps: d.planner.useMyLocation,
  start: d.companion.start,
  yesOnIt: d.companion.yesOnIt,
  clearRecent: d.stopHome.clearRecent,
  undoClear: d.planner.undoClear,
  alerts: d.menu.alerts,
  allNormal: d.fares.normalStatusTitle,
  notChecked: d.fares.unknownStatusTitle,
  checkedNone: d.fares.checked(0),
  scan: d.qr.scanBtn,
  operatorSays: d.arrivals.operatorSaysTitle,
  feedback: d.menu.reportProblem,
  notDoor4: d.search.notThisDoor('4'),
  used: d.search.used,
  eraseAll: d.settings.eraseAll,
  erased: d.settings.erased,
  undo: d.planner.undoClear,
  pickOnMap: d.planner.pickOnMap,
  useAsDestination: d.planner.useAsDestination,
});
type Words = ReturnType<typeof words>;
export const DICT: Record<Lang, typeof gl> = { gl, es, en };

export interface State {
  screen: 'paradas' | 'linhas' | 'mapa' | 'ruta' | 'avisos' | 'tarifas' | 'axustes';
  name: string;
  /** In the page; returns true, or what could not be found. Gets the interface words as T. */
  setup?: string;
  query?: string;
  stored?: Record<string, string>;
  geo?: 'granted' | 'denied';
  api?: Api;
  night?: boolean;
  phoneOnly?: boolean;
  desktopOnly?: boolean;
  /** An aria-modal dialog is open: Tab must stay in it, Escape must close it and hand the focus back. */
  dialog?: boolean;
  /** In the page, after the probes: what this state has to announce. Returns the failures. */
  expect?: string;
  /** In the page, after the probes: what PRIVACY.md, DATA.md or SECURITY.md promise of this state. Returns the failures. */
  promise?: string;
  /** After the setup, a real tap -- at the centre of the map, or on a bus -- which the map answers and a scripted click does not. */
  tap?: 'mapCentre' | 'bus';
}

const savedBoard = `const card = document.querySelector('main ul li button');
  if (!card) return 'no saved stop on the home screen'; card.click();
  if (!(await until(() => document.querySelector('main h2') && /\\d/.test(document.querySelector('main').textContent)))) return 'the board never drew';
  await pause(500);`;
/** The origin «Praza Maior / Concello», picked from its suggestions; leaves o, d and pick for what follows. */
const fromPraza = `const o = document.getElementById('input-origin-query'), d = document.getElementById('input-dest-query');
  if (!o || !d) return 'no planner fields';
  fill(o, 'Praza Maior'); await pause(500); await steady(() => o.parentElement.textContent);
  // The stop by its name, not the first suggestion: the places arrive after the stops, and
  // whether "Hospital Lucus Augusti" or "HULA (Ent. Principal)" came first depended on load.
  const pick = (field, name, loose) => [...field.parentElement.querySelectorAll('button')].find((b) => b.textContent.includes(name)) || [...field.parentElement.querySelectorAll('button')].find((b) => loose.test(b.textContent));
  let opt = pick(o, 'Praza Maior / Concello', /Praza Maior/i); if (opt) { opt.click(); await pause(300); }`;
/** «Escoller no mapa» pressed, and the picker up: its map drawn and a point named under the pin. */
const picking = `if (!press(seeText(T.pickOnMap))) return 'no way to pick a point on the map';
  const use = () => all().find((b) => b.textContent.trim() === T.useAsDestination && !b.disabled);
  if (!(await until(() => document.querySelector('[role=dialog][aria-modal=true] .maplibregl-map[data-idle]') && use(), 15000))) return 'the picker never drew its map or named its point';
  await pause(400);`;
const planned = `${fromPraza}
  fill(d, 'HULA'); await pause(500); await steady(() => d.parentElement.textContent);
  opt = pick(d, 'HULA (Ent. Principal)', /HULA/i); if (opt) { opt.click(); await pause(300); }
  // Picking a suggestion only fills its field: «Calcular ruta» asks. The answer's own figure, not
  // its column, which is always there: read before the press was rendered, the column said
  // "answered" while the planner had not started, and a busy machine left no ride button yet.
  if (!press(seeText(T.calculate))) return 'no calculate button';
  if (!(await until(() => document.querySelector('main [tabindex="-1"] .figure') && !document.querySelector('[aria-busy="true"]')))) return 'no answer';
  await pause(1200);`;

/**
 * The fixtures carry one operator notice and one council press note. DATA.md: the council's
 * notes are press releases, not incidents, so the count of notices the navigation shows is one.
 */
const ONE_INCIDENT = `const counts = [...document.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label')).filter((l) => l.includes(T.alerts + ': ')).map((l) => Number(l.slice(l.lastIndexOf(': ') + 2)));
  if (!counts.length) return ['nothing shows the count of notices, so the count was not looked at'];
  return counts.every((n) => n === 1) ? [] : ['one operator notice and one council press note are counted ' + counts.join(', ') + ': a press note is not an incident (DATA.md)'];`;
/** The stops near a position, each with its walk: "~240 m". */
const NEAR_LIST = `/~\\s?\\d+\\s?m(?![a-z])/i.test(document.querySelector('main').innerText)`;

export const STATES: State[] = [
  { screen: 'paradas', name: 'inicio', promise: ONE_INCIDENT },
  { screen: 'paradas', name: 'gardadas', stored: REGULAR },
  {
    screen: 'paradas',
    name: 'busca',
    setup: `const i = document.getElementById('site-search'); if (!i) return 'no search box'; fill(i, 'catedral'); await pause(900); return true;`,
    expect: `const s = document.querySelector('header [role=status]'); return s && s.textContent.trim() ? [] : ['the result kinds are not in a live region'];`,
  },
  {
    // A street and a number fetch the doors, a file of their own: «raina 4» has no 4, and says so.
    screen: 'paradas',
    name: 'busca portal',
    setup: `const i = document.getElementById('site-search'); if (!i) return 'no search box'; fill(i, 'raina 4'); await pause(1500); return true;`,
    expect: `return document.querySelector('header').innerText.includes(T.notDoor4) ? [] : ['a street and a number found no door, or did not say the 4 is missing'];`,
  },
  {
    // What the reader used before goes first, with the clock: the door of a recent trip comes
    // back at its street's words, its file fetched for it, and a stop seen lately leads its kind.
    screen: 'paradas',
    name: 'busca usada',
    stored: USED,
    setup: `const i = document.getElementById('site-search'); if (!i) return 'no search box'; fill(i, 'raíña'); await pause(1500); return true;`,
    expect: `const t = document.querySelector('header').innerText, fails = [];
      if (!t.includes('Rúa da Raíña, 12')) fails.push('the door of a recent trip is not among the places');
      if (!t.includes(T.used)) fails.push('a row used before does not say so');
      return fails;`,
  },
  {
    screen: 'paradas',
    name: 'busca baleira',
    setup: `const i = document.getElementById('site-search'); if (!i) return 'no search box'; fill(i, 'zzqx'); await pause(900); return true;`,
    expect: `const s = document.querySelector('header [role=status]'); return s && s.textContent.trim() ? [] : ['"nothing matches" is not in a live region'];`,
  },
  { screen: 'paradas', name: 'parada', stored: REGULAR, setup: `${savedBoard} return true;` },
  // A phone keeps a board's actions in the sheet its ⋯ opens, above the tabs.
  { screen: 'paradas', name: 'parada accions', phoneOnly: true, stored: REGULAR, dialog: true, setup: `${savedBoard} if (!press(byLabel(T.boardMore))) return 'no more-actions button'; await pause(500); return true;` },
  {
    screen: 'paradas',
    name: 'parada por linha',
    stored: REGULAR,
    setup: `${savedBoard} if (!press(seeText(T.byLine))) return 'no by-line toggle'; await pause(500); return true;`,
  },
  {
    screen: 'paradas',
    name: 'parada outra hora',
    stored: REGULAR,
    setup: `${savedBoard} const s = seeText(T.atTime); if (!s) return 'no time disclosure'; s.click(); await pause(300);
      const t = document.querySelector('main input[type=time]'); if (!t) return 'no time field'; fill(t, '23:59'); await pause(700); return true;`,
  },
  { screen: 'paradas', name: 'parada qr', query: '?parada=uilP', setup: `if (!(await until(() => /HULA/.test(document.querySelector('main').textContent)))) return 'the operator block never drew'; return true;` },
  {
    screen: 'paradas',
    name: 'preto',
    geo: 'granted',
    setup: `if (!press(seeText(T.locate))) return 'no locate button'; if (!(await until(() => document.querySelectorAll('main ul li').length > 2))) return 'no nearby list';
      if (!(await until(() => document.querySelector('main .map-rank')))) return 'the small map drew no stop'; await pause(1500); return true;`,
    // On a phone nothing tied a dot to its row: five grey dots alike, their names in labels only
    // a mouse opens. Each stop carries its place by distance, the same on the map and the list.
    // Each list against the map of its own section: on a wide screen the list is drawn twice.
    expect: `const numbers = (root, sel) => [...root.querySelectorAll(sel)].map((e) => e.textContent.trim()).join(' ');
      const lists = [...document.querySelectorAll('main ul')].filter((u) => u.querySelector('.stop-rank-row') && u.getClientRects().length);
      const out = [];
      let compared = 0;
      for (const list of lists) {
        const map = list.parentElement.querySelector('.maplibregl-map');
        if (!map) continue;
        compared++;
        const onMap = numbers(map, '.map-rank'), onList = numbers(list, '.stop-rank-row');
        const inOrder = onMap.split(' ').map((_, i) => i + 1).join(' ');
        if (onMap !== inOrder) out.push('the stops on the small map are numbered ' + onMap + ', not ' + inOrder + ' by distance');
        if (onMap !== onList) out.push('the small map numbers its stops ' + onMap + ' and its list ' + onList + ': a dot and its row must carry the same number');
      }
      if (!compared) out.push('no list of nearby stops stands beside a drawn map, so their numbers were not compared');
      return out;`,
    promise: `return ${NEAR_LIST} ? [] : ['the stops near a position given show no walk, so the refusal below proves nothing'];`,
  },
  {
    screen: 'paradas',
    name: 'preto denegado',
    geo: 'denied',
    setup: `if (!press(seeText(T.locate))) return 'no locate button'; if (!(await until(() => document.querySelector('main [role=alert]')))) return 'no error shown'; return true;`,
    expect: `const a = document.querySelector('main [role=alert]'); return a && a.textContent.trim() ? [] : ['the refusal is not announced'];`,
    // The stops screen never guesses where you are: a refusal is said, not answered from the centre of Lugo.
    promise: `return ${NEAR_LIST} ? ['with the position refused the screen lists stops near somewhere: it guessed'] : [];`,
  },
  { screen: 'paradas', name: 'menu', phoneOnly: true, dialog: true, setup: `if (!press(byLabel(T.menu))) return 'no menu button'; await pause(500); return true;` },
  { screen: 'paradas', name: 'favoritos', stored: REGULAR, dialog: true, setup: `if (!press(byLabel(T.favourites))) return 'no favourites button'; await pause(500); return true;` },
  { screen: 'paradas', name: 'favoritos baleiro', dialog: true, setup: `if (!press(byLabel(T.favourites))) return 'no favourites button'; await pause(500); return true;` },
  { screen: 'paradas', name: 'qr', dialog: true, setup: `if (!press(qrButton())) return 'no QR button'; await pause(500); return true;` },
  // The scanner low on the home, beside «Preto de min», with saved stops too: it was only on the empty home.
  { screen: 'paradas', name: 'qr desde a portada', stored: REGULAR, dialog: true, setup: `if (!press(seeText(T.scanHome))) return 'no scan button on the home'; await pause(500); return true;` },
  {
    screen: 'paradas',
    name: 'qr erro',
    dialog: true,
    setup: `if (!press(qrButton())) return 'no QR button'; await pause(400);
      const i = document.getElementById('qr-manual-input'); if (!i) return 'no code field'; fill(i, 'zzqx');
      i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await pause(400); return true;`,
    expect: `const i = document.getElementById('qr-manual-input'); const out = [];
      const live = [...document.querySelectorAll('[role=alert], [role=status], [aria-live]')].some((n) => n.textContent.trim());
      if (!live) out.push('the "not found" error is not announced');
      if (!i || i.getAttribute('aria-invalid') !== 'true') out.push('the code field does not say it is invalid');
      const by = i && i.getAttribute('aria-describedby'); if (!by || !document.getElementById(by)) out.push('the error is not tied to the field');
      return out;`,
  },
  { screen: 'linhas', name: 'lista' },
  { screen: 'linhas', name: 'filtro', phoneOnly: true, dialog: true, setup: `if (!press(byLabel(T.lineFilter))) return 'no filter button'; await pause(500); return true;` },
  {
    screen: 'linhas',
    name: 'linha accions',
    phoneOnly: true,
    dialog: true,
    setup: `const c = document.querySelector('main [id^="line-card-"]'); if (!c) return 'no line card'; c.click(); await pause(1000);
      if (!press(byLabel(T.lineMore))) return 'no more-actions button'; await pause(500); return true;`,
  },
  {
    screen: 'linhas',
    name: 'linha aberta',
    setup: `const c = document.querySelector('main [id^="line-card-"]'); if (!c) return 'no line card'; c.click(); await pause(1000); return true;`,
  },
  // A line's page on a phone shows its stops first, and these two on their tabs.
  ...(['departures', 'info'] as const).map((view, i) => ({
    screen: 'linhas' as const,
    name: ['saídas', 'información'][i],
    phoneOnly: true,
    setup: `document.getElementById('line-card-1.1').click(); await pause(900); const tab = document.querySelectorAll('#line-views button')[${i + 1}]; if (!tab) return 'no tabs on the line'; tab.click(); await pause(500); return tab.getAttribute('aria-pressed') === 'true' ? true : 'the ${view} tab did not open';`,
  })),
  { screen: 'linhas', name: 'hula', setup: `const a = document.querySelector('main a[href$="/hula/"]'); if (!a) return 'no link to the hospital'; a.click(); await pause(1000); return document.querySelector('main ol') ? true : 'no times'; ` },
  {
    screen: 'linhas',
    name: 'busca baleira',
    setup: `const i = [...document.querySelectorAll('input')].find((x) => x.getClientRects().length && (x.id === 'search-line-input' || x.getAttribute('aria-label') === T.lineSearch)); if (!i) return 'no line search'; fill(i, 'zzqx'); await pause(500); return true;`,
  },
  { screen: 'mapa', name: 'mapa' },
  // The buses start hidden; switched on, the map carries the sentence that they are the
  // timetable's, and that sentence and its close button are measured like everything else.
  {
    screen: 'mapa',
    name: 'buses',
    // Waited for, as a reader waits for it: the panel draws once the map has, and looked for once
    // it was missing in one run of two with the machine busy, there on the screen a moment later.
    setup: `const b = () => [...document.querySelectorAll('button[aria-pressed]')].find((x) => x.textContent.trim() === T.buses);
      if (!(await until(b))) return 'no buses layer button'; b().click(); await pause(900); return true;`,
  },
  // A bus tapped: its popup, with the line, the next stop and the sentence that says the
  // position is the timetable's, and a button to the line.
  {
    screen: 'mapa',
    name: 'bus aberto',
    setup: `const b = () => [...document.querySelectorAll('button[aria-pressed]')].find((x) => x.textContent.trim() === T.buses);
      if (!(await until(b))) return 'no buses layer button'; b().click(); await pause(1500); return true;`,
    tap: 'bus',
  },
  { screen: 'mapa', name: 'filtros', phoneOnly: true, dialog: true, setup: `if (!(await until(() => seeText(T.controls)))) return 'no controls button'; press(seeText(T.controls)); await pause(600); return true;` },
  // A stop opened on the map: the board sends the map to its stop, which is then at the
  // centre, and a click there on the map's canvas is what a tap on the stop is. Once the map
  // has drawn it (data-idle, held for a moment): after a fixed 2.5 s the throttled phone's
  // tap came, in three passes of four, before the stops had been processed and drawn.
  {
    screen: 'paradas',
    name: 'mapa ficha',
    stored: REGULAR,
    dialog: true,
    setup: `${savedBoard} if (!(await boardMap())) return 'no map button';
      const drawn = () => [...document.querySelectorAll('.maplibregl-map')].some((m) => m.getBoundingClientRect().width > 300 && m.dataset.idle);
      if (!(await until(drawn, 15000))) return 'the map never finished drawing';
      await pause(600);
      if (!(await until(drawn, 5000))) return 'the map never finished drawing';
      return true;`,
    tap: 'mapCentre',
  },
  { screen: 'ruta', name: 'baleiro' },
  {
    // On a computer the same map is beside the form until a trip is asked for.
    screen: 'ruta',
    name: 'mapa ao carón',
    desktopOnly: true,
    setup: `if (!(await until(() => document.querySelector('main .maplibregl-map[data-idle]'), 15000))) return 'no map beside the form'; await pause(400); return true;`,
  },
  {
    // On a phone Ruta is one sheet over the city's map and its stops, a recent trip under the
    // fields; the map is built a moment after the screen, so the state waits for it.
    screen: 'ruta',
    name: 'baixa',
    phoneOnly: true,
    stored: { 'urbanos-lugo-recent-routes': JSON.stringify([{ from: 'Praza Maior', to: 'HULA' }]) },
    setup: `if (!document.getElementById('btn-plan-when')) return 'the planner is not a sheet over the map';
      if (!(await until(() => document.querySelector('.maplibregl-map[data-idle]'), 15000))) return 'the map behind never drew'; await pause(400); return true;`,
  },
  { screen: 'ruta', name: 'alfinete', dialog: true, setup: `${picking} return true;` },
  {
    // A trip to the point under the pin: the destination field says its door, and the answer comes.
    screen: 'ruta',
    name: 'ao punto',
    setup: `${fromPraza} ${picking} press(use());
      if (!(await until(() => !document.querySelector('[role=dialog][aria-modal=true]') && d.value))) return 'the picked point never reached the destination';
      if (!press(seeText(T.calculate))) return 'no calculate button';
      if (!(await until(() => document.querySelector('main [tabindex="-1"] .figure') && !document.querySelector('[aria-busy="true"]')))) return 'no answer to the picked point';
      await pause(1200); return true;`,
  },
  {
    screen: 'ruta',
    name: 'suxestions',
    setup: `const o = document.getElementById('input-origin-query'); if (!o) return 'no origin field'; fill(o, 'Praza'); await pause(700);
      if (!o.parentElement.querySelector('button + div button, div.absolute button')) return 'no suggestions'; return true;`,
    expect: `const s = [...document.querySelectorAll('main [role=status]')].some((n) => n.textContent.trim()); return s ? [] : ['the number of suggestions is not announced'];`,
  },
  // A short list, three rows: axe calls the destination field under it partially obscured, which
  // 2.5.8 exempts (see axe()). With the eight of «Praza» axe says nothing, so this is the state
  // where the exemption is at work.
  {
    screen: 'ruta',
    name: 'suxestions curtas',
    setup: `const o = document.getElementById('input-origin-query'); if (!o) return 'no origin field'; fill(o, 'raíña'); await pause(700);
      if (!o.parentElement.querySelector('button + div button, div.absolute button')) return 'no suggestions'; return true;`,
  },
  {
    // The pole seen lately first among the three of its name, with the clock and its words for the ear.
    screen: 'ruta',
    name: 'suxestions usadas',
    stored: USED,
    setup: `const o = document.getElementById('input-origin-query'); if (!o) return 'no origin field'; fill(o, 'ranchos'); await pause(700);
      if (!o.parentElement.querySelector('div.absolute button')) return 'no suggestions'; return true;`,
    expect: `const first = document.getElementById('input-origin-query').parentElement.querySelector('div.absolute button');
      return first && first.textContent.includes(${JSON.stringify(USED_POLE)}) && first.textContent.includes(T.used) ? [] : ['the pole seen lately is not the first suggestion, or does not say it was used'];`,
  },
  { screen: 'ruta', name: 'planificada', setup: `${planned} return true;` },
  {
    // 3.3.4 and 2.4.3: "Borrar" wiped the recent routes with no way back, and the button that
    // had the focus went with the list.
    screen: 'ruta',
    name: 'recentes borradas',
    stored: { 'urbanos-lugo-recent-routes': JSON.stringify([{ from: 'Praza Maior', to: 'HULA' }, { from: 'Estación de autobuses', to: 'Campus' }]) },
    setup: `if (!press(all().find((b) => b.textContent.trim() === T.clearRecent))) return 'no button to clear the recent routes'; await pause(400); return true;`,
    expect: `const a = document.activeElement, fails = [];
      if (!a || a.textContent.trim() !== T.undoClear) fails.push('after clearing the recent routes the focus is not on the way back, but on ' + (a ? a.tagName + ' ' + a.textContent.trim().slice(0, 30) : 'nothing'));
      if (![...document.querySelectorAll('main [role=status]')].some((n) => n.textContent.trim())) fails.push('clearing the recent routes is not announced');
      return fails;`,
  },
  { screen: 'ruta', name: 'hora', setup: `await openWhen(); if (!press(seeText(T.depart))) return 'no depart-at mode'; await pause(400); return document.querySelector('#plan-when input[type=time]') ? true : 'no time field';` },
  {
    screen: 'ruta',
    name: 'sen ruta',
    setup: `const o = document.getElementById('input-origin-query'), d = document.getElementById('input-dest-query'); if (!o || !d) return 'no planner fields';
      fill(o, 'zzqx'); fill(d, 'zzqy'); await pause(300); if (!press(seeText(T.calculate))) return 'no calculate button'; await pause(1500); return true;`,
  },
  {
    screen: 'ruta',
    name: 'gps denegado',
    geo: 'denied',
    setup: `if (!press(byLabel(T.gps))) return 'no GPS button'; if (!(await until(() => document.querySelector('main [role=alert]')))) return 'no refusal shown'; return true;`,
  },
  {
    screen: 'ruta',
    name: 'viaxe',
    geo: 'granted',
    setup: `${planned} const s = all().find((b) => b.textContent.trim() === T.start); if (!s) return 'no ride button'; s.click();
      if (!(await until(() => document.querySelector('main ol')))) return 'the ride screen never drew'; await pause(1200); return true;`,
  },
  {
    // On the bus: the clock forty minutes on, past the departure, and "Si, vou nel" answered.
    // The one screen where a stop pulses; motion() measures 2.2.2 on it.
    screen: 'ruta',
    name: 'a bordo',
    geo: 'granted',
    setup: `${planned} const s = all().find((b) => b.textContent.trim() === T.start); if (!s) return 'no ride button'; s.click();
      if (!(await until(() => document.querySelector('main ol')))) return 'the ride screen never drew';
      window.__auditLater(40 * 60000);
      const yes = () => all().find((b) => b.textContent.trim() === T.yesOnIt);
      if (!(await until(yes, 20000))) return 'the ride never asked whether the bus was caught'; press(yes());
      if (!(await until(() => document.querySelector('.live-dot')))) return 'no stop is next on the bus'; await pause(600); return true;`,
  },
  { screen: 'avisos', name: 'avisos' },
  { screen: 'avisos', name: 'sen avisos', api: 'quiet' },
  { screen: 'avisos', name: 'servidor caido', api: 'down', setup: `await pause(800); return true;` },
  { screen: 'avisos', name: 'sen rede', api: 'offline', setup: `await pause(2500); return true;` },
  // The copy of an hour ago says there is nothing, and the server that the operator could not be
  // read: it had the green tick, before any answer too.
  {
    screen: 'avisos',
    name: 'operador caido',
    api: 'unread',
    setup: `const main = document.querySelector('main'); let claimed = false;
      if (!(await until(() => { claimed ||= main.textContent.includes(T.allNormal); return main.textContent.includes(T.notChecked); }))) return 'nothing says the notices could not be checked';
      await pause(300); window.__claimed = claimed; return true;`,
    expect: `return window.__claimed || document.querySelector('main').textContent.includes(T.allNormal) ? ['with the operator unread, the screen says all is normal'] : [];`,
  },
  // Woken after the night: the app asks by itself, what was answered before no longer says how
  // things are now, and only what the reader asked is announced.
  {
    screen: 'avisos',
    name: 'unha noite despois',
    api: 'unread',
    setup: `const main = document.querySelector('main'), said = () => main.querySelector('[role=status]').textContent.trim();
      if (!(await until(() => main.textContent.includes(T.notChecked)))) return 'nothing says the notices could not be checked';
      document.getElementById('sync-alerts-btn').click();
      if (!(await until(() => said() === T.checkedNone && main.textContent.includes(T.allNormal)))) return 'the check the reader asked for is not announced';
      const asks = () => performance.getEntriesByType('resource').filter((e) => e.name.endsWith('/api/alerts')).length, before = asks();
      window.__auditLock(13 * 3600000); await pause(500);
      if (main.textContent.includes(T.allNormal)) return 'an answer half a day old still says all is normal';
      if (!(await until(() => asks() > before))) return 'half a day later nothing was asked';
      await pause(300); return true;`,
    expect: `return document.querySelector('main [role=status]').textContent.trim() ? ['what the reader did not ask is announced'] : [];`,
  },
  {
    screen: 'avisos',
    name: 'comprobando',
    api: 'slow',
    setup: `await pause(3500); const b = document.getElementById('sync-alerts-btn'); if (!b) return 'no refresh button'; b.focus(); b.click(); await pause(300); return true;`,
    expect: `return [...document.querySelectorAll('main [role=status], main [aria-live]')].some((n) => n.textContent.trim()) ? [] : ['the check in progress is not announced'];`,
  },
  { screen: 'tarifas', name: 'tarifas' },
  // The settings with something kept: the counts, the code for another phone and the one button that clears it all.
  { screen: 'axustes', name: 'axustes', stored: REGULAR },
  {
    // Cleared: the four lists gone from the device, the same button now undoing it, and said to the ear.
    screen: 'axustes',
    name: 'borrado',
    stored: REGULAR,
    setup: `if (!press(seeText(T.eraseAll))) return 'no erase button'; await pause(400); return true;`,
    expect: `const fails = [];
      if (['urbanos_lugo_fav_stops', 'urbanos_lugo_fav_lines', 'urbanos-lugo-recent-stops'].some((k) => localStorage.getItem(k) !== null)) fails.push('a list is still on the device after clearing it all');
      if (document.activeElement?.textContent.trim() !== T.undo) fails.push('the focus is not on the button, turned to undo');
      if (![...document.querySelectorAll('main [role=status]')].some((n) => n.textContent.includes(T.erased))) fails.push('clearing it all is not announced');
      return fails;`,
  },
  // The feedback form, sent empty: the dialog and its error in one state. It shipped with no state
  // of its own, the one dialog the audit never opened. Nothing is sent: the length is checked first.
  {
    screen: 'tarifas',
    name: 'aviso',
    dialog: true,
    setup: `if (!press(seeText(T.feedback))) return 'no feedback button'; await pause(400);
      const send = document.querySelector('[role=dialog] button[type=submit]'); if (!send) return 'no send button'; send.click(); await pause(400); return true;`,
    expect: `const f = document.getElementById('feedback-message'); const out = [];
      const a = document.querySelector('[role=dialog] [role=alert]'); if (!a || !a.textContent.trim()) out.push('the "too short" error is not announced');
      if (!f || f.getAttribute('aria-invalid') !== 'true') out.push('the message field does not say it is invalid');
      const by = f && f.getAttribute('aria-describedby'); if (!by || !document.getElementById(by)) out.push('the error is not tied to the field');
      return out;`,
  },
  { screen: 'paradas', name: 'noite', night: true, stored: REGULAR },
  { screen: 'paradas', name: 'noite parada', night: true, stored: REGULAR, setup: `${savedBoard} return true;` },
  { screen: 'ruta', name: 'noite planificada', night: true, setup: `${planned} return true;` },
  // «Now» at night keeps no line: the list says why, when the first leaves, and offers today's.
  {
    screen: 'linhas',
    name: 'agora de noite',
    phoneOnly: true,
    night: true,
    setup: `if (!press(byLabel(T.lineFilter))) return 'no filter button'; await pause(500);
      const inSheet = all().filter((e) => e.closest('[role=dialog]'));
      if (!press(inSheet.find((e) => (e.textContent || '').trim().startsWith(T.lineNow + ' ')))) return 'no «now» choice';
      await pause(200);
      if (!press(document.querySelector('[role=dialog] .btn-primary'))) return 'no button to show the lines';
      await pause(500);
      if (!document.querySelector('main').innerText.includes(T.lineNoneNow)) return 'the empty list does not say why';
      // The night banner says when the first bus goes; the empty list said it again under it.
      if (document.body.innerText.split(T.nightClosedHead).length !== 2) return 'the first bus is said other than once';
      return seeText(T.lineSeeToday) ? true : 'no way on to today';`,
  },
];

/* ------------------------------------------------------------------------------------- */
/* Running a state                                                                       */
/* ------------------------------------------------------------------------------------- */

export interface Pass {
  name: string;
  desktop: boolean;
  lang: Lang;
  themes: Theme[];
  /** Tab through it and the layouts: the two Galician passes, which carry every state. */
  deep: boolean;
}

interface Result {
  pass: string;
  state: string;
  theme: Theme;
  findings: Finding[];
  measured: number;
  named: number;
  tightest: number;
  axePassed: number;
  review: string[];
  title: string;
  nav: string;
  focus?: { reached: number; of: number };
}

export const noise = /\[vite\]|React DevTools|Download the React/;
/** What refusing every other host makes the page say, which is this audit's doing and not the app's. */
export const refused = /ERR_BLOCKED_BY_CLIENT|ERR_INTERNET_DISCONNECTED|Failed to fetch|AJAXError|NetworkError|status code 500|500 \(Internal Server Error\)/;

export interface Worker {
  page: Session;
  api: Api;
  logged: string[];
  thrown: string[];
  /** Requests for the operator's minutes behind a pole's QR, since the state began. */
  agora: number;
}

export async function worker(browser: Browser): Promise<Worker> {
  // Isolated: the pages run side by side and one origin's storage is shared by every page in
  // a context, so one state's preparation cleared another's saved stops and language mid-load.
  const page = await browser.newPage(true);
  const w: Worker = { page, api: 'incidents', logged: [], thrown: page.uncaught(), agora: 0 };
  await guard(page, () => w.api, (url) => void (url.pathname.endsWith('/agora') && w.agora++));
  await page.onNewDocument(PREPARE);
  // AUDIT_RUNNER=1, a machine like CI's (cdp.ts takes away the mouse, DAY above is read on UTC):
  // the page on UTC too. The journeys set their phones to Lugo's zone over it. Not a slower CPU:
  // the runner's scripts run at speed, it is its frames that are few, and four times slower gave
  // ten findings the runner never did, mid-scroll and mid-fade.
  if (process.env.AUDIT_RUNNER) await page.send('Emulation.setTimezoneOverride', { timezoneId: 'UTC' });
  // Focus as if the window were in front: :focus-visible is off in a page that thinks it is
  // in the background, and four of these run side by side.
  await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  page.on('Runtime.consoleAPICalled', (p) => {
    const kind = String(p.type);
    if (kind !== 'error' && kind !== 'warning') return;
    const text = ((p.args as { value?: unknown; description?: string }[]) ?? [])
      .map((a) => (a.value !== undefined ? String(a.value) : (a.description ?? '')))
      .join(' ')
      .replace(/\s+/g, ' ')
      .slice(0, 220);
    if (!noise.test(text)) w.logged.push(`${kind}: ${text}`);
  });
  page.on('Log.entryAdded', (p) => {
    const entry = p.entry as { level: string; text: string; url?: string };
    if (entry.level === 'error' && !refused.test(`${entry.text} ${entry.url ?? ''}`)) w.logged.push(`log: ${entry.text.slice(0, 200)}`);
  });
  await page.send('Log.enable');
  return w;
}

/**
 * Loads a state and does what a person does to get there: the setup, then the tap. What it
 * could not reach comes back as findings; null if the app never drew at all. Shared with
 * visualDiff.ts, which photographs each state instead of measuring it, on a frozen clock and
 * with reduced motion, so nothing is caught on its way.
 */
export async function reach(w: Worker, pass: Pass, state: State, frozen = false, media: { name: string; value: string }[] = []): Promise<Finding[] | null> {
  const { page } = w;
  w.api = state.api ?? 'incidents';
  w.logged.length = w.thrown.length = w.agora = 0;
  await page.send('Emulation.setDeviceMetricsOverride', pass.desktop ? DESKTOP : PHONE);
  await page.send('Emulation.setEmulatedMedia', { features: media });
  const prepared: Prepared = {
    clock: state.night ? NIGHT : DAY,
    stored: { ...(state.stored ?? {}), 'urbanos-lugo-lang': pass.lang, 'urbanos-lugo-theme': pass.themes[0] },
    geo: state.geo ?? 'none',
    at: LUGO_CENTER,
    frozen,
  };
  const path = state.screen === 'paradas' ? '' : `${state.screen}/`;
  // Through a blank page: two states on the same address differ only in the fragment, and a
  // fragment change is not a navigation -- no new document, no load event, no preparation.
  await page.goto('about:blank');
  await page.goto(`${BASE}/${path}${state.query ?? ''}#audit=${encodeURIComponent(JSON.stringify(prepared))}`);
  const findings: Finding[] = [];
  try {
    await page.waitFor('document.querySelector("main h1")', 15_000);
  } catch {
    return null;
  }
  await sleep(state.screen === 'mapa' ? 1800 : 900);
  if (state.setup) {
    const got = await page.call<true | string>(`async function (T) {${REACH}${state.setup}}`, words(DICT[pass.lang]));
    if (got !== true) findings.push({ kind: 'reach', where: label(state), detail: String(got) });
    await sleep(500);
  }
  // A setup that says it opened a dialog and did not leaves the page under the dialog's name,
  // and every measure of it passes: the map's sheet did, for as long as the state existed.
  const modalOpen = `!!document.querySelector('[role=dialog][aria-modal=true]')`;
  if (state.dialog && !state.tap && !findings.length && !(await page.evaluate<boolean>(modalOpen))) findings.push({ kind: 'reach', where: label(state), detail: 'no dialog is open after the setup' });
  if (state.tap && !findings.length) {
    // The centre of the map, where the stop the board sent it to sits; or the middle of a bus
    // that is wholly on the map and not under one of the buttons that float on it.
    const box = await page.evaluate<{ x: number; y: number } | null>(
      state.tap === 'mapCentre'
        ? `(() => { const m = [...document.querySelectorAll('.maplibregl-map')].find((e) => e.getBoundingClientRect().width > 300); if (!m) return null; const b = m.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`
        : `(() => { const m = [...document.querySelectorAll('.maplibregl-map')].find((e) => e.getBoundingClientRect().width > 300); if (!m) return null; const mb = m.getBoundingClientRect();
             for (const bus of document.querySelectorAll('.custom-bus-marker')) { const b = bus.getBoundingClientRect(); const x = b.left + b.width / 2, y = b.top + b.height / 2;
               if (b.left > mb.left + 60 && b.right < mb.right - 60 && b.top > mb.top + 80 && b.bottom < mb.bottom - 80) { const hit = document.elementFromPoint(x, y); if (hit && bus.contains(hit)) return { x, y }; } }
             return null; })()`,
    );
    if (box) {
      await mouse(page, 'mouseMoved', box.x, box.y);
      await mouse(page, 'mousePressed', box.x, box.y);
      await mouse(page, 'mouseReleased', box.x, box.y);
    }
    try {
      // The stop sheet is drawn beside the map's container, inside the map's card, not inside the map.
      await page.waitFor(state.tap === 'mapCentre' ? `document.querySelector('[role=dialog][aria-modal=true]')` : `document.querySelector('.maplibregl-popup:not(.map-hover-label)')`, 5000);
      await sleep(500);
    } catch {
      findings.push({ kind: 'reach', where: label(state), detail: state.tap === 'mapCentre' ? 'the stop sheet never opened' : box ? 'the bus popup never opened' : 'no bus wholly on the map to tap' });
    }
  }
  return findings;
}

async function runState(w: Worker, pass: Pass, state: State): Promise<Result[]> {
  const { page } = w;
  const findings = await reach(w, pass, state);
  if (!findings) return [{ pass: pass.name, state: label(state), theme: pass.themes[0], findings: [{ kind: 'reach', where: label(state), detail: 'the app never drew' }], measured: 0, named: 0, tightest: Infinity, axePassed: 0, review: [], title: '', nav: '' }];

  const results: Result[] = [];
  for (const theme of pass.themes) {
    if (theme !== pass.themes[0]) {
      // The app's own switch does exactly this, without a reload: the class on <html>, which
      // every token and the map's palette follow. Then a pause, because a colour caught
      // mid-transition reads as a contrast failure that nobody sees.
      await page.evaluate(`document.documentElement.classList.toggle('dark', ${theme === 'dark'})`);
      await sleep(250);
    }
    await page.call(SETTLE);
    const probe = await page.call<{ findings: Finding[]; measured: number; named: number; tightest: { ratio: number }; title: string; nav: string }>(PROBE, pass.lang);
    const a = await axe(page);
    const own: Finding[] = [...(theme === pass.themes[0] ? findings : []), ...probe.findings, ...a.findings];
    await keepEvidence(page, `${pass.name} ${label(state)} ${theme}`, own);
    results.push({ pass: pass.name, state: label(state), theme, findings: own, measured: probe.measured, named: probe.named, tightest: probe.tightest.ratio, axePassed: a.passed, review: a.review, title: probe.title, nav: probe.nav });
  }
  const first = results[0];

  if (state.expect) {
    const failed = await page.call<string[]>(`function (T) {${state.expect}}`, words(DICT[pass.lang]));
    for (const f of failed) first.findings.push({ kind: 'status', where: label(state), detail: f });
  }
  if (state.promise) {
    const failed = await page.call<string[]>(`function (T) {${state.promise}}`, words(DICT[pass.lang]));
    for (const f of failed) first.findings.push({ kind: 'privacy', where: label(state), detail: f });
  }
  // PRIVACY.md and DATA.md, held to what the state actually did: every key it left on the
  // device is one PRIVACY.md lists in that store; no cookie; the position asked for only in a
  // state that pressed something that asks for it; and the operator's minutes only for a
  // pole somebody scanned. Each count is also asked to move where it should, or it proves nothing.
  const kept = await page.evaluate<{ local: string[]; session: string[]; cookie: string; geo: number }>(
    `(() => { const keys = (s) => { try { return Object.keys(s()); } catch (e) { return []; } }; return { local: keys(() => localStorage), session: keys(() => sessionStorage), cookie: document.cookie, geo: window.__auditGeo || 0 }; })()`,
  );
  const promised = (detail: string) => first.findings.push({ kind: 'privacy', where: label(state), detail });
  for (const store of ['local', 'session'] as const) for (const key of kept[store]) if (!PROMISED_KEYS[store].includes(key)) promised(`${store}Storage holds "${key}", which PRIVACY.md does not list there`);
  if (kept.cookie) promised(`the page set a cookie: ${kept.cookie.slice(0, 60)}`);
  if (!state.geo && kept.geo) promised(`the position was asked for ${kept.geo} time(s) with nothing pressed that asks for it`);
  if (state.geo && !kept.geo) first.findings.push({ kind: 'reach', where: label(state), detail: 'something that asks for the position was pressed and nothing asked, so the count proves nothing' });
  const scanned = /[?&]parada=/.test(state.query ?? '');
  if (!scanned && w.agora) promised(`the operator's minutes were asked for ${w.agora} time(s) with no pole scanned (DATA.md: only for whoever scanned it)`);
  if (scanned && !w.agora) first.findings.push({ kind: 'reach', where: label(state), detail: 'a scanned pole never asked for the operator’s minutes, so the count proves nothing' });

  // The layouts, in the first theme only: the shape of the page does not change with its colours.
  const metrics = pass.desktop ? DESKTOP : PHONE;
  const layout = async (got: Layout, sc: string, condition: string) => {
    const found = layoutFindings(got, sc, condition);
    first.findings.push(...found);
    await keepEvidence(page, `${pass.name} ${label(state)} ${condition}`, found);
  };
  await page.send('Emulation.setDeviceMetricsOverride', { ...metrics, width: 320 });
  await sleep(350);
  await layout(await page.call<Layout>(LAYOUT, 'reflow'), '1.4.10', 'at 320 px wide');
  // 1.4.4 is met through the browser's own zoom, and 200 % on a desktop is the page drawn
  // 640 px wide at twice the pixels. A phone is different: its "larger text" setting scales
  // the type and leaves the layout's width alone, so there the text alone goes to 200 %.
  if (pass.desktop) {
    await page.send('Emulation.setDeviceMetricsOverride', { ...metrics, width: metrics.width / 2, height: metrics.height / 2, deviceScaleFactor: 2 });
    await sleep(350);
    await layout(await page.call<Layout>(LAYOUT, 'zoom200'), '1.4.4', 'zoomed to 200 %');
  }
  await page.send('Emulation.setDeviceMetricsOverride', metrics);
  await sleep(300);
  if (!pass.desktop) await layout(await page.call<Layout>(LAYOUT, 'text200'), '1.4.4', 'with the text at 200 %');
  await layout(await page.call<Layout>(LAYOUT, 'spacing'), '1.4.12', 'with the text-spacing overrides');
  if (pass.deep) {
    // 1.3.4: a phone turned sideways. And a desktop at 400 % on a 1024 px tall screen, 320 by
    // 256 CSS pixels: 1.4.10 asks 320 px of width of content that scrolls down, and nothing of
    // its height, so what the bars leave of the screen is this project's measure, not WCAG's.
    const turned = pass.desktop ? { ...DESKTOP, width: 320, height: 256 } : { ...PHONE, width: PHONE.height, height: PHONE.width };
    await page.send('Emulation.setDeviceMetricsOverride', turned);
    await sleep(400);
    const got = await page.call<Layout>(LAYOUT, 'turned');
    const condition = pass.desktop ? 'at 320 by 256' : 'turned sideways';
    await layout({ ...got, cut: [] }, pass.desktop ? '1.4.10' : '1.3.4', condition);
    if (got.mainHeight < 48) first.findings.push({ kind: 'room', where: 'main', detail: `${condition}, the bars leave the screen ${got.mainHeight} px` });
    await page.send('Emulation.setDeviceMetricsOverride', metrics);
    await sleep(350);
    if (state.tap === 'bus') {
      // The popup wholly past the map's right edge, where focusing a control in it has the
      // browser scroll the map's box before focusin: measured so, the pan went the wrong way and
      // the × stayed off the screen. Three of the map's arrow keys were to put it off the map:
      // with every frame they took it past the left edge, where no box scrolls, and on CI's
      // runner, short of frames, a key pressed before the last pan was drawn began again from
      // where the map still was, the popup stayed on the right, and the finding came now and
      // then (1 November 2026). So pressed until it is there, each key once its pan is drawn.
      const left = `document.querySelector('.maplibregl-popup:not(.map-hover-label)')?.getBoundingClientRect().left`;
      const past = `(() => { const m = [...document.querySelectorAll('.maplibregl-map')].find((e) => e.getBoundingClientRect().width > 300); return !!m && ${left} > m.getBoundingClientRect().right; })()`;
      await page.evaluate(`document.querySelector('.maplibregl-map canvas.maplibregl-canvas').focus()`);
      for (let i = 0; i < 16 && !(await page.evaluate<boolean>(past)); i++) {
        const before = await page.evaluate<number>(left);
        await press(page, 'ArrowLeft', 37);
        await page.call(`async function (before) {${REACH} await until(() => ${left} !== before, 3000); await pause(400); }`, before);
      }
      if (!(await page.evaluate<boolean>(past))) first.findings.push({ kind: 'reach', where: label(state), detail: 'the bus popup never went past the right edge of the map, so the keyboard reaching it there was not tested' });
    }
    await page.call(SETTLE);
    const tab = await traverse(page, !!state.dialog);
    first.findings.push(...tab.findings);
    await keepEvidence(page, `${pass.name} ${label(state)} keyboard`, tab.findings);
    first.focus = { reached: tab.reached, of: tab.of };
  }

  for (const line of new Set([...w.logged.filter((l) => !refused.test(l)), ...w.thrown.map((l) => `uncaught: ${l}`)])) first.findings.push({ kind: 'console', where: label(state), detail: line });
  unlanded.animations += await page.evaluate<number>('window.__auditForced || 0').catch(() => 0);
  return results;
}

export const label = (s: State) => `${s.screen}/${s.name}`;

/**
 * Every transition and entrance where it ends, which is what the reader sees a quarter of a
 * second later. Four pages run side by side, a page in the background gets no frames, and
 * its transitions stand still at their first one: a card's fill caught on its way from
 * light to dark measured 1.03:1 against its own text. The loops cannot be finished and are
 * left alone; they are waits, and never what text sits on.
 */
const SETTLE = `async function () {${REACH} await settle(); return true; }`;

/* ------------------------------------------------------------------------------------- */
/* What a state cannot show                                                              */
/* ------------------------------------------------------------------------------------- */

/** A real mouse, moved or clicked at a point of the page. */
async function mouse(page: Session, type: 'mouseMoved' | 'mousePressed' | 'mouseReleased', x: number, y: number): Promise<void> {
  await page.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: type === 'mouseMoved' ? 0 : 1 });
}

/**
 * The map with a pointer. 1.4.13: a stop's name shown on hover has to stay while the
 * pointer moves onto it, and leave on Escape without the pointer moving. 2.5.7: the view
 * has to move without a drag. The stop the board sent the map to is at its centre, so the
 * centre is where the pointer goes; for the pan, the stops and the routes are switched off
 * first so the click lands on nothing.
 */
async function mapPointer(browser: Browser): Promise<Finding[]> {
  const w = await worker(browser);
  const { page } = w;
  const findings: Finding[] = [];
  const at = (what: string, detail: string) => findings.push({ kind: what as Kind, where: 'mapa', detail });
  const state: State = { screen: 'paradas', name: 'mapa da parada', stored: REGULAR };
  await runState(w, { name: 'pointer', desktop: true, lang: 'gl', themes: ['light'], deep: false }, state).catch(() => undefined);
  const T = words(gl);
  const moved = await page.call<true | string>(`async function (T) {${REACH}${savedBoard} if (!(await boardMap())) return 'no map button'; await pause(2500); return true;}`, T);
  if (moved !== true) return [{ kind: 'reach', where: 'mapa', detail: `the map pointer checks: ${moved}` }];
  const box = await page.evaluate<{ x: number; y: number; w: number; h: number } | null>(
    `(() => { const m = [...document.querySelectorAll('.maplibregl-map')].find((e) => e.getBoundingClientRect().width > 300); if (!m) return null; const b = m.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; })()`,
  );
  if (!box) return [{ kind: 'reach', where: 'mapa', detail: 'no map on screen' }];
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const tooltip = `(() => { const t = [...document.querySelectorAll('.map-hover-label')].find((e) => getComputedStyle(e).opacity !== '0' && e.getClientRects().length); if (!t) return null; const b = t.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`;

  await mouse(page, 'mouseMoved', cx - 30, cy - 30);
  await mouse(page, 'mouseMoved', cx, cy);
  await sleep(400);
  if (!(await page.evaluate(tooltip))) at('reach', 'no hover label came up over the stop at the centre, so 1.4.13 was not tested');
  else {
    await press(page, 'Escape', 27);
    await sleep(300);
    if (await page.evaluate(tooltip)) at('hover', '1.4.13: Escape does not put the hover label away');
    await mouse(page, 'mouseMoved', cx + 30, cy + 30);
    await mouse(page, 'mouseMoved', cx, cy);
    await sleep(400);
    const tip = await page.evaluate<{ x: number; y: number } | null>(tooltip);
    if (tip) {
      for (let i = 1; i <= 4; i++) await mouse(page, 'mouseMoved', cx + ((tip.x - cx) * i) / 4, cy + ((tip.y - cy) * i) / 4);
      await sleep(500);
      if (!(await page.evaluate(tooltip))) at('hover', '1.4.13: the hover label disappears when the pointer moves onto it');
    }
  }

  // A bus under a mouse: what a layer under it names must not open over it. Every bus sits on its
  // route, the route's label opened at the pointer, over the bus, and the bus's click landed on the
  // label: its popup never opened (CI, 28 Oct). A bus has no hover label of its own, so none at all.
  await press(page, 'Escape', 27);
  const buses = await page.call<number>(`async function (T) {${REACH}
    const b = () => [...document.querySelectorAll('button[aria-pressed]')].find((x) => x.textContent.trim() === T.buses);
    if (!(await until(b))) return 0;
    if (b().getAttribute('aria-pressed') !== 'true') { b().click(); await pause(1500); }
    return document.querySelectorAll('.custom-bus-marker').length; }`, T);
  if (!buses) at('reach', 'no bus on the map, so a bus under a mouse was not tested');
  for (let i = 0, tried = 0; i < buses && tried < 5; i++) {
    // Where the bus is now, read just before the pointer goes there: the buses move with the clock.
    const at2 = await page.call<{ x: number; y: number } | null>(`function (i) { const m = [...document.querySelectorAll('.maplibregl-map')].find((e) => e.getBoundingClientRect().width > 300).getBoundingClientRect(); const r = document.querySelectorAll('.custom-bus-marker')[i].getBoundingClientRect();
      return r.left > m.left + 40 && r.right < m.right - 40 && r.top > m.top + 60 && r.bottom < m.bottom - 60 ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; }`, i);
    if (!at2) continue;
    tried++;
    await mouse(page, 'mouseMoved', at2.x - 2, at2.y - 2);
    await mouse(page, 'mouseMoved', at2.x, at2.y);
    await sleep(400);
    const over = await page.evaluate<string | null>(`(() => { const t = [...document.querySelectorAll('.map-hover-label')].find((e) => e.getClientRects().length); return t ? t.textContent.trim().slice(0, 50) : null; })()`);
    if (over) {
      at('hover', `a mouse on a bus opens the label of what lies under it, "${over}", over the bus, and the bus's click lands on the label`);
      break;
    }
  }

  // A bus redrawn under a finger: its whole drawing was replaced at every 5° of a turn, more
  // than once a second across the map, and a tap whose press and release fell either side of
  // it opened nothing (CI, 29 Oct). Over two updates of the buses, no marker may lose the
  // nodes it is drawn with; a new heading turns the nose already there.
  if (buses) {
    const replaced = await page.call<number>(`async function () {
      let n = 0; const seen = new MutationObserver((list) => { for (const m of list) n += m.removedNodes.length; });
      for (const bus of document.querySelectorAll('.custom-bus-marker')) seen.observe(bus, { childList: true });
      await new Promise((r) => setTimeout(r, 6500)); seen.disconnect(); return n; }`);
    if (replaced) at('flow', `a bus's drawing was replaced ${replaced} times in two updates of the buses, and a tap made across a replacement opens nothing`);
  }

  // The pan. Stops and routes off (the controls are a column beside the map on a desktop),
  // then one click on an empty part of the map, and the map has to have moved.
  await page.call(`async function (T) {${REACH} for (const t of [T.stopsLayer, T.routesLayer]) { const b = [...document.querySelectorAll('button[aria-pressed="true"]')].find((x) => x.textContent.trim() === t); if (b) b.click(); await pause(300); } }`, T);
  await sleep(600);
  // The view of the map clicked: a screen left for another tab stays in the page, hidden, and
  // the board's small map came first in it, a view that never moved. `data-view` is rewritten
  // when a move ends, hence the wait after the click.
  const pane = `[...document.querySelectorAll('.maplibregl-map')].find((e) => e.getBoundingClientRect().width > 300).dataset.view`;
  const before = await page.evaluate<string>(pane);
  await mouse(page, 'mouseMoved', box.x + 70, box.y + box.h - 90);
  await mouse(page, 'mousePressed', box.x + 70, box.y + box.h - 90);
  await mouse(page, 'mouseReleased', box.x + 70, box.y + box.h - 90);
  await sleep(1200);
  if ((await page.evaluate<string>(pane)) === before) at('drag', '2.5.7: a click on the map does not move it, so a drag is the only way to pan');
  await page.close();
  return findings;
}

/**
 * Forced colours, as Windows' contrast themes and some readers' own settings impose them:
 * every colour the page chose is replaced by the system's few. Whatever said "this one is
 * pressed" or "you are here" with a fill or a tint is gone, so each pressed or current
 * control is compared with one of its siblings on what survives: if nothing differs, the
 * state is invisible.
 */
async function forced(browser: Browser): Promise<Finding[]> {
  const w = await worker(browser);
  const findings: Finding[] = [];
  const pass: Pass = { name: 'forced', desktop: false, lang: 'gl', themes: ['dark'], deep: false };
  for (const name of ['parada', 'lista', 'linha aberta', 'baleiro', 'planificada', 'menu', 'filtros']) {
    const state = STATES.find((s) => s.name === name)!;
    await runState(w, pass, { ...state, expect: undefined });
    await w.page.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] });
    await sleep(400);
    const got = await w.page.evaluate<string[] | string>(`(() => {
      if (!matchMedia('(forced-colors: active)').matches) return 'forced colours never reached the page';
      const sig = (el) => { const s = getComputedStyle(el); return [s.color, s.backgroundColor, s.borderTopColor + ' ' + s.borderTopWidth + ' ' + s.borderTopStyle, s.borderLeftWidth, s.outlineStyle + ' ' + s.outlineWidth, s.textDecorationLine].join('|'); };
      const out = [];
      const on = [...document.querySelectorAll('[aria-pressed="true"], [aria-current]:not([aria-current="false"])')].filter((e) => e.getClientRects().length);
      for (const el of on) {
        // Its own kind: a sibling first, then one under the grandparent, never another pressed or
        // current one (the current line card was compared with the pressed "Todas" filter).
        const kind = (p) => p !== el && p.tagName === el.tagName && p.getClientRects().length && !p.matches('[aria-pressed="true"], [aria-current]:not([aria-current="false"])') && p.hasAttribute('aria-pressed') === el.hasAttribute('aria-pressed');
        const peer = [...el.parentElement.children].find(kind) || [...el.parentElement.parentElement.querySelectorAll(el.tagName)].find(kind);
        if (peer && sig(peer) === sig(el)) out.push(el.tagName.toLowerCase() + ' "' + (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30) + '" looks like "' + (peer.getAttribute('aria-label') || peer.textContent || '').trim().slice(0, 30) + '"');
      }
      return out;
    })()`);
    if (typeof got === 'string') findings.push({ kind: 'reach', where: name, detail: got });
    else for (const g of new Set(got)) findings.push({ kind: 'forced', where: name, detail: `pressed or current, and indistinguishable in forced colours: ${g}` });
  }
  await w.page.close();
  return findings;
}

/**
 * Reduced motion, honoured rather than declared.
 *
 * index.css has the media query that stops every animation and transition, and a grep
 * would find it. What a grep cannot see is a later rule with a longer duration and its
 * own !important, or a library animating from JavaScript. So the preference is emulated
 * and the page asked what is still moving: every running animation must be over in a
 * millisecond, on the screens that animate the most, the ride included.
 */
async function motion(browser: Browser): Promise<Finding[]> {
  const w = await worker(browser);
  const findings: Finding[] = [];
  const pass: Pass = { name: 'motion', desktop: false, lang: 'gl', themes: ['light'], deep: false };
  for (const name of ['parada', 'mapa', 'planificada', 'viaxe']) {
    const state = STATES.find((s) => s.name === name)!;
    await w.page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    // runState clears the emulated media for its own sake; the preference has to hold across the setup.
    const original = w.page.send.bind(w.page);
    w.page.send = ((method: string, params?: Record<string, unknown>) =>
      method === 'Emulation.setEmulatedMedia' ? original(method, { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }) : original(method, params)) as typeof w.page.send;
    await runState(w, pass, { ...state, expect: undefined });
    w.page.send = original;
    const moving = await w.page.evaluate<string[]>(`(() => {
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) return ['the preference did not reach the page'];
      return document.getAnimations()
        .filter((a) => a.playState === 'running' && (a.effect.getTiming().duration || 0) > 1)
        .map((a) => { const t = a.effect.target; return (t ? t.tagName.toLowerCase() + '.' + String(t.className).split(' ').slice(0, 2).join('.') : '?') + ' ' + (a.animationName || a.transitionProperty || a.constructor.name) + ' ' + a.effect.getTiming().duration + ' ms'; })
        .slice(0, 6);
    })()`);
    for (const m of moving) findings.push({ kind: 'motion', where: name, detail: m });
  }
  // 2.2.2 with the preference left alone: on the ride nothing moves for more than five seconds
  // but the waits, which end with the wait. The next stop's pulse looped for the whole ride
  // until 8 October 2026; it beats twice now. A finished beat has left the page by the time
  // this looks, so what is here and longer than five seconds is a loop.
  const ride = STATES.find((s) => s.name === 'a bordo')!;
  await runState(w, pass, { ...ride, expect: undefined });
  const endless = await w.page.evaluate<string[]>(`document.getAnimations()
    .filter((a) => !['dot-bounce', 'pulse', 'spin'].includes(a.animationName) && a.effect.getComputedTiming().activeDuration > 5000)
    .map((a) => (a.animationName || a.constructor.name) + ' runs ' + a.effect.getComputedTiming().activeDuration + ' ms')`);
  for (const e of endless) findings.push({ kind: 'motion', where: 'a bordo', detail: `2.2.2: ${e}, and nothing on the page stops it` });
  await w.page.close();
  return findings;
}

/**
 * Two things the keyboard has to do, done with the keyboard.
 *
 * tools/test.ts checks that the dialog hook and the planner *contain* the code for these;
 * a grep proves the text exists, not that focus moves. Every dialog state above already
 * has its Tab walked and its Escape pressed; this keeps the menu's full round in both
 * directions, and a planned trip has to land focus on the answer rather than leave it on
 * the button.
 */
async function keyboard(browser: Browser): Promise<{ findings: Finding[]; visited: string }> {
  const w = await worker(browser);
  const { page } = w;
  const findings: Finding[] = [];
  const pass: Pass = { name: 'keyboard', desktop: false, lang: 'gl', themes: ['light'], deep: false };
  const tab = (back = false) => press(page, 'Tab', 9, back ? 8 : 0);
  const active = () =>
    page.evaluate<string>(
      `(() => { const a = document.activeElement; if (!a || a === document.body) return 'body';
         return (a.closest('[role=dialog]') ? 'dialog:' : 'outside:') + a.tagName.toLowerCase() + ' "' + ((a.getAttribute('aria-label') || a.textContent || '').trim().slice(0, 24)) + '"'; })()`,
    );
  let visited = 'menu not opened';
  await runState(w, pass, STATES.find((s) => s.name === 'menu')!);
  const count = await page.evaluate<number>(
    `(() => { const d = document.querySelector('[role=dialog]'); return d ? [...d.querySelectorAll('button, [href], input, select, textarea, [tabindex]')].filter((e) => e.tabIndex >= 0 && !e.matches(':disabled')).length : 0; })()`,
  );
  if (!count) findings.push({ kind: 'reach', where: 'menu', detail: 'the menu did not open' });
  else {
    const stops = new Set<string>();
    for (let i = 0; i < count + 2; i++) {
      await tab();
      const at = await active();
      stops.add(at);
      if (!at.startsWith('dialog:')) findings.push({ kind: 'keyboard', where: 'menu', detail: `2.4.3: Tab ${i + 1} of ${count + 2} left the menu: focus on ${at}` });
    }
    for (let i = 0; i < count + 2; i++) {
      await tab(true);
      const at = await active();
      stops.add(at);
      if (!at.startsWith('dialog:')) findings.push({ kind: 'keyboard', where: 'menu', detail: `2.4.3: Shift+Tab ${i + 1} of ${count + 2} left the menu: focus on ${at}` });
    }
    // Proof the key did something: the hook focuses the first control when the menu
    // opens, so a Tab that moved nothing would also never leave the dialog.
    visited = `${stops.size} distinct controls of ${count} in the menu`;
    if (stops.size < Math.min(count, 3)) findings.push({ kind: 'reach', where: 'menu', detail: `Tab visited ${stops.size} distinct controls of ${count}: the key is not moving focus, so this proved nothing` });
    await press(page, 'Escape', 27);
    await sleep(500);
    const after = await page.call<string>(
      `(opener) => { if (document.querySelector('[role=dialog]')) return 'the menu is still open';
         const a = document.activeElement; if (!a || a === document.body) return 'focus fell to body';
         return (a.getAttribute('aria-label') || '').startsWith(opener) ? 'ok' : 'focus on ' + a.tagName.toLowerCase() + ' "' + ((a.getAttribute('aria-label') || a.textContent || '').trim().slice(0, 24)) + '"'; }`,
      gl.nav.more,
    );
    if (after !== 'ok') findings.push({ kind: 'keyboard', where: 'menu', detail: `after Escape: ${after}` });
  }

  await runState(w, pass, STATES.find((s) => s.name === 'planificada')!);
  const where = await page.evaluate<string>(
    `(() => { const a = document.activeElement; const main = document.querySelector('main');
       if (!a || a === document.body) return 'body';
       if (!main.contains(a)) return 'outside main: ' + a.tagName;
       return a.tabIndex === -1 && a.tagName === 'DIV' && a.textContent.trim().length > 50 ? 'answer' : a.tagName.toLowerCase() + ' "' + (a.textContent || '').trim().slice(0, 24) + '"'; })()`,
  );
  if (where !== 'answer') findings.push({ kind: 'keyboard', where: 'ruta', detail: `2.4.3: after planning, focus is on ${where}, not the answer` });
  await page.close();
  return { findings, visited };
}

/** A camera that is never a camera: a canvas's stream, counting the tracks still running. And a detector that finds nothing. */
const FAKE_CAMERA = `(() => {
  window.__cameraLive = 0;
  window.__cameraStarted = 0;
  window.BarcodeDetector = class { static async getSupportedFormats() { return ['qr_code']; } async detect() { return []; } };
  if (!navigator.mediaDevices) Object.defineProperty(navigator, 'mediaDevices', { value: {}, configurable: true });
  navigator.mediaDevices.getUserMedia = async () => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 16;
    canvas.getContext('2d').fillRect(0, 0, 16, 16);
    const stream = canvas.captureStream(5);
    for (const track of stream.getTracks()) {
      window.__cameraLive++;
      window.__cameraStarted++;
      const stop = track.stop.bind(track);
      track.stop = () => { if (track.readyState === 'live') window.__cameraLive--; stop(); };
    }
    return stream;
  };
})();`;

/**
 * The promises a single state cannot show, in the browser that keeps them:
 *
 *   the policy as the server sends it refuses a script injected into the page, and eval;
 *   the scanner's camera is off once its dialog is closed, never left running behind it;
 *   the operator's minutes for a scanned pole go when another stop is opened, rather than
 *   staying on screen under a stop they were never asked for.
 */
async function promises(browser: Browser): Promise<Finding[]> {
  const findings: Finding[] = [];
  const pass: Pass = { name: 'promises', desktop: false, lang: 'gl', themes: ['light'], deep: false };
  const T = words(DICT.gl);
  const found = (where: string, detail: string) => findings.push({ kind: 'privacy', where, detail });

  const w = await worker(browser);
  await runState(w, pass, STATES.find((s) => s.name === 'inicio')!);
  const policy = await w.page.evaluate<{ inline: boolean; evaluated: boolean; built: boolean; reported: number }>(`(async () => {
    let reported = 0;
    document.addEventListener('securitypolicyviolation', () => reported++);
    window.__injected = false;
    const s = document.createElement('script');
    s.textContent = 'window.__injected = true';
    document.head.appendChild(s);
    // From a task of the page's own: DevTools lets eval run inside its own evaluation, policy or not.
    let evaluated = false, built = false;
    setTimeout(() => {
      try { evaluated = eval('true'); } catch (e) {}
      try { built = new Function('return true')(); } catch (e) {}
    }, 0);
    await new Promise((r) => setTimeout(r, 300));
    return { inline: window.__injected, evaluated, built, reported };
  })()`);
  if (policy.inline) found('policy', 'a script injected into the page ran: the policy admits inline script');
  if (policy.evaluated || policy.built) found('policy', 'eval or new Function ran: the policy admits unsafe-eval');
  if (!policy.reported) findings.push({ kind: 'reach', where: 'policy', detail: 'nothing was refused or reported, so the policy was never in force here' });

  // The minutes of a scanned pole, then another stop opened from the search box.
  await runState(w, pass, STATES.find((s) => s.name === 'parada qr')!);
  // Another pole: the scanned one, opened again from the search, is not a change of stop.
  const other = busiest.find((s) => s.officialToken !== 'uilP')!;
  const switched = await w.page.call<string | true>(
    `async function (T, name) {${REACH}
      const said = () => [...document.querySelectorAll('main h3')].some((h) => h.textContent.trim() === T.operatorSays);
      if (!said()) return 'the scanned pole never showed the operator’s minutes';
      const i = document.getElementById('site-search'); if (!i) return 'no search box';
      fill(i, name); await pause(900);
      const hit = [...document.querySelectorAll('header button, header a')].find((b) => b.textContent.includes(name));
      if (!hit) return 'the search box did not offer ' + name; hit.click();
      if (!(await until(() => document.querySelector('main').textContent.includes(name)))) return 'the board of ' + name + ' never opened';
      await pause(800);
      return said() ? 'the operator’s minutes for the scanned pole stayed on screen under ' + name : true;
    }`,
    T,
    other.name,
  );
  if (switched !== true) (/stayed on screen/.test(switched) ? found : (where: string, detail: string) => findings.push({ kind: 'reach', where, detail }))('scanned pole', switched);
  await w.page.close();

  // The camera, through a page that has one.
  const c = await worker(browser);
  await c.page.onNewDocument(FAKE_CAMERA);
  await runState(c, pass, STATES.find((s) => s.name === 'qr')!);
  const camera = await c.page.call<string | true>(
    `async function (T) {${REACH}
      if (!press(seeText(T.scan))) return 'no scan button';
      if (!(await until(() => window.__cameraLive > 0))) return 'the scanner never started the camera';
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      if (!(await until(() => !document.querySelector('[role=dialog][aria-modal=true]')))) return 'Escape did not close the scanner';
      await pause(300);
      return window.__cameraLive === 0 ? true : 'the camera is still running behind the closed scanner';
    }`,
    T,
  );
  if (camera !== true) (/still running/.test(camera) ? found : (where: string, detail: string) => findings.push({ kind: 'reach', where, detail }))('camera', camera);
  await c.page.close();
  return findings;
}

/**
 * The bottom bar where the screen ends, whatever the page itself does. On a phone it was seen
 * loose above the bottom after leaving the app and coming back: the shell was a column in the
 * page's flow, and a page left scrolled, as a phone's keyboard can leave it, carried the bar
 * up with it, 120 px for 120 px.
 */
async function pinnedBar(browser: Browser): Promise<Finding[]> {
  const { page } = await worker(browser);
  await page.send('Emulation.setDeviceMetricsOverride', PHONE);
  await page.goto(`${BASE}/`);
  await page.waitFor(`document.querySelector('nav a')`);
  const gap = await page.evaluate<number | null>(`(() => {
    const bar = [...document.querySelectorAll('nav')].find((n) => n.getClientRects().length && getComputedStyle(n).position === 'sticky');
    if (!bar) return null;
    const tall = document.createElement('div');
    tall.style.height = '2000px';
    document.body.appendChild(tall);
    window.scrollTo(0, 120);
    return Math.round(innerHeight - bar.getBoundingClientRect().bottom);
  })()`);
  await page.close();
  if (gap === null) return [{ kind: 'reach', where: 'barra de abaixo', detail: 'no bottom bar on a phone, so its place was not tested' }];
  return gap > 1 ? [{ kind: 'flow', where: 'barra de abaixo', detail: `with the page itself scrolled 120 px, the bottom bar is ${gap} px above the bottom of the screen` }] : [];
}

/**
 * No map built behind the planner's form while a field is in use. It was, 1.5 s after the screen
 * whatever the reader was doing: letters typed then waited for its shaders, in frames of 364 ms at
 * 4x CPU. That it does come with the form at rest is the state «ruta / baixa».
 */
async function fieldBeforeMap(browser: Browser): Promise<Finding[]> {
  const { page } = await worker(browser);
  const where = 'ruta, cun campo en uso';
  try {
    await page.send('Emulation.setDeviceMetricsOverride', PHONE);
    // In use from the frame it is there: asked for from here, on a busy machine it came after the map's own wait.
    await page.onNewDocument(`new MutationObserver((_, seen) => { const field = document.getElementById('input-origin-query'); if (field) { seen.disconnect(); field.focus(); } }).observe(document, { subtree: true, childList: true })`);
    await page.goto(`${BASE}/ruta/`);
    await page.waitFor(`document.activeElement?.id === 'input-origin-query'`);
    await sleep(3500);
    const [inUse, map] = await page.evaluate<[boolean, boolean]>(`[document.activeElement?.id === 'input-origin-query', !!document.querySelector('.maplibregl-map')]`);
    if (!inUse) return [{ kind: 'reach', where, detail: 'the origin field did not keep the focus, so the wait was not tested' }];
    return map ? [{ kind: 'flow', where, detail: 'the map behind the form was built under a field in use' }] : [];
  } finally {
    await page.close();
  }
}

/**
 * Ruta's map beside the form on a computer, with a mouse. Dragging it is looking around and starts
 * nothing; a click on a stop offers it as either end, and one on any spot puts the pin there, both
 * in the column; and a click on the form puts them away, or the keyboard stayed held in the map.
 */
export async function cityMap(browser: Browser, shot: (page: Session, name: string) => Promise<void> = async () => {}): Promise<Finding[]> {
  const { page } = await worker(browser);
  const findings: Finding[] = [];
  const say = (detail: string) => findings.push({ kind: 'flow', where: 'ruta, o mapa ao carón do formulario', detail });
  const dialog = `document.querySelector('main [role=dialog][aria-modal=true]')`;
  const until = (what: string, ms = 5000) => page.waitFor(what, ms).then(() => true, () => false);
  const click = async (x: number, y: number) => {
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'] as const) await mouse(page, type, x, y);
  };
  const middle = (el: string) => page.evaluate<{ x: number; y: number }>(`(() => { const b = (${el}).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
  const value = (id: string) => page.evaluate<string>(`document.getElementById('${id}').value`);
  const button = (text: string) => `[...document.querySelectorAll('main button')].find((b) => b.getClientRects().length && !b.disabled && b.textContent.trim() === ${JSON.stringify(text)})`;
  /** The letters of the ends marked inside the map's box, A before B. */
  const marked = `(() => { const box = document.querySelector('main .maplibregl-map').getBoundingClientRect();
    return [...document.querySelectorAll('main .route-map-pin')].filter((pin) => { const b = pin.getBoundingClientRect(); return b.left >= box.left && b.right <= box.right && b.top >= box.top && b.bottom <= box.bottom; }).map((pin) => pin.textContent).sort().join(''); })()`;
  try {
    await page.onNewDocument(`localStorage.setItem('urbanos-lugo-lang', 'gl')`);
    // Two pixels to one: the stops are found by their colour in a picture, and at one they are too small.
    await page.send('Emulation.setDeviceMetricsOverride', { ...DESKTOP, deviceScaleFactor: 2 });
    await page.goto(`${BASE}/ruta/`);
    if (!(await until(`document.querySelector('main .maplibregl-map[data-idle]')`, 20000))) return [{ kind: 'reach', where: 'ruta', detail: 'no map beside the form before a trip is asked for' }];
    await sleep(500);
    await shot(page, 'rest');
    const canvas = `document.querySelector('main .maplibregl-map')`;
    const at = await middle(canvas);
    await mouse(page, 'mouseMoved', at.x, at.y);
    await mouse(page, 'mousePressed', at.x, at.y);
    for (let i = 1; i <= 6; i++) await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x - i * 10, y: at.y - i * 5, button: 'left', buttons: 1 });
    await mouse(page, 'mouseReleased', at.x - 60, at.y - 30);
    await sleep(900);
    if (await page.evaluate<boolean>(`!!${dialog}`)) say('dragging the map to look around started picking a point');

    const { dotsOf } = await import('./journeys');
    let opened = false;
    for (const dot of (await dotsOf(page, '--c-map-stop')).slice(0, 4)) {
      await click(dot.x, dot.y);
      if ((opened = await until(`${dialog} && !${canvas}.closest('[role=dialog]')`, 1200))) break;
    }
    if (!opened) say('no stop on the map answered a click');
    else {
      await sleep(300);
      await shot(page, 'stop');
      const name = await page.evaluate<string>(`${dialog}.getAttribute('aria-label')`);
      const use = await middle(button(gl.planner.useAsDestination));
      await click(use.x, use.y);
      if (!(await until(`!${dialog}`))) say('the stop’s card stayed after it was given to the form');
      if ((await value('input-dest-query')) !== name) say(`the stop «${name}» clicked on the map never reached the destination`);
      if (!(await until(`${marked} === 'B'`))) say(`the destination chosen is not marked on the map: «${await page.evaluate<string>(marked)}»`);
    }

    // The other end typed: marked once the reader is done with the field, not letter by letter, and both in sight.
    const typed = await middle(`document.getElementById('input-origin-query')`);
    await click(typed.x, typed.y);
    await page.send('Input.insertText', { text: 'Campus' });
    await sleep(700);
    if ((await page.evaluate<string>(marked)) !== 'B') say('the origin was marked on the map while it was being typed');
    await press(page, 'Escape', 27);
    if (!(await until(`${marked} === 'AB'`))) say(`the origin typed is not marked beside the destination: «${await page.evaluate<string>(marked)}»`);
    await sleep(900);
    await shot(page, 'both');

    // A spot between stops: the right button, which no stop takes.
    const spot = await middle(canvas);
    for (const type of ['mousePressed', 'mouseReleased'] as const) await page.send('Input.dispatchMouseEvent', { type, x: spot.x + 90, y: spot.y + 60, button: 'right', clickCount: 1 });
    if (!(await until(`${canvas}.closest('[role=dialog][aria-modal=true]') && ${button(gl.planner.useAsOrigin)}`))) say('a spot clicked on the map put no pin on it');
    else {
      await sleep(1200);
      await shot(page, 'spot');
      const field = await middle(`document.getElementById('input-origin-query')`);
      if (!(await page.evaluate<boolean>(`document.elementFromPoint(${field.x}, ${field.y})?.id === 'input-origin-query'`))) say('the map being picked on covers the form');
      await click(field.x, field.y);
      if (!(await until(`!${dialog}`))) say('a click on the form left the pin and its panel up');
      await sleep(300);
      if ((await page.evaluate<string>('document.activeElement.id')) !== 'input-origin-query') say('the field clicked while a point was being picked lost the focus');
      // The field's own list lies over the button: shut first, as a reader would.
      await press(page, 'Escape', 27);
      await sleep(200);
      const pick = await middle(button(gl.planner.pickOnMap));
      await click(pick.x, pick.y);
      if (!(await until(`${canvas}.closest('[role=dialog]') && ${button(gl.planner.useAsOrigin)}`))) say('«Escoller no mapa» put no pin on the map beside it');
      else {
        const use = await middle(button(gl.planner.useAsOrigin));
        await click(use.x, use.y);
        await until(`!${dialog}`);
        if (!(await value('input-origin-query'))) say('the point under the pin never reached the origin');
        if (!(await until(`${marked} === 'AB'`))) say('the two ends are not both in sight after a point was picked street by street');
        await sleep(900);
        await shot(page, 'picked');
        const go = await middle(button(gl.planner.calculate));
        await click(go.x, go.y);
        if (!(await until(`document.querySelector('main .figure')`, 15000))) say('no answer to a trip chosen on the map');
        await sleep(800);
        await shot(page, 'answer');
      }
    }
    return findings;
  } finally {
    await page.close();
  }
}

/**
 * What the hand gets back (useTouchMotion.ts): a list thrown to its end stretches against it and is
 * left at that very end, and what is pressed sinks. Not a list the page scrolls, nor the one under
 * an open sheet, which its parts hold; and nothing at all with less motion asked for.
 */
export async function handAnswers(browser: Browser): Promise<Finding[]> {
  const where = 'liñas, ata o final da lista';
  const findings: Finding[] = [];
  const say = (detail: string) => findings.push({ kind: 'motion', where, detail });
  const page = await browser.newPage(true);
  try {
    await guard(page, () => 'quiet', () => {}, true);
    // The animations a script makes, written down as they start: gone in a quarter of a second.
    await page.onNewDocument(`(() => {
      localStorage.setItem('urbanos-lugo-lang', 'gl');
      window.__made = [];
      const { animate } = Element.prototype;
      Element.prototype.animate = function (frames, how) { window.__made.push({ press: 'scale' in frames, main: this.closest('main') === this.parentElement?.closest('main') && !this.closest('nav, [role=dialog]') }); return animate.call(this, frames, how); };
    })()`);
    await page.send('Emulation.setDeviceMetricsOverride', PHONE);
    const made = async (doing: () => Promise<unknown>) => {
      await page.evaluate('window.__made = []; 0');
      await doing();
      await sleep(900);
      const all = await page.evaluate<{ press: boolean; main: boolean }[]>('window.__made');
      return { stretched: all.filter((a) => !a.press && a.main).length, pressed: all.filter((a) => a.press).length };
    };
    const wheel = (deltaY: number) => async () => {
      for (let i = 0; i < 12; i++) {
        await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 195, y: 420, deltaX: 0, deltaY });
        await sleep(20);
      }
    };
    const short = () => page.evaluate<number>(`(() => { const m = document.querySelector('main'); return m.scrollHeight - m.clientHeight - m.scrollTop; })()`);
    const press = (find: string) => page.evaluate(`${find}.click()`);
    const filter = `[...document.querySelectorAll('button[aria-haspopup=dialog]')].find((b) => b.getClientRects().length && !b.closest('nav'))`;
    for (const reduce of [false, true]) {
      await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' }] });
      await page.goto(`${BASE}/linhas/`);
      await page.waitFor(`document.querySelector('main').scrollHeight > document.querySelector('main').clientHeight + 200`, 15000);
      await sleep(500);
      const end = await made(wheel(400));
      if (reduce) {
        const tab = await made(() => press(filter));
        if (end.stretched || tab.pressed) say('with less motion asked for, the list still stretches or a press still sinks');
        continue;
      }
      if (!end.stretched) say('thrown to its end, the list did not stretch');
      if ((await short()) > 1) say(`the list was left ${await short()} px short of its end`);
      if (!(await made(wheel(-400))).stretched) say('thrown back to its start, the list did not stretch');
      if ((await made(() => page.evaluate(`document.querySelector('main').scrollTo({ top: 1e6, behavior: 'smooth' })`))).stretched) say('a list the page scrolled by itself stretched too');
      await page.evaluate(`document.querySelector('main').scrollTo(0, 200)`);
      if (!(await made(() => press(filter))).pressed) say('a button pressed did not sink');
      if (!(await page.evaluate<boolean>(`!!document.querySelector('[aria-modal=true]')`))) say('the filter’s sheet did not open, so the list under it was not tried');
      else if ((await made(wheel(400))).stretched) say('the list under an open sheet stretched, and took the sheet along');
    }
    return findings;
  } finally {
    await page.close();
  }
}

/**
 * A map behind another tab left as it was. Hidden, its box measures nothing, and the renderer took
 * that for 400×300: the picture was wiped and drawn again in front of the reader on every way back
 * to Ruta or Mapa. The canvas keeps its size while hidden, nothing wipes it, and it is the same one.
 */
async function hiddenMapKept(browser: Browser): Promise<Finding[]> {
  const page = await browser.newPage(true);
  const findings: Finding[] = [];
  try {
    await guard(page, () => 'quiet', () => {}, true);
    // Setting a canvas's size wipes it, to the same size too. In Galician: the tabs are found by their addresses, and CI's browser is in English.
    await page.onNewDocument(`(() => {
      localStorage.setItem('urbanos-lugo-lang', 'gl');
      window.__wiped = 0;
      const { width } = Object.getOwnPropertyDescriptors(HTMLCanvasElement.prototype);
      Object.defineProperty(HTMLCanvasElement.prototype, 'width', { ...width, set(v) { if (this.classList.contains('maplibregl-canvas')) window.__wiped++; width.set.call(this, v); } });
    })()`);
    await page.send('Emulation.setDeviceMetricsOverride', PHONE);
    for (const [path, tab] of [['/ruta/', 'ruta'], ['/mapa/', 'mapa']] as const) {
      const where = `${tab}, ida e volta`;
      await page.goto(`${BASE}${path}`);
      const drawn = `[...document.querySelectorAll('.maplibregl-map[data-idle] canvas.maplibregl-canvas')].find((c) => c.getClientRects().length)`;
      await page.waitFor(drawn, 30000);
      const go = (to: string) => page.evaluate(`[...document.querySelectorAll('nav a')].find((a) => a.getClientRects().length && a.pathname.endsWith(${JSON.stringify(to)})).click()`);
      await page.evaluate(`window.__map = ${drawn}; window.__wiped = 0`);
      await go('/paradas/');
      await page.waitFor(`!window.__map.getClientRects().length`);
      await sleep(400);
      await go(path);
      await page.waitFor(`document.querySelector('nav a[aria-current]')?.pathname.endsWith(${JSON.stringify(path)}) && [...document.querySelectorAll('canvas.maplibregl-canvas')].some((c) => c.getClientRects().length)`);
      await sleep(400);
      const [same, wiped] = await page.evaluate<[boolean, number]>(`[!!window.__map.getClientRects().length, window.__wiped]`);
      if (!same) findings.push({ kind: 'flow', where, detail: 'the map was built again on coming back to its tab' });
      else if (wiped) findings.push({ kind: 'flow', where, detail: `the map's picture was wiped ${wiped} times behind another tab, and drawn again on the way back` });
    }
    return findings;
  } finally {
    await page.close();
  }
}

/**
 * The first map of a reader who has been here before, on a phone's processor. Its code, already
 * kept, arrived between the screen's drawing and its effect, and Ruta stayed without a map. Behind
 * `guard` every file comes late enough to hide it: here the service worker answers, as it does on a phone.
 */
async function mapOnReturn(browser: Browser): Promise<Finding[]> {
  const page = await browser.newPage(true);
  const findings: Finding[] = [];
  const there = `[...document.querySelectorAll('canvas.maplibregl-canvas')].some((c) => c.getClientRects().length)`;
  try {
    await page.send('Network.setBlockedURLs', { urls: ['*/api/*'] });
    await page.onNewDocument(`localStorage.setItem('urbanos-lugo-lang', 'gl')`);
    await page.send('Emulation.setDeviceMetricsOverride', PHONE);
    for (const path of ['/ruta/', '/mapa/']) {
      await page.goto(`${BASE}${path}`);
      await page.waitFor(there, 30000);
    }
    // Ready, it answers from the next page on.
    await page.evaluate('navigator.serviceWorker.ready.then(() => true)');
    await page.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    for (const path of ['/ruta/', '/mapa/', '/ruta/']) {
      await page.goto(`${BASE}/paradas/`);
      await page.waitFor(`document.querySelector('nav a')`);
      await sleep(600);
      await page.evaluate(`[...document.querySelectorAll('nav a')].find((a) => a.getClientRects().length && a.pathname.endsWith(${JSON.stringify(path)})).click()`);
      if (!(await page.waitFor(there, 8000).then(() => true, () => false))) findings.push({ kind: 'flow', where: `${path}, segunda visita`, detail: 'no map, with its code already kept' });
    }
    return findings;
  } finally {
    await page.close();
  }
}

/**
 * A stop's rows held still under a finger. The board is read again every 15 s and the moment
 * the phone is woken, and a bus leaving moved every row up: the next row's buttons came under
 * a thumb on its way down to the row above. With a finger on the board, the rows wait for it.
 */
async function heldBoard(browser: Browser): Promise<Finding[]> {
  const where = 'taboleiro baixo o dedo';
  const w = await worker(browser);
  const { page } = w;
  try {
    const got = await reach(w, { name: 'phone gl', desktop: false, lang: 'gl', themes: ['light'], deep: false }, { screen: 'paradas', name: 'parada', stored: REGULAR, setup: `${savedBoard} return true;` }, true);
    if (!got || got.length) return [{ kind: 'reach', where, detail: `the board was not reached${got ? `: ${got.map((f) => f.detail).join('; ')}` : ''}` }];
    await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    // The board: the one list whose every row carries its minutes.
    const board = `[...document.querySelectorAll('main ul')].find((u) => u.children.length > 1 && [...u.children].every((li) => li.querySelector('.figure')))`;
    const rows = `[...((${board} ?? {}).children ?? [])].map((li) => li.textContent.replace(/\\s+/g, ' ').trim()).join(' | ')`;
    // On the first row, on its words and not on a button: the finger lifts at the end, and a tap there does nothing.
    const at = await page.evaluate<{ x: number; y: number } | null>(`(() => {
      const list = ${board};
      const b = list && list.children[0].getBoundingClientRect();
      if (!b) return null;
      for (let x = b.left + b.width * 0.35; x < b.right - 8; x += 8) for (const y of [b.top + 18, b.top + b.height / 2]) {
        const hit = document.elementFromPoint(x, y);
        if (hit && list.contains(hit) && !hit.closest('button, a, input')) return { x, y };
      }
      return null;
    })()`);
    const before = await page.evaluate<string>(rows);
    if (!at || !before) return [{ kind: 'reach', where, detail: 'no rows on the board, or nowhere on them that is not a button' }];
    await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
    // Twenty minutes on and the phone woken, which reads the board at once: the first bus has gone.
    await page.evaluate(`window.__auditLock(20 * 60000)`);
    await sleep(400);
    const held = await page.evaluate<string>(rows);
    await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(400);
    const after = await page.evaluate<string>(rows);
    if (held !== before) return [{ kind: 'flow', where, detail: `with a finger on the board, the rows changed under it when the board was read again: "${before.slice(0, 80)}" became "${held.slice(0, 80)}"` }];
    if (after === before) return [{ kind: 'reach', where, detail: 'twenty minutes on, the finger lifted, the board had not changed, so the hold was not tested' }];
    return [];
  } finally {
    await page.close();
  }
}

/**
 * A ride opened again: the browser closed on the bus and the app opened from its icon, a new tab
 * at the bare address. It has to open on the ride, and on the home once the ride is long over.
 * And on its map, with a GPS that moves: the button and a tap on the reader's own dot hold the
 * map on them at every fix, and «Parada actual» goes to the stop and is not pulled back by the
 * next fix, as any look away from the reader was.
 */
export async function rideTakenUp(browser: Browser, shot: (page: Session, name: string) => Promise<void> = async () => {}): Promise<Finding[]> {
  const where = 'a viaxe, aberta outra vez';
  const findings: Finding[] = [];
  const say = (detail: string) => findings.push({ kind: 'flow', where, detail });
  const [{ planTrips }, { packTrip, startTrip, confirmBoarded }] = await Promise.all([import('../src/utils/planner'), import('../src/utils/tripProgress')]);
  const now = new Date(DAY);
  const [from, to] = ['Rda. Muralla 56', 'HULA'].map((name) => BUS_STOPS.find((s) => s.name.startsWith(name))!);
  const plan = planTrips(from.name, to.name, { now }).find((p) => p.segments.some((s) => s.type === 'bus'));
  const leg = plan?.segments.find((s) => s.type === 'bus');
  const ids = leg?.line?.directions.find((d) => d.id === leg.directionId)?.stops ?? [];
  const [first, second, third] = ids.slice(ids.indexOf(leg?.fromStop?.id ?? ''), -1).map((id) => BUS_STOPS.find((s) => s.id === id)!);
  if (!plan || !leg || !third) return [{ kind: 'reach', where, detail: 'no ride of three stops to follow' }];
  const packed = packTrip(confirmBoarded(startTrip(plan, from, to, now), null));

  const { page } = await worker(browser);
  const until = (what: string, ms = 5000) => page.waitFor(what, ms).then(() => true, () => false);
  const open = (clock: number) => page.goto(`${BASE}/#audit=${encodeURIComponent(JSON.stringify({ clock, stored: { 'urbanos-lugo-lang': 'gl', 'urbanos-lugo-trip': packed }, geo: 'granted', at: [first.lat, first.lng] } satisfies Prepared))}`);
  const button = (label: string) => `[...document.querySelectorAll('main button')].find((b) => b.getClientRects().length && !b.disabled && (b.getAttribute('aria-label') ?? b.textContent).trim() === ${JSON.stringify(label)})`;
  const map = `[...document.querySelectorAll('main .maplibregl-map')].find((m) => m.getClientRects().length)`;
  type At = { lat: number; lng: number };
  /** Metres from the middle of the map to a point. */
  const away = async ({ lat, lng }: At) => {
    const [x, y] = (await page.evaluate<string>(`${map}.dataset.view`)).split(',').map(Number);
    return Math.hypot((x - lng) * 111_320 * Math.cos((lat * Math.PI) / 180), (y - lat) * 111_320);
  };
  const fix = async ({ lat, lng }: At) => {
    await page.evaluate(`window.__fix(${lat}, ${lng})`);
    await sleep(700);
  };
  const between = (a: At, b: At, k: number): At => ({ lat: a.lat + (b.lat - a.lat) * k, lng: a.lng + (b.lng - a.lng) * k });
  const tap = async (x: number, y: number) => {
    await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(900);
  };
  const press = async (label: string) => {
    const at = await page.evaluate<{ x: number; y: number } | null>(`(() => { const b = ${button(label)}; if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    if (!at) return false;
    await tap(at.x, at.y);
    return true;
  };
  try {
    // A GPS the sequence moves, in place of the one fix the states give.
    await page.onNewDocument(`navigator.geolocation.watchPosition = (ok) => { window.__auditGeo++; window.__fix = (latitude, longitude) => ok({ coords: { latitude, longitude, accuracy: 10 }, timestamp: Date.now() }); return 1; };`);
    await page.send('Emulation.setDeviceMetricsOverride', PHONE);
    await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await open(DAY);
    if (!(await until(`document.querySelector('main ol') && location.pathname.endsWith('/ruta/')`, 15000))) return [{ kind: 'flow', where, detail: 'the app opened again during a ride did not open on it' }];
    if (!(await until(`(${map})?.dataset.idle && window.__fix`, 20000))) return [{ kind: 'reach', where, detail: 'the ride’s map never drew' }];
    await fix(between(first, second, 0.2));
    await shot(page, 'opened');

    if (!(await press(gl.map.myLocation))) return [{ kind: 'reach', where, detail: 'no button on the ride’s map to go to the rider' }];
    for (const k of [0.4, 0.6]) {
      const at = between(first, second, k);
      await fix(at);
      if ((await away(at)) > 5) say(`held on the rider, the map is ${Math.round(await away(at))} m from the last fix`);
    }
    await shot(page, 'held');

    // Past the second stop, the third is the one to go to.
    await fix(second);
    if (!(await press(gl.companion.currentStop))) say('no «Parada actual» on the bus');
    else {
      if ((await away(third)) > 5) say(`«Parada actual» left the map ${Math.round(await away(third))} m from the next stop`);
      // Back where the ride began, far enough off the map for the reader's dot to have pulled it back.
      await fix(first);
      if ((await away(third)) > 5) say('the next fix took the map back from the stop the reader had gone to');
      const seen = await page.evaluate<boolean>(`(() => { const row = document.querySelector('main ol [aria-current=step]').getBoundingClientRect(), bar = document.querySelector('.trip-bar').getBoundingClientRect(); return row.bottom <= bar.top + 1 && row.top >= 0; })()`);
      if (!seen) say('«Parada actual» did not bring the stop’s row into sight');
      await shot(page, 'stop');
    }

    // On the dot itself, near enough the middle to be on the screen.
    const near = between(second, third, 0.95);
    await fix(near);
    const dot = await page.evaluate<{ x: number; y: number }>(`(() => { const r = (${map}).querySelector('.map-reader-dot').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await tap(dot.x, dot.y);
    if (!(await page.evaluate<boolean>(`!!${button(gl.map.stopFollowing)}`))) say('a tap on the reader’s own dot did not take hold of the map');
    const past = between(second, third, 0.6);
    await fix(past);
    if ((await away(past)) > 5) say(`held by a tap on the dot, the map is ${Math.round(await away(past))} m from the last fix`);

    // The same tab store, six hours on: over, and off the device.
    await page.goto('about:blank');
    await open(DAY + 6 * 3_600_000);
    if (!(await until(`document.querySelector('nav') && localStorage.getItem('urbanos-lugo-trip') === null`, 15000))) say('a ride six hours over was still kept on the device');
    else if (await page.evaluate<boolean>(`location.pathname.endsWith('/ruta/')`)) say('the app opened on a ride six hours over');
    return findings;
  } finally {
    await page.close();
  }
}

/**
 * The network map with a GPS that moves, for a reader who had allowed it, and the alarm of a stop
 * left on when the browser was closed. Every fix used to undo what a hand had just done: the map
 * dragged a kilometre away came back at the next one, a line picked was let go fifty metres on,
 * and the line asked for from its own page was dropped before it was drawn. Behind another tab
 * the GPS went on and the names were wiped off the map. And the alarm, gone with the browser,
 * said nothing: it rings now from whatever tab the app opens on, and says why there.
 */
export async function followedMap(browser: Browser): Promise<Finding[]> {
  const where = 'mapa, seguindo o lector';
  const findings: Finding[] = [];
  const say = (detail: string) => findings.push({ kind: 'flow', where, detail });
  const me = { lat: LUGO_CENTER[0], lng: LUGO_CENTER[1] };
  const alarm = BUS_STOPS.find((s) => getDistanceMeters(s.lat, s.lng, me.lat, me.lng) > 2000)!;
  const { page } = await worker(browser);
  const open = (path: string, stored: Record<string, string> = {}) =>
    page.goto(`${BASE}${path}#audit=${encodeURIComponent(JSON.stringify({ clock: DAY, stored: { 'urbanos-lugo-lang': 'gl', ...stored }, geo: 'granted', at: [me.lat, me.lng] } satisfies Prepared))}`);
  const until = (what: string, ms = 15000) => page.waitFor(what, ms).then(() => true, () => false);
  const map = `[...document.querySelectorAll('.maplibregl-map')].find((m) => m.querySelector('canvas').getAttribute('aria-label') === ${JSON.stringify(gl.map.networkRegion)})`;
  const fix = async (lat: number, lng = me.lng) => {
    await page.evaluate(`window.__fix?.(${lat}, ${lng})`);
    await sleep(700);
  };
  const away = async (lat: number) => {
    const [x, y] = (await page.evaluate<string>(`${map}.dataset.view`)).split(',').map(Number);
    return getDistanceMeters(y, x, lat, me.lng);
  };
  const picked = () => page.evaluate<boolean>(`!!${chip('true')}`);
  const chip = (on: string) => `[...document.querySelectorAll('main button[aria-pressed=${on}]')].find((b) => b.getClientRects().length && /^\\s*1\\.4/.test(b.textContent))`;
  const tab = (to: string) => page.evaluate(`[...document.querySelectorAll('nav a')].find((a) => a.getClientRects().length && a.pathname.endsWith(${JSON.stringify(to)})).click()`);
  try {
    await page.onNewDocument(`window.__gps = 0; navigator.geolocation.watchPosition = (ok) => { window.__gps++; window.__fix = (latitude, longitude) => ok({ coords: { latitude, longitude, accuracy: 10 }, timestamp: Date.now() }); return 1; }; navigator.geolocation.clearWatch = () => { window.__gps--; window.__fix = undefined; };`);
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });

    await open('/linhas/1.4/');
    if (!(await until(`document.getElementById('btn-view-line-map')`))) return [{ kind: 'reach', where, detail: 'no way from a line’s page to the map' }];
    await page.evaluate(`document.getElementById('btn-view-line-map').click()`);
    if (!(await until(`(${map})?.dataset.idle`, 30000))) return [{ kind: 'reach', where, detail: 'the network map never drew' }];
    await fix(me.lat);
    if (!(await picked())) say('opened from a line’s page, the map had let the line go for the reader’s position');

    await page.goto('about:blank');
    await open('/mapa/');
    if (!(await until(`(${map})?.dataset.idle && window.__fix`, 30000))) return [{ kind: 'reach', where, detail: 'the map did not follow a reader who had allowed it' }];
    await fix(me.lat);
    await sleep(600);
    await fix(me.lat + 0.0002);
    if ((await away(me.lat + 0.0002)) > 5) say(`following, the map is ${await away(me.lat + 0.0002)} m from the last fix`);
    const box = await page.evaluate<{ x: number; y: number }>(`(() => { const r = (${map}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...box });
    for (let k = 1; k <= 12; k++) await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', button: 'left', buttons: 1, x: box.x, y: box.y + k * 30 });
    await sleep(150);
    await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, x: box.x, y: box.y + 360 });
    await sleep(700);
    const dragged = await away(me.lat);
    await fix(me.lat + 0.0003);
    if (dragged < 300) findings.push({ kind: 'reach', where, detail: `the drag moved the map ${dragged} m, too little to test` });
    else if (Math.abs((await away(me.lat)) - dragged) > 5) say(`dragged ${dragged} m away, the map was taken back to ${await away(me.lat)} m by the next fix`);

    await page.evaluate(`(${chip('false')})?.click()`);
    await sleep(700);
    if (!(await picked())) findings.push({ kind: 'reach', where, detail: 'no line 1.4 to pick beside the map' });
    // Twice the fifty metres after which the lines nearby are read again.
    await fix(me.lat + 0.0012);
    if (!(await picked())) say('a line picked on the map was let go a hundred metres on');

    // Back on the reader, where the stops are near enough to be named.
    await page.evaluate(`[...document.querySelectorAll('button')].find((b) => b.getClientRects().length && (b.getAttribute('aria-label') ?? b.textContent).trim() === ${JSON.stringify(gl.map.myLocation)})?.click()`);
    await sleep(900);
    const ink = () => page.evaluate<number>(`(() => { const c = (${map}).querySelector('.map-names'); if (!c?.width) return 0; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; })()`);
    const named = await ink();
    await tab('/paradas/');
    await until(`!(${map}).getClientRects().length`);
    await sleep(300);
    if (await page.evaluate<number>('window.__gps')) say('behind another tab, the map went on reading the position');
    await fix(me.lat + 0.002);
    await tab('/mapa/');
    await until(`(${map}).getClientRects().length && window.__fix`);
    await sleep(400);
    if (!named) findings.push({ kind: 'reach', where, detail: 'no stop names on the map to lose' });
    else if (!(await ink())) say('the stop names were wiped off the map behind another tab');
    if (!(await page.evaluate<number>('window.__gps'))) say('back on the map, it no longer followed the reader');

    // The alarm left on: opened on the prices, which is no board, it rings there.
    await page.goto('about:blank');
    await open('/tarifas/', { 'urbanos-lugo-alerts': packAlerts({ alarm, watches: [] }, DAY)! });
    const said = `[...document.querySelectorAll('[role=alert]')].some((n) => n.getClientRects().length && n.textContent.includes(${JSON.stringify(gl.arrivals.alarmFired(alarm.name))}))`;
    if (!(await until('window.__fix'))) say('opened again with an alarm left on, the app was not watching for its stop');
    else {
      await fix(me.lat);
      if (await page.evaluate<boolean>(said)) say('the alarm rang two kilometres from its stop');
      await fix(alarm.lat, alarm.lng);
      if (!(await page.evaluate<boolean>(said))) say('at the stop of an alarm left on, nothing on the screen said so');
      if (await page.evaluate<boolean>(`localStorage.getItem('urbanos-lugo-alerts') !== null`)) say('an alarm that had rung was still kept on the device');
    }
    return findings;
  } finally {
    await page.close();
  }
}

/**
 * The answer on a computer, with the form still beside it. The bar over it says the time it was
 * asked for, and moves that one: with another time typed and not asked for yet, the old answer
 * stood under it. Two presses of «+15 min» are half an hour: the first one's answer arriving
 * dropped the second. A clock field emptied is now's, never midnight's. And a ride going on,
 * behind which the planner is, has no map of the planner's built under it.
 */
export async function heldAnswer(browser: Browser): Promise<Finding[]> {
  const where = 'ruta, a resposta ao carón do formulario';
  const findings: Finding[] = [];
  const say = (detail: string) => findings.push({ kind: 'flow', where, detail });
  const { page } = await worker(browser);
  const T = words(gl);
  const run = <R>(body: string) => page.call<R>(`async function (T) {${REACH}${body}}`, T);
  /** The clock in the answer's bar, and the hour the answer sets off at. */
  const read = `const bar = [...document.querySelectorAll('main [aria-live=polite]')].find((n) => n.getClientRects().length && /\\d\\d:\\d\\d/.test(n.textContent));
    const step = (sign) => all().find((b) => b.closest('main') && b.textContent.trim().startsWith(sign + '15'));
    const settled = () => until(() => !document.querySelector('main [aria-busy="true"], main .calc-dots'), 12000);
    const asked = () => { const b = [...document.querySelectorAll('main [aria-live=polite]')].find((n) => n.getClientRects().length && /\\d\\d:\\d\\d/.test(n.textContent)); return b ? b.textContent.match(/\\d\\d:\\d\\d/)[0] : ''; };`;
  try {
    await page.send('Emulation.setDeviceMetricsOverride', DESKTOP);
    await page.goto(`${BASE}/ruta/#audit=${encodeURIComponent(JSON.stringify({ clock: DAY, stored: { 'urbanos-lugo-lang': 'gl' }, geo: 'none', at: LUGO_CENTER } satisfies Prepared))}`);
    await page.waitFor(`document.getElementById('input-origin-query')`);
    await sleep(600);
    const got = await run<true | string>(`await openWhen(); if (!press(seeText(T.depart))) return 'no depart-at mode'; await pause(300);
      const clock = document.querySelector('main input[type=time]'); if (!clock) return 'no clock field'; fill(clock, '12:00'); await pause(200);
      ${planned} return true;`);
    if (got !== true) return [{ kind: 'reach', where, detail: String(got) }];
    const [first, typed, moved] = await run<string[]>(`${read} const first = asked(); fill(document.querySelector('main input[type=time]'), '18:00'); await pause(400); const typed = asked();
      press(step('+')); await pause(300); await settled(); await pause(600); return [first, typed, asked()];`);
    if (first !== '12:00') findings.push({ kind: 'reach', where, detail: `asked for 12:00, the answer's bar says «${first}»` });
    if (typed !== '12:00') say(`18:00 typed and not asked for, the 12:00 answer says it is for ${typed}`);
    if (moved !== '12:15') say(`«+15 min» on the 12:00 answer made it ${moved}`);
    // Pressed again at several moments of the first one's answer arriving.
    for (const gap of [0, 90, 160, 220]) {
      const [before, after, link] = await run<string[]>(`${read} const before = asked(); press(step('+')); await pause(${gap}); press(step('+')); await pause(300); await settled(); await pause(700); return [before, asked(), decodeURIComponent(location.search + ' ' + JSON.stringify(history.state))];`);
      const [h, m] = before.split(':').map(Number);
      const due = `${String(Math.floor((h * 60 + m + 30) / 60)).padStart(2, '0')}:${String((m + 30) % 60).padStart(2, '0')}`;
      if (after !== due) say(`two presses of «+15 min», ${gap} ms apart, took ${before} to ${after}`);
      else if (!link.includes(due)) say(`the bar says ${due} and the answer is for another time: ${link.slice(0, 200)}`);
    }
    const emptied = await run<string[]>(`${read} fill(document.querySelector('main input[type=time]'), ''); await pause(200); press(seeText(T.calculate)); await pause(300); await settled(); await pause(500); return [asked(), document.querySelector('main input[type=time]').value];`);
    if (emptied.some((at) => at !== '09:12')) say(`with the clock field emptied at 09:12, the trip is for ${emptied.join(' and the field says ') || 'no time at all'}`);

    // The phone, and a ride: «Saír agora» gives the focus back, and the planner behind the ride builds nothing.
    await page.goto('about:blank');
    await page.send('Emulation.setDeviceMetricsOverride', PHONE);
    await page.goto(`${BASE}/ruta/#audit=${encodeURIComponent(JSON.stringify({ clock: DAY, stored: { 'urbanos-lugo-lang': 'gl' }, geo: 'granted', at: LUGO_CENTER } satisfies Prepared))}`);
    await page.waitFor(`document.getElementById('btn-plan-when')`);
    await sleep(600);
    const focus = await run<string>(`await openWhen(); press([...document.querySelectorAll('#plan-when button')][0]); await pause(400); return document.activeElement.id || document.activeElement.tagName;`);
    if (focus !== 'btn-plan-when') say(`«Saír agora» left the focus on ${focus}`);
    const riding = await run<true | string>(`${planned} if (!press(all().find((b) => b.textContent.trim() === T.start))) return 'no ride button'; await pause(1200); return true;`);
    if (riding !== true) return [...findings, { kind: 'reach', where, detail: String(riding) }];
    // The browser closed and opened again: only what the device keeps, and no answer under the ride.
    const ride = await page.evaluate<string | null>(`localStorage.getItem('urbanos-lugo-trip')`);
    await page.goto('about:blank');
    await page.goto(`${BASE}/ruta/#audit=${encodeURIComponent(JSON.stringify({ clock: DAY, stored: { 'urbanos-lugo-lang': 'gl', 'urbanos-lugo-trip': ride ?? '' }, geo: 'granted', at: LUGO_CENTER } satisfies Prepared))}`);
    await page.waitFor(`document.querySelector('.maplibregl-map[data-idle]')`, 20_000);
    await sleep(3500);
    const hidden = await page.evaluate<number>(`[...document.querySelectorAll('.maplibregl-map')].filter((m) => !m.getClientRects().length).length`);
    if (hidden) say(`under a ride taken up again there is ${hidden} map nobody sees`);
    return findings;
  } finally {
    await page.close();
  }
}

/**
 * The network map asked for things one after another. A line asked for from a stop's board is
 * framed: the stop chosen before took the map to itself. The reader's position asked for twice
 * keeps one watch, not two with one never let go. A name under a button is the button's to answer.
 */
export async function askedOfMap(browser: Browser): Promise<Finding[]> {
  const where = 'mapa, pedido unha cousa tras outra';
  const findings: Finding[] = [];
  const say = (detail: string) => findings.push({ kind: 'flow', where, detail });
  const { page } = await worker(browser);
  const T = words(gl);
  const until = (what: string, ms = 15000) => page.waitFor(what, ms).then(() => true, () => false);
  const map = `[...document.querySelectorAll('.maplibregl-map')].find((m) => m.querySelector('canvas').getAttribute('aria-label') === ${JSON.stringify(gl.map.networkRegion)})`;
  const open = (path: string, geo: Prepared['geo'] = 'none') =>
    page.goto(`${BASE}${path}#audit=${encodeURIComponent(JSON.stringify({ clock: DAY, stored: { 'urbanos-lugo-lang': 'gl' }, geo, at: LUGO_CENTER } satisfies Prepared))}`);
  try {
    // The position comes when the check says, as inside a building: the second press lands while the first still waits.
    await page.onNewDocument(`navigator.geolocation.watchPosition = (ok) => { window.__fix = () => ok({ coords: { latitude: ${LUGO_CENTER[0]}, longitude: ${LUGO_CENTER[1]}, accuracy: 10 }, timestamp: Date.now() }); return 1; }; navigator.geolocation.clearWatch = () => {};`);
    await page.send('Emulation.setDeviceMetricsOverride', { ...DESKTOP, height: 900 });
    /** From a line's page to the map: the view it opens on. */
    const view = async () => {
      await page.evaluate(`document.getElementById('btn-view-line-map').click()`);
      await until(`(${map})?.dataset.idle`, 30000);
      await sleep(1500);
      return page.evaluate<string>(`(${map})?.dataset.view ?? ''`);
    };
    const onLine = `location.pathname.includes('/linhas/') && document.getElementById('btn-view-line-map')`;
    // By way of an answer: its map brings the streets a line is framed by, which otherwise come after the network map and hide the fault.
    await open('/ruta/');
    await page.waitFor(`document.getElementById('input-origin-query')`);
    await sleep(600);
    const line = await page.call<string>(`async function (T, board, see) {${REACH}${planned}
      await until(() => document.querySelector('main .maplibregl-map[data-idle]'), 15000);
      const stop = all().find((b) => b.closest('main') && b.parentElement.textContent.trim().startsWith(board)); if (!stop) return 'no stop to open in the answer'; stop.click();
      const badge = () => all().find((b) => b.closest('main') && (b.getAttribute('aria-label') || '').startsWith(see + ' '));
      if (!(await until(badge))) return 'no line on the stop’s board'; const b = badge(); b.click(); return b.getAttribute('aria-label').slice(see.length + 1);}`, T, gl.planner.board, gl.arrivals.seeLine);
    if (!(await until(onLine, 6000))) findings.push({ kind: 'reach', where, detail: `from a trip to a stop, a line and the map: ${line}` });
    else {
      const asked = await view();
      const path = `/linhas/${BUS_LINES.find((l) => l.number === line)?.id}/`;
      await page.goto('about:blank');
      await open(path);
      if (!(await until(onLine))) return [{ kind: 'reach', where, detail: `no page at ${path}` }];
      const framed = await view();
      const [a, b] = [framed, asked].map((v) => v.split(',').map(Number));
      if (!(getDistanceMeters(a[1], a[0], b[1], b[0]) < 200) || Math.abs(a[2] - b[2]) > 0.3) say(`the ${line} asked for from a stop's board is not framed: the map is at ${asked}, and from the line's own page at ${framed}`);
    }

    await page.goto('about:blank');
    await open('/mapa/');
    if (!(await until(`(${map})?.dataset.idle`, 30000))) return [...findings, { kind: 'reach', where, detail: 'the network map never drew' }];
    const nearby = `[...document.querySelectorAll('button[aria-pressed]')].find((b) => b.getClientRects().length && b.textContent.trim() === ${JSON.stringify(gl.map.nearbyFilter)})`;
    if (!(await page.evaluate<boolean>(`(() => { const b = ${nearby}; b?.click(); return !!b; })()`))) return [...findings, { kind: 'reach', where, detail: 'no «nearby» beside the map' }];
    await sleep(700);
    await page.evaluate(`${nearby}?.click()`);
    await sleep(700);
    await page.evaluate(`window.__fix?.()`);
    await sleep(9000);
    const [following, refused] = await page.evaluate<boolean[]>(`[!!document.querySelector('.map-reader-dot'), document.querySelector('main').textContent.includes(${JSON.stringify(gl.map.locationDenied)})]`);
    if (!following && !refused) findings.push({ kind: 'reach', where, detail: 'the reader was never put on the map' });
    if (refused) say('asked for twice, the position came, and nine seconds later the map said it was refused');

    // Every spot of the map, clicked on one of the boxes that lie over it, then on the map itself: the names are drawn, not elements.
    const tapped = (on: string) => page.evaluate<boolean>(`(async () => { const m = ${map}, r = m.getBoundingClientRect(), el = m.querySelector('${on}');
      const open = () => !!document.querySelector('.map-sheet-up');
      for (let y = r.top + 90; y < r.bottom - 90; y += 14) { for (let x = r.left + 40; x < r.right - 40; x += 14) el.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x, clientY: y })); await new Promise((d) => setTimeout(d)); if (open()) return true; }
      return false; })()`);
    if (await tapped('.maplibregl-control-container')) say('a click on what lies over a stop’s name opened the stop under it');
    else if (!(await tapped('canvas.maplibregl-canvas'))) findings.push({ kind: 'reach', where, detail: 'no stop’s name on the map answered a click, so the one over it proves nothing' });
    return findings;
  } finally {
    await page.close();
  }
}

/**
 * The app with site data refused -- Chrome's "don't allow sites to save data", which some
 * readers turn on and some webviews ship with. Reading `window.localStorage` then throws,
 * and one read left outside a try blanked the whole page. A browser of its own, because the
 * setting is read when the profile opens; a getter faked in the page is not the same thing.
 */
async function siteDataRefused(): Promise<Finding[]> {
  const executable = findChromium();
  if (!executable) return [{ kind: 'reach', where: 'storage', detail: 'no Chromium to launch with the setting' }];
  const browser = await launch(executable, true, { profile: { default_content_setting_values: { cookies: 2 } } });
  const findings: Finding[] = [];
  try {
    const page = await browser.newPage();
    await guard(page, () => 'incidents');
    await page.send('Emulation.setDeviceMetricsOverride', PHONE);
    const errors = page.uncaught();
    await page.goto(`${BASE}/`);
    await sleep(2500);
    const state = await page.evaluate<{ refused: boolean; nav: number }>(
      `(() => { let refused = false; try { window.localStorage; } catch (e) { refused = true; } return { refused, nav: document.querySelectorAll('nav a, nav button').length }; })()`,
    );
    if (!state.refused) findings.push({ kind: 'reach', where: 'storage', detail: 'the setting never reached the page: localStorage was readable, so this proved nothing' });
    if (state.nav === 0) findings.push({ kind: 'console', where: 'storage', detail: 'nothing rendered: the page has no navigation' });
    // The same setting refuses the service worker's registration, and the browser says so; that is its answer, not a fault.
    for (const line of errors.filter((e) => !/ServiceWorker/.test(e))) findings.push({ kind: 'console', where: 'storage', detail: `uncaught: ${line}` });
  } finally {
    browser.close();
  }
  return findings;
}

/**
 * The map's drawing context taken away and not given back, as a phone does with an app left for
 * another. The map was blank, and then a notice, until the page was reloaded. Built again, it
 * looks where it was looking; lost once more it is the notice, and coming back to the page
 * tries again.
 */
async function contextLost(browser: Browser): Promise<Finding[]> {
  const where = 'contexto do mapa';
  const page = await browser.newPage();
  const map = `document.querySelector('.maplibregl-map[data-idle] canvas.maplibregl-canvas')`;
  const lose = `(() => { const c = document.querySelector('canvas.maplibregl-canvas'); window.__lost = c; c.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext(); return true; })()`;
  const view = `document.querySelector('.maplibregl-map').dataset.view`;
  const within = async (ms: number, expression: string) => {
    for (const until = Date.now() + ms; Date.now() < until; await sleep(200)) if (await page.evaluate<boolean>(`!!(${expression})`)) return true;
    return false;
  };
  try {
    await guard(page, () => 'quiet');
    await page.send('Emulation.setDeviceMetricsOverride', PHONE);
    await page.goto(`${BASE}/mapa/`);
    if (!(await within(20000, map))) return [{ kind: 'reach', where, detail: 'the map never drew' }];
    const before = await page.evaluate<string>(view);
    await page.evaluate(lose);
    if (!(await within(8000, `${map} && ${map} !== window.__lost`))) return [{ kind: 'flow', where, detail: 'with its context lost and not given back, the map is blank until a reload' }];
    const after = await page.evaluate<string>(view);
    if (after !== before) return [{ kind: 'flow', where, detail: `built again, the map looks somewhere else: ${before} became ${after}` }];
    await page.evaluate(lose);
    if (!(await within(12000, `!document.querySelector('canvas.maplibregl-canvas') && document.querySelector('main [role=status]')`))) return [{ kind: 'flow', where, detail: 'lost again on the map built for it, the context is neither back nor said to be gone' }];
    await page.evaluate(`document.dispatchEvent(new Event('visibilitychange'))`);
    return (await within(12000, map)) ? [] : [{ kind: 'flow', where, detail: 'the page come back to, the map is not tried again' }];
  } finally {
    await page.close();
  }
}

/**
 * The map drawn whole, from this site alone: its tiles, letters and icons asked for and given,
 * and nothing asked of any other host. Everywhere else in this audit its tiles come empty.
 *
 * `aside`: with the browser saying when a shader program is linked, and the first answers «not
 * yet» (shadersAside.ts). The software GPU here does not say, so without this that way of drawing,
 * which leans on how the renderer takes a program it could not make, ran in no check: every
 * program linked has to be drawn with in the end.
 */
async function ownMap(browser: Browser, aside = false): Promise<Finding[]> {
  const where = aside ? 'o mapa, cos programas enlazados á parte' : 'o mapa desta web';
  const page = await browser.newPage(true);
  if (aside)
    await page.onNewDocument(`(() => {
      const gl = WebGL2RenderingContext.prototype, { getExtension, getProgramParameter, linkProgram, useProgram } = gl, asked = new Map();
      window.__linked = new Set(); window.__used = new Set(); window.__early = 0;
      gl.getExtension = function (name) { return name === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: 0x91b1 } : getExtension.call(this, name); };
      gl.getProgramParameter = function (p, name) {
        if (name === 0x91b1) { asked.set(p, (asked.get(p) ?? 0) + 1); return asked.get(p) > 3; }
        if (name === this.LINK_STATUS && !(asked.get(p) > 3)) window.__early++;
        return getProgramParameter.call(this, p, name);
      };
      gl.linkProgram = function (p) { window.__linked.add(p); linkProgram.call(this, p); };
      gl.useProgram = function (p) { if (p) window.__used.add(p); useProgram.call(this, p); };
    })()`);
  const asked = { tiles: 0, fonts: 0, sprite: 0 };
  const outside: string[] = [];
  try {
    await guard(
      page,
      () => 'quiet',
      (url) => {
        const kind = /\/map\/(tiles|fonts|sprite)/.exec(url.pathname)?.[1] as keyof typeof asked | undefined;
        if (kind) asked[kind]++;
        if (/^https?:$/.test(url.protocol) && url.host !== audited) outside.push(url.href);
      },
      true,
    );
    const said: string[] = [];
    page.on('Log.entryAdded', (p) => void ((p.entry as { level: string }).level === 'error' && said.push(String((p.entry as { text: string }).text).slice(0, 200))));
    page.on('Runtime.consoleAPICalled', (p) => void (p.type === 'error' && said.push(JSON.stringify((p.args as { value?: unknown; description?: string }[]).map((a) => a.value ?? a.description)).slice(0, 200))));
    await page.send('Log.enable');
    await page.send('Emulation.setDeviceMetricsOverride', PHONE);
    await page.goto(`${BASE}/mapa/`);
    const drawn = `!!document.querySelector('.maplibregl-map[data-idle] canvas.maplibregl-canvas')`;
    let idle = false;
    for (const until = Date.now() + 30000; !idle && Date.now() < until; await sleep(200)) idle = await page.evaluate<boolean>(drawn);
    if (!idle) return [{ kind: 'reach', where, detail: 'the map never finished drawing' }];
    const findings: Finding[] = [];
    if (asked.tiles < 4 || !asked.fonts || !asked.sprite) findings.push({ kind: 'flow', where, detail: `the map asked for ${asked.tiles} tiles, ${asked.fonts} sets of letters and ${asked.sprite} files of icons` });
    if (aside) {
      const [linked, used, early] = await page.evaluate<number[]>('[__linked.size, [...__linked].filter((p) => __used.has(p)).length, __early]');
      if (!linked || used < linked) findings.push({ kind: 'flow', where, detail: `${linked} shader programs linked and ${used} drawn with: the rest of the map is missing` });
      if (early) findings.push({ kind: 'flow', where, detail: `${early} shader programs asked for before they were linked: the page stands still for each` });
    }
    if (outside.length) findings.push({ kind: 'flow', where, detail: `the map asks another host: ${outside[0]}` });
    if (said.length) findings.push({ kind: 'console', where, detail: said[0] });
    return findings;
  } finally {
    await page.close();
  }
}

/* ------------------------------------------------------------------------------------- */
/* The run                                                                               */
/* ------------------------------------------------------------------------------------- */

// Imported by visualDiff.ts for its states; run, it audits.
let ran = false;
// The run, not awaited at the top: the journeys are imported from inside it and import this
// file, and with the run awaited here this file never finished loading, so that import waited
// for the run that waited for it. audit:browser stopped at the journeys, the browser idle.
let audit: Promise<unknown> = Promise.resolve();
if (process.argv[1] && /auditBrowser\.ts$/.test(process.argv[1])) {
  const quick = process.argv[2] === 'quick';
  const PASSES: Pass[] = quick
    ? [{ name: 'phone gl', desktop: false, lang: 'gl', themes: ['light', 'dark'], deep: true }]
    : [
        { name: 'phone gl', desktop: false, lang: 'gl', themes: ['light', 'dark'], deep: true },
        { name: 'phone es', desktop: false, lang: 'es', themes: ['light'], deep: false },
        { name: 'phone en', desktop: false, lang: 'en', themes: ['light'], deep: false },
        { name: 'desktop gl', desktop: true, lang: 'gl', themes: ['light', 'dark'], deep: true },
      ];
  const PAGES = Number(process.env.AUDIT_PAGES ?? 4);

  const started = Date.now();
  audit = withBrowser(async (browser) => {
    ran = true;
    // For an edit loop: AUDIT_STATES and AUDIT_PASSES take a pattern for the state ("ruta/hora")
    // and the pass ("desktop"); the sequences after the states run whatever these say.
    const only = (pattern: string | undefined, value: string) => !pattern || new RegExp(pattern).test(value);
    // CI runs the audit in parts side by side (ci.yml): AUDIT_PART=states, the states of the passes
    // AUDIT_PASSES names; =sequences, the checks after them; =journeys, the journeys; unset, all of
    // it. A part that names nothing to audit is a gate that passes by not looking, so it fails.
    const part = process.env.AUDIT_PART;
    if (part && !['states', 'sequences', 'journeys'].includes(part)) throw new Error(`AUDIT_PART=${part}: it is states, sequences or journeys`);
    const runs = (p: string) => !part || part === p;
    const jobs = !runs('states') ? [] : PASSES.filter((pass) => only(process.env.AUDIT_PASSES, pass.name)).flatMap((pass) =>
      STATES.filter((s) => !(pass.desktop && s.phoneOnly) && !(!pass.desktop && s.desktopOnly) && only(process.env.AUDIT_STATES, label(s))).map((state) => ({ pass, state })),
    );
    if (part === 'states' && !jobs.length) throw new Error(`AUDIT_PART=states with no state in AUDIT_PASSES=${process.env.AUDIT_PASSES ?? ''}`);
    const results: Result[] = [];
    let next = 0;
    await Promise.all(
      Array.from({ length: Math.min(PAGES, jobs.length) }, async () => {
        const w = await worker(browser);
        while (next < jobs.length) {
          const { pass, state } = jobs[next++];
          try {
            results.push(...(await runState(w, pass, state)));
          } catch (error) {
            results.push({ pass: pass.name, state: label(state), theme: pass.themes[0], findings: [{ kind: 'reach', where: label(state), detail: `the run broke: ${String(error).slice(0, 200)}` }], measured: 0, named: 0, tightest: Infinity, axePassed: 0, review: [], title: '', nav: '' });
          }
        }
        await w.page.close();
      }),
    );
    const extra: { name: string; findings: Finding[] }[] = [];
    /** A sequence that breaks is a check that did not run, which is a finding, not a crash. */
    const sequence = async (name: string, run: () => Promise<Finding[]>) => {
      try {
        extra.push({ name, findings: await run() });
      } catch (error) {
        extra.push({ name, findings: [{ kind: 'reach', where: name, detail: `the run broke: ${String(error).slice(0, 200)}` }] });
      }
    };
    let visited = 'menu not opened';
    if (runs('sequences')) {
      await sequence('keyboard: the menu, both ways, and the planner', async () => {
        const kb = await keyboard(browser);
        visited = kb.visited;
        return kb.findings;
      });
      await sequence('map: hover labels and panning without a drag', () => mapPointer(browser));
      await sequence('forced colours', () => forced(browser));
      await sequence('reduced motion', () => motion(browser));
      await sequence('site data refused', () => siteDataRefused());
      await sequence('the bottom bar where the screen ends, with the page itself scrolled', () => pinnedBar(browser));
      await sequence('a stop’s rows held still under a finger while the board is read again', () => heldBoard(browser));
      await sequence('the ride: taken up again in a new tab, its map held on the rider, and gone once it is over', () => rideTakenUp(browser));
      await sequence('map: following the reader, and left where a hand puts it; the alarm left on', () => followedMap(browser));
      await sequence('map: none built behind the planner while a field is in use', () => fieldBeforeMap(browser));
      await sequence('motion: a list thrown to its end, a button pressed, and neither with less motion', () => handAnswers(browser));
      await sequence('map: left as it was behind another tab', () => hiddenMapKept(browser));
      await sequence('map: beside the planner’s form, with a mouse', () => cityMap(browser));
      await sequence('the planner’s answer, beside a form that goes on changing', () => heldAnswer(browser));
      await sequence('map: the line asked for after a stop, the reader asked for twice, and a control over a name', () => askedOfMap(browser));
      await sequence('map: there on a second visit', () => mapOnReturn(browser));
      await sequence('map: drawn whole, from this site alone', () => ownMap(browser));
      await sequence('map: its shaders linked aside, and drawn whole', () => ownMap(browser, true));
      await sequence('map: its context lost and not given back', () => contextLost(browser));
      await sequence('promises: the policy in force, the camera off, a scanned pole’s minutes gone', () => promises(browser));
    }
    // Imported here and not at the top: journeys.ts builds its page helpers from this file's,
    // which do not exist yet while this file is still being read.
    if (runs('journeys')) await sequence('journeys: every task through every way in, by touch, on two phones, and back', async () => (await (await import('./journeys')).journeys(browser)).flatMap((run) => run.findings));

    // 3.2.3 and 2.4.2, across the states of a pass: the navigation is the same in the same
    // order everywhere, and each screen has a title of its own.
    for (const pass of PASSES) {
      const mine = results.filter((r) => r.pass === pass.name && r.theme === pass.themes[0]);
      const navs = new Map<string, string[]>();
      for (const r of mine) if (r.nav) navs.set(r.nav, [...(navs.get(r.nav) ?? []), r.state]);
      if (navs.size > 1) extra.push({ name: `${pass.name}: navigation`, findings: [{ kind: 'nav', where: pass.name, detail: `the navigation differs between states: ${[...navs.entries()].map(([n, s]) => `"${n}" on ${s.slice(0, 3).join(', ')}`).join(' / ')}` }] });
      const titles = new Map<string, Set<string>>();
      // A state that never drew has no title to share; the reach finding already says so.
      for (const r of mine) if (r.title) titles.set(r.state.split('/')[0], (titles.get(r.state.split('/')[0]) ?? new Set()).add(r.title));
      const perScreen = [...titles.entries()].map(([screen, set]) => [screen, [...set][0]] as const);
      const shared = perScreen.filter(([, t], i) => perScreen.findIndex(([, u]) => u === t) !== i);
      if (shared.length) extra.push({ name: `${pass.name}: titles`, findings: shared.map(([screen, t]) => ({ kind: 'title' as Kind, where: screen, detail: `2.4.2: "${t}" is the title of another screen too` })) });
    }

    /* --- the report --- */
    results.sort((a, b) => (a.pass + a.state + a.theme).localeCompare(b.pass + b.state + b.theme));
    console.log('\n=== what was looked at ===');
    for (const pass of PASSES) {
      console.log(`\n  ${pass.name}`);
      for (const r of results.filter((x) => x.pass === pass.name)) {
        const reach = r.findings.filter((f) => f.kind === 'reach');
        console.log(
          `    ${r.state.padEnd(26)} ${r.theme.padEnd(5)} ${String(r.measured).padStart(4)} texts, tightest ${r.tightest === Infinity ? '  - ' : r.tightest.toFixed(2)}, ${String(r.named).padStart(3)} named, axe ${String(r.axePassed).padStart(2)} rules passed` +
            (r.focus ? `, Tab ${r.focus.reached}/${r.focus.of}` : '') +
            (reach.length ? `  [NOT REACHED: ${reach.map((f) => f.detail).join('; ')}]` : ''),
        );
      }
    }

    const all = [...results.flatMap((r) => r.findings.map((f) => ({ ...f, at: `${r.pass} · ${r.state} · ${r.theme}` }))), ...extra.flatMap((e) => e.findings.map((f) => ({ ...f, at: e.name })))];
    for (const kind of Object.keys(KINDS) as Kind[]) {
      const rows = all.filter((f) => f.kind === kind);
      console.log(`\n=== ${KINDS[kind]} ===${rows.length ? `  ${rows.length}` : '  none'}`);
      // The same defect in every theme and pass is one defect: grouped by where and what.
      const grouped = new Map<string, string[]>();
      for (const f of rows) grouped.set(`${f.where}\n      ${f.detail}`, [...(grouped.get(`${f.where}\n      ${f.detail}`) ?? []), f.at]);
      for (const [what, where] of [...grouped.entries()].slice(0, 60)) console.log(`    ${what}\n      in ${where.length > 3 ? `${where.slice(0, 3).join('; ')} and ${where.length - 3} more` : where.join('; ')}`);
      if (grouped.size > 60) console.log(`    ... and ${grouped.size - 60} more`);
    }

    const review = new Map<string, number>();
    for (const r of results) for (const item of r.review) review.set(item.split(' ')[0], (review.get(item.split(' ')[0]) ?? 0) + 1);
    console.log('\n=== axe could not decide (needs a look, not a failure) ===');
    console.log(review.size ? `  ${[...review.entries()].map(([id, n]) => `${id} in ${n} state${n === 1 ? '' : 's'}`).join(', ')}` : '  nothing');
    console.log(`\n=== keyboard ===\n  ${visited}`);

    // Everything, for whoever wants to count or compare two runs: AUDIT_JSON=path.
    if (process.env.AUDIT_JSON) writeFileSync(process.env.AUDIT_JSON, JSON.stringify({ results: results.map(({ review: _, ...r }) => r), extra }, null, 1));

    const gated = all.filter((f) => !HOUSE.includes(f.kind));
    console.log('\n=== totals ===');
    console.log(`  ${results.length} state-theme measurements over ${new Set(results.map((r) => r.pass + r.state)).size} states and ${PASSES.length} passes, in ${Math.round((Date.now() - started) / 1000)} s`);
    console.log(`  ${results.reduce((s, r) => s + r.measured, 0)} texts measured, ${results.reduce((s, r) => s + r.named, 0)} controls named`);
    console.log(`  WCAG 2.2 A/AA: ${gated.length} finding${gated.length === 1 ? '' : 's'}${gated.length ? ` (${(Object.keys(KINDS) as Kind[]).filter((k) => !HOUSE.includes(k)).map((k) => [k, gated.filter((f) => f.kind === k).length] as const).filter(([, n]) => n).map(([k, n]) => `${k} ${n}`).join(', ')})` : ''}`);
    console.log(`  settle: ${unlanded.animations} animation${unlanded.animations === 1 ? '' : 's'} run to their end after the wait, on pages short of frames`);
    console.log(`  house bar: under 12 px ${all.filter((f) => f.kind === 'size').length}, under 44 px ${all.filter((f) => f.kind === 'target44').length}, under 48 px between the bars ${all.filter((f) => f.kind === 'room').length}`);
    if (gated.length) process.exitCode = 1;
  });
}
// Under CI a run that audited nothing is a failure, or the gate passes by not looking: one that
// could not start, and one launched in a way the line above does not recognise, which printed
// nothing and exited 0. Only the photograph, journey and WebKit tools, which import from here, are let off.
void audit
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    if (!ran && process.env.CI && !/(visualDiff|journeys|auditWebkit)\.ts$/.test(process.argv[1] ?? '')) process.exitCode = 1;
  });
