import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'fs';
import path from 'path';
import { createServer, defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { CSP_META } from './src/security/csp';
import { THEME_INIT_SOURCE } from './src/security/themeInit';
import { LINE_PAGES, SITE_LANGS, SITE_PATHS, pageHtml, robotsTxt, siteHeadTags, siteUrl, sitemapXml } from './src/seo';
import { HULA, PATHS, pathFor, type PathLang } from './src/routes';

// GitHub Pages project sites live under /<repo>/, so every asset URL needs that prefix.
// Set BASE_PATH in the workflow; locally and on a root domain it stays '/'.
const base = process.env.BASE_PATH || '/';

// Where this build will live, set by the workflow. A canonical or a sitemap carrying the
// wrong origin points crawlers at pages that do not exist, so without it they are omitted.
const site = siteUrl(process.env.SITE_URL);

const outDir = 'dist';

/** Every build-time head edit goes in front of the theme-color meta. */
const beforeThemeColor = (html: string, tags: string) => html.replace('<meta name="theme-color"', `${tags}\n    <meta name="theme-color"`);

/**
 * A .gz and a .br beside every asset worth compressing. GitHub Pages compresses by
 * itself; `npm start` serves dist/ through express.static, which does not, and a build
 * can afford brotli's slowest setting where a server answering a phone should not.
 */
const emitCompressedAssets: Plugin = {
  name: 'emit-compressed-assets',
  apply: 'build',
  closeBundle() {
    const FLOOR = 1024; // below about a kilobyte the headers cost more than the saving
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry): string[] => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return walk(full);
        return /\.(js|css|html|svg|json|webmanifest|xml|txt)$/.test(entry.name) ? [full] : [];
      });

    let saved = 0;
    for (const file of walk(outDir)) {
      const body = readFileSync(file);
      if (body.length < FLOOR) continue;
      const br = brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: body.length } });
      writeFileSync(file + '.gz', gzipSync(body, { level: 9 }));
      writeFileSync(file + '.br', br);
      saved += body.length - br.length;
    }
    console.log(`  compressed assets: ${(saved / 1024).toFixed(0)} KB saved if the client takes brotli`);
  },
};

/**
 * A real page at every tab's address, and 404.html behind them. Pages serves 404.html for
 * any path it does not have, which renders the app but with a 404 status: crawlers drop a
 * listed URL that answers 404, and the apps a stop link is pasted into skip the preview.
 * One copy per tab and per language, each with its own title, canonical and alternates
 * (seven identical heads read as one page listed seven times), and 404.html still catches
 * a mistyped path. The root is index.html itself, re-headed in place to carry its
 * alternates too. And one per line, /es/lineas/1.4/, under that line's title: 24 lines in
 * three languages, and beside them the hospital's, /es/lineas/hula/. Runs before emit-compressed-assets on purpose, so the copies get their
 * .br and .gz too.
 *
 * The stops pages, each language's root among them, also carry the app's first screen
 * (src/firstScreen.tsx). It is rendered when the build starts, because closeBundle has to stay
 * synchronous for the compression that runs beside it. 404.html, the copy the service worker
 * falls back to for every other address, carries none. Those pages preload the text face too:
 * painted in the fallback, the first screen's paragraph came out a hair smaller than React's in
 * the real face, and the browser took React's for a new, later LCP (3.3 s instead of 1.7).
 */
let firstScreens: Partial<Record<PathLang, string>> = {};

const emitSpaFallback: Plugin = {
  name: 'emit-spa-fallback',
  apply: 'build',
  async buildStart() {
    const server = await createServer({ configFile: false, base, mode: 'production', plugins: [react()], server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' });
    try {
      const { firstScreenHtml } = (await server.ssrLoadModule('/src/firstScreen.tsx')) as typeof import('./src/firstScreen');
      firstScreens = Object.fromEntries(SITE_LANGS.map((lang) => [lang, firstScreenHtml(`${base}${pathFor(lang, PATHS.stops)}/`, lang)]));
    } finally {
      await server.close();
    }
  },
  closeBundle() {
    const built = path.resolve(outDir, 'index.html');
    if (!existsSync(built)) return;
    copyFileSync(built, path.resolve(outDir, '404.html'));
    const html = readFileSync(built, 'utf8');
    const write = (dir: string, page: string) => {
      mkdirSync(path.resolve(outDir, dir), { recursive: true });
      writeFileSync(path.resolve(outDir, dir, 'index.html'), page);
    };
    const face = readdirSync(path.resolve(outDir, 'assets')).find((name) => /^next-.*\.woff2$/.test(name));
    if (!face) throw new Error('no text face in dist/assets: the first screen would paint in the fallback');
    const withFace = (page: string) => beforeThemeColor(page, `<link rel="preload" href="${base}assets/${face}" as="font" type="font/woff2" crossorigin />`);
    for (const lang of SITE_LANGS) {
      for (const route of SITE_PATHS) {
        const stops = route === '' || route === PATHS.stops;
        const page = pageHtml(html, route, site, lang, undefined, stops ? firstScreens[lang] : undefined);
        write(pathFor(lang, route), stops ? withFace(page) : page);
      }
      for (const line of [...LINE_PAGES, { id: HULA, slug: HULA }]) write(pathFor(lang, PATHS.lines, line.slug), pageHtml(html, PATHS.lines, site, lang, line.id));
    }
  },
};

/** robots.txt and sitemap.xml, written beside the built page. */
const emitSeoFiles: Plugin = {
  name: 'emit-seo-files',
  apply: 'build',
  generateBundle() {
    if (!site) return;
    this.emitFile({ type: 'asset', fileName: 'robots.txt', source: robotsTxt(site) });
    this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemapXml(site) });
  },
};

/** The tags that need the real address (`siteHeadTags`, in seo.ts), when the build is given one. */
const injectSeoTags: Plugin = {
  name: 'inject-seo-tags',
  apply: 'build',
  transformIndexHtml(html) {
    if (!site) return html;
    return beforeThemeColor(html, siteHeadTags(site).join('\n    '));
  },
};

/** Which commit the page is, when a workflow built it: the same answer the worker gives at /api/version. */
const stampBuild: Plugin = {
  name: 'stamp-build',
  apply: 'build',
  transformIndexHtml(html) {
    const sha = process.env.GITHUB_SHA;
    return sha ? beforeThemeColor(html, `<meta name="build" content="${sha.slice(0, 7)}" />`) : html;
  },
};

/**
 * The theme script inlined: it has to run before the first paint, and as a file it cost
 * a round trip on the critical path. `script-src` carries the SHA-256 of these exact
 * bytes, computed by security/csp.ts from the same export, so the page and the policy
 * cannot disagree. No `apply`, so it runs in dev too: there is no file left to serve.
 */
const inlineThemeInit: Plugin = {
  name: 'inline-theme-init',
  transformIndexHtml(html) {
    const tag = /<script src="[^"]*theme-init\.js"><\/script>/;
    if (!tag.test(html)) throw new Error('the theme-init tag is gone; inline-theme-init has nothing to replace');
    return html.replace(tag, `<script>${THEME_INIT_SOURCE}</script>`);
  },
};

/** The policy goes into the built page only: in the source page it also applied to `vite dev`, where it blocked the HMR websocket. */
const injectCsp: Plugin = {
  name: 'inject-csp',
  apply: 'build',
  transformIndexHtml(html) {
    return beforeThemeColor(html, `<meta http-equiv="Content-Security-Policy" content="${CSP_META}" />`);
  },
};

export default defineConfig({
  base,
  // The map renderer's worker is an ES module; Vite's default iife would strip its imports.
  worker: { format: 'es' },
  plugins: [
    inlineThemeInit,
    injectCsp,
    injectSeoTags,
    stampBuild,
    emitSeoFiles,
    emitSpaFallback,
    emitCompressedAssets,
    react(),
    tailwindcss(),
    // Everything the app computes runs from bundled data, so once the shell is cached it
    // works with no connection at all, which is the normal case at a bus stop.
    VitePWA({
      registerType: 'autoUpdate',
      // Registering the worker can wait for the page: a plain script in <head> held the first
      // paint for a request of its own, which Lighthouse put at 450 ms.
      injectRegister: 'script-defer',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Urbanos de Lugo',
        // The home-screen label: twelve characters is the most a launcher shows whole.
        short_name: 'Urbanos Lugo',
        description: 'Non oficial. Liñas, paradas e tempos de paso do autobús urbano de Lugo',
        lang: 'gl',
        theme_color: '#d81f26',
        // Dark is the default theme, so the splash has to be dark too: the dark theme's ground
        // (index.css's --c-bg, as its sRGB fallback gives it), which a check holds.
        background_color: '#110d0d',
        display: 'standalone',
        start_url: base,
        scope: base,
        icons: [
          // 192 for the launcher, 512 for the splash Android draws while the app starts.
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          // A launcher crops the maskable icon to its own shape and only the middle 80%
          // survives, so this is the mark scaled into the safe zone on full-bleed red.
          // A PNG: SVG here is not handled dependably by Android.
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
      workbox: {
        // A notification tapped on a phone opens the app: the generated worker answers no tap by itself.
        importScripts: ['notification-click.js'],
        // The largest file, the walking network, is ~1.3 MB (31 October 2026); the default 2 MB
        // cap drops a file over it silently, and these chunks only grow.
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        // The typeface is served from this origin, so it is precached with everything else;
        // json is the notices snapshot, public/alerts.json, revisioned so a refresh moves only it.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,json}'],
        // The Spanish and English copies of each page, and the 24 lines' pages, are for crawlers
        // and first loads; offline, a navigation falls back to 404.html and the app reads the
        // language and the line from the address. Not index.html: that one carries the stops
        // home's first screen, which every other address would show until React replaced it.
        // Nothing of the map's: it is kept as it is looked at, below, and is for whoever opens one.
        globIgnores: ['es/**', 'en/**', 'linhas/*/**', 'map/**', 'notification-click.js'],
        navigateFallback: `${base}404.html`,
        navigateFallbackDenylist: [/\/api\//],
        runtimeCaching: [
          {
            // Map data (public/map): show what was seen before rather than grey squares offline.
            // The tiles' address names the run they were cut from, so renewed ones are asked for.
            urlPattern: new RegExp(`^https?://[^/]+${base.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}map/`),
            handler: 'CacheFirst',
            options: {
              cacheName: 'map-tiles',
              expiration: { maxEntries: 600, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [200] },
            },
          },
          // No rule for /api/: the notices fall back to the precached alerts.json, which says
          // when it was taken. A cached API answer came back as a live one, hours old.
        ],
      },
    }),
  ],
});
