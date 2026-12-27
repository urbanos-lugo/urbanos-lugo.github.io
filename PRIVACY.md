# What this app knows about you

Short version: nothing that reaches anybody. There is no account, no sign-in, no
analytics, no advertising, no cookie, and no server of ours that keeps a record of a
visit. What follows is the long version, written from the code rather than from
intention — every claim below is something you can check in the file named beside it.

This is not legal advice and the author is not a lawyer. It is an honest description of
what the software does, so that anyone who needs a legal opinion has accurate facts to
form one from.

## Kept on your device, and only there

Thirteen things are saved in your browser's `localStorage`. They never leave it: nothing in
this project reads them and sends them anywhere.

| Key | What it holds |
| :--- | :--- |
| `urbanos_lugo_fav_stops` | the stops you starred |
| `urbanos_lugo_fav_lines` | the lines you starred |
| `urbanos-lugo-recent-stops` | the last stops you opened, as ids |
| `urbanos-lugo-recent-routes` | the last four trips you planned, as you typed them |
| `urbanos-lugo-lang` | Galician, Spanish or English |
| `urbanos-lugo-theme` | light, dark or automatic |
| `urbanos-lugo-text` | that you chose the larger text, if you did |
| `urbanos-lugo-start` | the screen the app opens on, if you chose one other than the stops |
| `urbanos-lugo-feedback-seen` | whether you dismissed or used the home screen feedback prompt |
| `urbanos-lugo-night-banner-off` | that you closed the night-time "no service" banner, so it does not come back until you show it again in "Axustes" |
| `urbanos-lugo-watch-lead` | how many minutes before a bus its bell rings, if you chose 3 or 10 rather than 5 |
| `urbanos-lugo-trip` | the trip you are on, if you pressed "Vou nesta": its stops, lines and times, where it starts and ends, and which stops you have passed |
| `urbanos-lugo-alerts` | the bells you left on at a stop's board: the stop you asked to be woken for, and the buses you asked to be warned of, for two hours |

One of those is not like the others. A stop id means nothing without the dataset it
indexes into, but `urbanos-lugo-recent-routes` holds the words you typed — and if you
typed your street, your street is what it holds. It is kept so you do not have to type
the same trip twice, it is capped at four, and "Borrar" beside the list removes it. As
with everything above, nothing in this project reads it back out or sends it anywhere.
A point you picked on Route's map ("Escoller no mapa") is kept there as its coordinates,
`geo:` and five decimals, about a metre: the name the screen shows for it, the nearest
door, is worked out again on the device each time and never stored.

The search box and Route's fields read the starred stops, the recent stops and these
trips to put what you used before first among the rows that match what you type. That
reading happens on the device, and nothing new is stored for it.

"Axustes" says how many of each of the four lists are kept, and "Borrar todo o gardado"
removes all four at once: the stars, the recent stops and the trips. The button turns into
"Desfacer" while the screen stays open; after that they are gone. The choices above them
(language, theme, text size, the screen it opens on, the bell, the banner) stay, and each
is changed on the same screen.

The trip is the one thing here that says where you are going and when, so it is not kept as
a record. It is written when you press "Vou nesta", so that locking the phone on the bus or
closing the browser does not lose the ride: open the app again and it is still on. It is
removed when you press "Saír da viaxe" or "Cheguei", and a ride you never left counts as
over an hour after its timetable says you arrive: the next time the app opens, it is erased.
Until the app opens again it stays on the device. It used to go when the tab closed; since
December 2026 it does not, because that is exactly when a rider wants it back.

One more is kept in `sessionStorage`, which is different: it survives a reload and is
gone when the tab closes.

| Key | What it holds |
| :--- | :--- |
| `urbanos-lugo-reloaded-for` | the address of the page, written only when the page reloaded itself once because a deploy had renamed a file it needed, so it does not do so twice |

Clearing your browser's site data removes all of it. There is no copy anywhere else.

## Your location

The app asks for it in six places, and never without you pressing something:
**"stops near me"**, the **"near me"** filter of the lines' list, which reads it once to keep
the lines with a stop within 400 m, **"use my GPS location"** in the route planner, **"my location"** on
the map, which follows you until you press it again, the **arrival alarm** on a stop's
board, and **"Vou nesta"** on a planned trip, which watches your position for the length
of the ride so it can count the stops you have passed and tell you when to get off. Deny
the permission and the app says so and carries on — it does not fall back to a guess
about where you are.

The map, the alarm and the ride read one and the same watch (`src/services/stopAlarm.ts`):
one GPS client, one permission prompt, and for the alarm and the ride one radius and one
sound. The difference is how long it runs — the map until you press the button again, and only
while it is on the screen, the
alarm until it rings or you turn it off (it carries on while other stops are read, and is not set at all if you are already within its radius), the ride until you
say you have finished — and in every
case it runs only while the page is open, because a web page cannot wake itself in the
background. Open the app again during a ride, or within two hours of setting an alarm that has
not rung, and it goes on, position included, without asking you to press anything a second time.

Your position is used in the browser to sort stops by distance and to draw a marker. It
is **not** sent to this project's server, because there is nothing to send it to: the
distance arithmetic is `src/utils/geo.ts`, running on your phone.

**The compass.** Where a map draws your position — "stops near me" and "my location" on
the map — a phone with a compass also shows which way it is facing, as a fan on your dot.
The reading comes from the phone's own orientation sensor, turns that fan and does nothing
else, is read only while the map is on the screen, and is never stored or sent
(`src/services/heading.ts`). On an iPhone, Safari first asks to use "motion and
orientation", in the same tap that asks for your position; refuse it and the dot is drawn
without the fan, as before.

**There used to be an exception here, and there is not any more.** Pressing *"see the
walking path"* sent both ends of each walking leg — one of which can be your GPS position
— to OpenStreetMap's public pedestrian router at `routing.openstreetmap.de`. That is why
it was a button: it was a thing to consent to.

The app now carries the pedestrian network of Lugo itself, 21.175 junctions and 29.614
edges of real pavement built from OpenStreetMap at build time, and works the route out on
your device in under a millisecond (`src/utils/walkRouter.ts`). So the button is gone,
because there is nothing left to agree to, and the walking times you see are measured
along real streets rather than estimated from a straight line — with no connection needed
and nothing sent anywhere.

## What your browser requests from other people

Opening any web page tells the servers it contacts your IP address. Besides its own, this one contacts:

| Host | What for | When |
| :--- | :--- | :--- |
| the API, if one is configured (on the published site, `urbanos-lugo-api.urbanos-lugo.workers.dev`) | service notices, the operator's own minutes behind a QR, and any error report or suggestion you choose to send | each time the app opens, again if it is on screen half an hour later (every two minutes while it does not answer), and when you ask it to check; on a stop you reached by scanning its pole or by a shared stop link; and only when you press "Send" in the feedback form |

That is the whole list. The published site has an API configured, so an ordinary visit
meets it once, for the notices, and once more for every half hour it stays in use. The map's
background, its letters and its icons come from this site, as everything else does, so no
other company learns which part of Lugo you are looking at. The API is not asked to identify
you, and no identifier of ours travels with any of these requests. If you choose to send
feedback through the in-app form (`POST /api/feedback`), only the category, the text you
typed, the interface language, and (when opened from a stop board) that stop's id are sent,
and the Worker forwards them to GitHub to open an issue in the maintainer's private inbox
repository; no user account or personal identifier is attached unless you write one in your
message.

**The typeface used to be on that list** — it came from Google's CDN, so every visit told
Google you had opened a bus timetable. It is served from this site now
(`tools/importFonts.ts`), which changes nothing about what you download and removes the
one third party that was giving neither the map nor the data.

GitHub Pages runs no code, so the API is a separate small service on Cloudflare Workers
(`worker/index.ts`; on Deno Deploy until 22 November 2026) that reads buslugo.com, and the operator's stop page behind the QR, on
the browser's behalf, because those sites refuse a browser directly. (It read the council's
traffic feed too until October 2026; from there it never answered.) It is sent a stop
code and nothing else — no identifier, no position. When it does not answer, or a site is
built without one, the notices come from a copy the hourly build takes and publishes with
the site, and the app says on screen when that copy was taken.

## Links you share

A stop, a line and a planned trip each have a share button, and so do your saved stops and
lines under "Move to another device", which also draws the same address as a QR code on the
phone itself. What a share button hands to your phone's share sheet, or copies, is an address. Nothing is sent until you send it, and
then only to whoever you send it to. What each address carries:

| Link | What is in it |
| :--- | :--- |
| a stop | the stop's id in this app's dataset, `?parada=` |
| a line | the line's own page, such as `/linhas/1.4/` |
| a trip | both places as you typed them, `?de=…&a=…`, and the time if you set one |
| your saved stops and lines | their ids in this app's dataset, after the `#` (`#gardadas=&p=…&l=…`): the part of an address a browser never sends to the server it asks for the page |

Opening the saved-stops link makes no request of its own, and adds nothing to the phone that
opens it until "Add them to mine" is pressed (`savedFromLink` in `src/utils/links.ts`).

A trip that starts at **"my location"** is shared as its destination alone (`?a=…`), and
whoever opens it chooses their own starting point: your position is never written into a
link (`tripSearch` in `src/utils/links.ts`). If you typed your street as the origin, though,
the link carries your street, as you typed it. A point picked on the map is not your
position, so it does go into the link, either end, as its coordinates to five decimals
(`?a=geo:43.01172,-7.55561`): picking your own door shares your door.

Opening a stop link asks the API for the operator's minutes at that pole, as scanning the
pole does (`src/utils/links.ts`, `useOperatorTimes`). That request carries the pole's code
and nothing else.

## If you run the server yourself

`server.ts` keeps request counts per IP address **in memory** so one caller cannot exhaust
the route planner for everybody (`src/security/rateLimit.ts`). Behind a proxy named in
`TRUST_PROXY`, that address is the one the proxy forwards; otherwise it is the connection's. It is a `Map` that a timer
sweeps; nothing is written to disk, and restarting the process forgets it. Nothing else
about a request is recorded — there is no access log in this project. A request that fails
with an error inside the server writes its method and path, never its query, to the
server's error output, so the fault can be found; a planned trip's query is what you typed.
When the server reads the council's list of news, it writes one line saying whether it
answered and how long it took. That line carries nothing of the request that caused it.

Whoever hosts it may of course be keeping their own logs. GitHub Pages does, and so does
Cloudflare where the API is configured; that is between you and them, and their policies say what they
keep.

## Children

Nothing here is directed at children and nothing asks anyone's age, because nothing asks
anyone anything.

## Changing this

The facts above are checkable and the checks are in `pnpm test`, `pnpm run check:policy`
and `pnpm run audit:browser`. If a future version
sends something new anywhere, this file is wrong until it is updated, and that is a bug
worth reporting like any other.
