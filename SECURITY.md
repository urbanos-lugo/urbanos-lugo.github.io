# Security

## Reporting a vulnerability

Open a [private security advisory](https://github.com/urbanos-lugo/urbanos-lugo.github.io/security/advisories/new).
Please do not use a public issue for anything exploitable.

Expect a first reply within a week. This is one person's side project, not a staffed
service, and saying so is more useful than promising a turnaround nobody is on call for.

## What is worth reporting

The app is a reader for a public timetable. It has no accounts, no payments and no
server-side personal data. What it keeps is in that browser's own storage and never
leaves the device: favourites, recent stops, the last four trips as typed, the language,
the theme, the screen the app opens on and the trip in progress. `PRIVACY.md` lists every key, and `audit:browser` holds
that list to what the app writes, screen by screen.

So the interesting surface is small:

- **The Express server** in `server.ts`, if you self-host it, and **the worker** in
  `worker/index.ts`, which answers the same endpoints for the static site when one is
  configured, on Cloudflare Workers. Both read outside sources on the browser's behalf, because CORS stops the
  browser doing it: buslugo.com, the operator's own stop page behind the QR stickers, and,
  from `server.ts` only, the council's list of news (the worker stopped asking the council in
  October 2026: from there it never answered). Every one of those reads goes to a fixed host, follows no
  redirect, and is capped at 512 KB and timed out;
  buslugo.com and that list are read at most once a minute, and the stop page at most 120
  times a minute, per server process or worker instance, however many people ask. Both also
  expose `POST /api/feedback` (`src/services/feedback.ts`), which checks `ALLOWED_ORIGIN`
  strictly on the worker, caps payloads at 4 KB, discards honeypot submissions, enforces
  per-IP and per-instance rate limits, fences user text inside Markdown code blocks, and
  forwards valid reports to a private GitHub inbox repository (`FEEDBACK_REPO`) using a
  fine-grained token (`GITHUB_FEEDBACK_TOKEN` stored as a Cloudflare Worker secret, scoped
  only to `Issues: Read and write` on that private repo; never returned to callers). Anything
  that gets either of them to read a file, run a command, hammer an outside host, or spend
  a long time on one request is worth a report. `pnpm dev` listens on localhost only, Vite's
  socket included, because in development Vite serves every file in the working tree, ignored
  ones included.
- **The Content Security Policy** in `src/security/csp.ts`. If you can execute script in
  a published build, that is a finding regardless of how it got there.
- **The build and its dependencies.** A postinstall script that runs when it should not,
  or anything that could get code into the published artefact through the workflow in
  `.github/workflows/`.

## The worker's address

Besides its own, the static site trusts one origin: the worker's,
`API_ORIGIN`, which the Content Security Policy admits and the app asks for notices and the
operator's minutes.
What comes back is narrowed in the browser before anything is drawn: text as text, each notice
no longer than a notice is, and links only to buslugo.com or concellodelugo.gal. A hostile
answer can be wrong about a notice, but it cannot run script, break the screen or send anyone
elsewhere. If the worker named in `API_ORIGIN`, or the `workers.dev` subdomain or account behind it, is ever deleted,
rebuild the site without it first: someone else could register the name that was freed, and
the site would go on asking it. The Deno Deploy copy the site asked until 22 November 2026
went the same way: the site stopped naming it first, and the app was deleted only once the
pages loaded before the move had updated.

## What is not a vulnerability here

- **Times being wrong.** Every hour is labelled with where it came from — published or
  estimated — and the estimates can be minutes out. That is documented, not a defect.
  See "Nunca mentir coas horas" in the README.
- **A stop in the wrong place.** That is a data issue and there is a form for it.
- **Rate limits being reachable.** 120 requests a minute per address is deliberate, and
  the counter is per process. `src/security/rateLimit.ts` says so in as many words.
- **Static files being served without a rate limit.** Code scanning flags the two handlers
  in `server.ts` that touch the filesystem — the pre-compressed asset lookup and the
  single-page fallback — because an unauthenticated caller can make them stat and read
  files. That is what serving a website is. Putting a limiter in front of them would
  throttle an ordinary page load, which fetches about ten files at once, in exchange for
  nothing: the work per request is one `existsSync` and one `sendFile`, both answered from
  the operating system's cache. The published site is on GitHub Pages and never reaches
  this code at all; anyone self-hosting it on the open internet wants a reverse proxy or a
  CDN in front, which is where request flooding is actually handled. Behind one, set
  `TRUST_PROXY` (`1` for a single proxy), or every visitor arrives from the proxy's address
  and the rate limit is one bucket for the whole site; unset, a forwarded address is never
  believed.
- **buslugo.com being scraped.** It is a public timetable, fetched at most once a minute
  behind a thirty-minute cache, with an honest User-Agent. `DATA.md` covers the terms.

## Supply chain

Dependencies and GitHub Actions are updated weekly by Dependabot. No dependency runs an
install script: `pnpm-workspace.yaml` rules on the one that has one (esbuild, refused),
and a new one stops the install until somebody decides. Every workflow installs with
`--frozen-lockfile`, and both deploys run the type check and the test suite before they
build anything. Every action is pinned to a commit, with its version beside it, and the
job that holds the deploy token runs a `wrangler` locked with everything under it
(`worker/deploy/`), installed in a step without the token, in the `cloudflare` environment.
That is where the token belongs, and Settings → Environments lets only `main` deploy from it. `pnpm run check:policy` fails if any of that comes loose
in the workflows.

## Cryptography and post-quantum posture

- **Current exposure is practically nil.** The app has no accounts, no passwords, no
  analytics, and no personal data in transit or on a server: everything is computed in the
  browser from public timetables, so *Harvest Now, Decrypt Later* (HNDL) exposure on user
  data does not arise. The only cryptographic call in the codebase is SHA-256 at build and
  server start time (`src/security/csp.ts`) to digest the single inline theme script for the
  Content Security Policy.
- **Transport (static site and API worker).** GitHub Pages (`urbanos-lugo.github.io`) serves
  public static assets under GitHub Pages' managed TLS. The API worker
  (`worker/index.ts`) runs on Cloudflare Workers, so it already terminates hybrid
  post-quantum TLS (`X25519MLKEM768`) and will automatically inherit Cloudflare's
  post-quantum certificates (Merkle Tree Certificates) in 2027 with no application changes.
- **Future Web Push.** If server-initiated Web Push is ever added (see `README.md`), design
  it with **VAPID key rotation** (currently ECDSA P-256) and avoid hard-coupling key
  formats or storage so it can adopt post-quantum signatures if the standard evolves.
- **Future backend, database, accounts, or custom domain.** Any future backend holding
  persistence, history, accounts, or personal data — or any custom domain — must sit behind
  a reverse proxy terminating **TLS 1.3 with hybrid `X25519MLKEM768`** (Cloudflare,
  Caddy >= 2.10, or Nginx with OpenSSL >= 3.5 LTS), use **version-prefixed rotatable keys
  and tokens** for crypto-agility, and protect backups and session or at-rest secrets with
  **>= 256-bit symmetric encryption** (for example AES-256-GCM or ChaCha20-Poly1305).
