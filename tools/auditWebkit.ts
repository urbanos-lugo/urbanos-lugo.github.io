/**
 * The browser audit's states in WebKit, the engine under Safari. Every state a phone reaches is
 * prepared and answered as audit:browser prepares and answers it -- the same pinned clock, stored
 * data, location and fixtures, every other host refused -- and in each one the setup has to reach
 * it, what the state has to announce has to be there, nothing may throw or log an error, and
 * nothing may run off the side of the screen. The WCAG measures stay in audit:browser, in Chromium.
 *
 *   pnpm build && PORT=3002 pnpm start             # in another terminal
 *   pnpm exec playwright-core install webkit       # once per playwright-core version
 *   pnpm run audit:webkit
 *
 * Playwright's WebKit is built from WebKit's main branch, ahead of the Safari people have, and on
 * Linux it is not iOS. What it finds is what the engine does differently from Chromium; not what
 * an older Safari lacks, and nothing of iOS itself, which docs/PROBA-no-telefono.md tries by hand.
 *
 * AUDIT_WEBKIT_PAGES pages at a time (2), AUDIT_STATES narrows by name, AUDIT_EVIDENCE=<dir>
 * keeps the screen and the findings of every state that fails. Exits 1 on any finding, and when
 * nothing ran.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { devices, webkit, type Browser, type ConsoleMessage } from 'playwright-core';
import { answerFor, DAY, DICT, label, NIGHT, noise, PREPARE, REACH, refused, STATES, words, type Api, type Prepared, type State } from './auditBrowser';
import { BASE } from './cdp';
import { LUGO_CENTER } from '../src/data/transitData';

const PHONE = devices['iPhone 13'];
/**
 * What WebKit says of this setup rather than of the app: the service worker this audit blocks, and
 * a note on every page served with server.ts's Cross-Origin-Opener-Policy and no embedder policy,
 * which is on purpose (the app needs no SharedArrayBuffer) and which GitHub Pages never sends.
 */
const chatter = /^Service Worker registration blocked by Playwright$|not cross-origin isolated because the Cross-Origin-Embedder-Policy header is missing/;
const T = JSON.stringify(words(DICT.gl));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Visit {
  state: string;
  findings: string[];
  ms: number;
}

async function visit(browser: Browser, state: State): Promise<Visit> {
  const started = performance.now();
  const findings: string[] = [];
  const api: Api = state.api ?? 'incidents';
  // On the runner's clock when asked to be the runner, as audit:browser does; otherwise the
  // machine's, which is the zone DAY and NIGHT were read in.
  const context = await browser.newContext({ ...PHONE, serviceWorkers: 'block', timezoneId: process.env.AUDIT_RUNNER ? 'UTC' : undefined });
  try {
    await context.route('**/*', async (route) => {
      const a = answerFor(new URL(route.request().url()), api);
      try {
        if ('refused' in a) return await route.abort(a.refused === 'blocked' ? 'blockedbyclient' : 'internetdisconnected');
        // The policy's upgrade-insecure-requests sends every resource of http://localhost to
        // https, where nothing answers: Chromium exempts localhost from it and WebKit does not.
        // Taken off the page and its header here, over http only; the rest of the policy holds.
        if ('through' in a && route.request().resourceType() === 'document' && BASE.startsWith('http:')) {
          const response = await route.fetch();
          const off = (csp: string) => csp.replace(/;\s*upgrade-insecure-requests/, '');
          const headers = { ...response.headers() };
          if (headers['content-security-policy']) headers['content-security-policy'] = off(headers['content-security-policy']);
          return await route.fulfill({ response, headers, body: off(await response.text()) });
        }
        if ('through' in a) return await route.continue();
        if ('empty' in a) return await route.fulfill({ status: 200, body: '' });
        if (a.afterMs) await sleep(a.afterMs);
        await route.fulfill({ status: a.status, contentType: 'application/json', body: JSON.stringify(a.body) });
      } catch {
        // The state ended and its page closed while the answer waited.
      }
    });
    await context.addInitScript(PREPARE);
    const page = await context.newPage();
    // What refusing the other hosts, or answering the API with a failure, makes WebKit say: this
    // audit's doing, not the app's. WebKit names the resource as the message's location.
    const ours = (m: ConsoleMessage) => {
      const where = m.location().url;
      if (!/^Failed to load resource/.test(m.text()) || !where) return false;
      const a = answerFor(new URL(where), api);
      return 'refused' in a || ('status' in a && a.status >= 400);
    };
    page.on('pageerror', (e) => findings.push(`threw: ${e.message.replace(/\s+/g, ' ').slice(0, 220)}`));
    page.on('console', (m) => {
      if (m.type() !== 'error' && m.type() !== 'warning') return;
      const text = m.text().replace(/\s+/g, ' ').slice(0, 220);
      if (!noise.test(text) && !refused.test(text) && !chatter.test(text) && !ours(m)) findings.push(`${m.type()}: ${text}`);
    });

    const saveEvidence = async () => {
      const evidence = process.env.AUDIT_EVIDENCE;
      if (!evidence || !findings.length) return;
      mkdirSync(evidence, { recursive: true });
      const name = `webkit ${label(state)}`.replace(/[^\w-]+/g, '_');
      await page.screenshot({ path: join(evidence, `${name}.png`) }).catch(() => undefined);
      writeFileSync(join(evidence, `${name}.txt`), findings.join('\n') + '\n');
    };

    const prepared: Prepared = {
      clock: state.night ? NIGHT : DAY,
      stored: { ...(state.stored ?? {}), 'urbanos-lugo-lang': 'gl', 'urbanos-lugo-theme': 'light' },
      geo: state.geo ?? 'none',
      at: LUGO_CENTER,
    };
    const path = state.screen === 'paradas' ? '' : `${state.screen}/`;
    await page.goto(`${BASE}/${path}${state.query ?? ''}#audit=${encodeURIComponent(JSON.stringify(prepared))}`);
    try {
      await page.waitForSelector('main h1', { state: 'attached', timeout: 15_000 });
    } catch {
      findings.push('the app never drew');
      await saveEvidence();
      return { state: label(state), findings, ms: performance.now() - started };
    }
    await sleep(state.screen === 'mapa' ? 1800 : 900);
    if (state.setup) {
      const got = await page.evaluate(`(async (T) => {${REACH}${state.setup}})(${T})`).catch((e: Error) => `the setup threw: ${e.message.slice(0, 200)}`);
      if (got !== true) findings.push(`not reached: ${String(got)}`);
      await sleep(500);
    }
    if (state.dialog && !state.tap && !(await page.evaluate(`!!document.querySelector('[role=dialog][aria-modal=true]')`))) findings.push('no dialog is open after the setup');
    if (state.tap) {
      const box = await page.evaluate<{ x: number; y: number } | null>(
        `(() => { const m = [...document.querySelectorAll('.maplibregl-map')].find((e) => e.getBoundingClientRect().width > 300); if (!m) return null; const b = m.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`,
      );
      if (!box) findings.push('no map to tap');
      else if (state.tap === 'mapCentre') {
        await page.touchscreen.tap(box.x, box.y);
        if (!(await page.waitForSelector('[role=dialog][aria-modal=true]', { timeout: 5000 }).catch(() => null))) findings.push('the stop sheet never opened');
      }
      // A bus is tapped where audit:browser finds one wholly on the map; the stop sheet is enough to
      // know the map answers a touch here.
    }
    if (state.expect) {
      const failed = await page.evaluate<string[]>(`((T) => {${state.expect}})(${T})`).catch((e: Error) => [`the check threw: ${e.message.slice(0, 200)}`]);
      for (const f of failed) findings.push(f);
    }
    await sleep(300);
    const wide = await page.evaluate<{ scroll: number; width: number }>(`({ scroll: document.documentElement.scrollWidth, width: innerWidth })`);
    if (wide.scroll > wide.width + 1) findings.push(`runs off the side: ${wide.scroll} px of content on a ${wide.width} px screen`);

    await saveEvidence();
    return { state: label(state), findings, ms: performance.now() - started };
  } finally {
    await context.close().catch(() => undefined);
  }
}

/** What this engine offers the map, read once, so a map that does not draw is explained in the log. */
async function engine(browser: Browser): Promise<string> {
  const context = await browser.newContext(PHONE);
  try {
    const page = await context.newPage();
    const gl = await page.evaluate(`(() => { const c = document.createElement('canvas'); const g = c.getContext('webgl2'); if (!g) return 'no WebGL2'; const i = g.getExtension('WEBGL_debug_renderer_info'); return 'WebGL2 on ' + (i ? g.getParameter(i.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER)); })()`);
    const has = await page.evaluate(`['requestIdleCallback', 'scheduler', 'BarcodeDetector'].map((k) => k + (k in window ? ' yes' : ' no')).join(', ')`);
    return `WebKit ${browser.version()}, ${gl}; ${has}`;
  } finally {
    await context.close();
  }
}

async function main(): Promise<void> {
  const started = performance.now();
  const only = process.env.AUDIT_STATES ? new RegExp(process.env.AUDIT_STATES) : null;
  const states = STATES.filter((s) => !s.desktopOnly && (!only || only.test(label(s))));
  const browser = await webkit.launch();
  const visits: Visit[] = [];
  try {
    console.log(await engine(browser));
    const queue = [...states];
    const pages = Math.max(1, Number(process.env.AUDIT_WEBKIT_PAGES ?? 2));
    await Promise.all(
      Array.from({ length: pages }, async () => {
        for (let state = queue.shift(); state; state = queue.shift()) visits.push(await visit(browser, state));
      }),
    );
  } finally {
    await browser.close();
  }
  visits.sort((a, b) => states.findIndex((s) => label(s) === a.state) - states.findIndex((s) => label(s) === b.state));
  const failing = visits.filter((v) => v.findings.length);
  for (const v of failing) console.log(`\n${v.state}\n${v.findings.map((f) => `  ${f}`).join('\n')}`);
  const slowest = [...visits].sort((a, b) => b.ms - a.ms).slice(0, 3).map((v) => `${v.state} ${Math.round(v.ms)} ms`);
  console.log(`\n${visits.length} states in WebKit, ${failing.length} with findings, in ${Math.round((performance.now() - started) / 1000)} s; slowest ${slowest.join(', ')}`);
  if (failing.length || !visits.length) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
