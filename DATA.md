# Where the data comes from, and under what terms

This is an unofficial project. It is not made, reviewed or endorsed by AULUSA, Grupo
Monbus or the Concello de Lugo; it reads the operator's timetable on buslugo.com, an
independent site. Where a timetable matters, the operator, Monbus Urbanos, is the authority.

The MIT licence in `LICENSE` covers the source code. The datasets are not the authors'
to relicense, and each has its own provenance. They sit in three places: `src/data/` is
what ships in the bundle, `public/alerts.json` is the one file that ships beside it (the
service-notice snapshot, refreshed on every scheduled build and kept out of the bundle so
that a refresh renames no chunk), and `data/` holds the snapshots the generator reads.
The split is about what reaches the bundle, not about terms — everything below applies
to all three.

## Public holidays — Diario Oficial de Galicia

`src/data/festivos.json` lists, per year, the days the operator runs its Sunday timetable
on that are not Sundays: the regional calendar (a decree in the DOG, out by July) and the
two local holidays of Lugo (a resolution in the DOG, late in October). Each year carries
the DOG entries it was read from, and a year without the local resolution among them does
not pass. Legal texts are not subject to copyright in Spain (Ley de Propiedad Intelectual,
art. 13). The file has to be extended by hand every year: from November the weekly source
check fails every Monday while next year is missing, and `tools/test.ts` fails once the
current year is.

## Timetables and stops — buslugo.com, an independent site

Departure times, timing points, stop names and pole codes are transcribed from
<https://buslugo.com>. That site is not the concessionaire's or the council's: it calls itself
an independent project fed by public information about the city's buses. Until 27 December 2026
this file took it for the concessionaire's own.

What it carries is the concessionaire's timetable. On that day every time here was looked for
in the PDF of lines and timetables that Monbus Urbanos S.A. links from its own site,
<http://urbanoslugo.com/es/> (`files/plano_rede.pdf`, 24 pages, one per line, last changed on
17 April 2023): 445 of 447 were on their line's page. The other two are on the 5.1, whose
19:50 at Sindicatos the PDF prints as 20:25, out of step with its own hourly row, and on the
5.2, whose 13:30 at Av. Américas the PDF gives as the end of the trip and not in the row. The
PDF is three years old, so it says where the times come from, not that nothing has changed since.
Its pages are the ones posted in the shelters, so what it prints comes before the page, and only what was announced
later comes before it. On 28 December 2026 its 24 diagrams were read beside the app, stop by stop: the same stops, in the
same order and way, but for some renamed poles, what is under «Where the page is put right» and one stop of the 11 to
Pías, «A Brea», which the page has and neither the PDF nor OSM do: kept until somebody sees whether it is there.

A third document has the tables of nine lines in full (1.2, 1.4, 3.1, 3.2, 5.1, 5.2, 5DS, 5ES and 12): the
second amendment of the contract between the council and Monbus Urbanos, signed on 5 July 2022 and
published on the council's open-data site
(<https://datosabertos.lugo.gal/sites/default/files/CONTRATACION/2a_modificacion_contrato_transporte_urbano.pdf>).
It writes the 5.1's 19:50 at Sindicatos as 19:50. On 28 December 2026 every hour of the PDF was typed
out by hand, its "every 30 min" written out and checked against the contract, and looked for in what the app shows at that place on each
kind of day: 2,169 of 2,172 to the minute, and no bus of the app's leaves a timing point at an hour
nobody prints. The three are one mark on three kinds of day, the 5ES of 14:35, below.

A fourth is newer than all of them: what Moovit shows as «Urbanos de Lugo (Monbus)»
(<https://moovitapp.com/index/en/public_transit-lines-Vigo-3841-3755394>), with every trip of every
line and the stops it makes, dated 22 December 2026. Nobody publishes the file it is made from, nor
terms for it, so it was read, line by line, to settle what the others disagreed on, and not taken in. One minute here
is known from it alone: the 3.2's at Torre de Núñez, 24 past, which nobody prints and is shown as estimated. Where it is the only one to say something, it is not here (`design/NOTAS-fontes-e-autosuficiencia.md`, «Pendente»).

Two newer notes from the council repeat the timetable where they touch it. On 1 October 2026, announcing
the San Froilán extensions, it gave the usual end of the 1.2 (22:37), the 1.4 (22:42), the 9
and 12 (22:15) and the 10 and 13 (22:30): the same as the PDF. On 18 February 2026 it gave the 11's
hours at Nadela, 10:00, 12:00, 17:00 and 20:50: the ones here.

### Where the page is put right

buslugo.com has some of a line's stops filed wrong, and has not taken in what the council agreed on 18 February 2026.
Each of these stands on two sources at least; the stops and the 5.2's hour are in `tools/putRight.ts`, the rest in
`tools/buildDataset.ts`. «Trips» is the December 2026 list above.

| Line | The page | Here | Sources |
| :--- | :--- | :--- | :--- |
| 5.1 | Fonte dos Ranchos 42-43, Doutor Gasalla 3 and Ramón Ferreiro 26 at the start of the way back | on the way out | the page's own numbers, which follow the way out's; trips |
| 1.2, way out | no stop at Rúa Industria (Arenal) | after Rúa Industria (esq. R. Vidro) | contract, PDF, OSM, trips |
| 10, way out | no stop at Polígono Louzaneta (Monbus) | there | PDF, OSM, trips |
| 11 from Bóveda | no stop at Estda. Fonsagrada (nova variante) | there | PDF, OSM, trips |
| 3.1 and 3.2, way back | Avda. Madrid 306 (Casa María), the pole of the way out | the one across the avenue, «enfte. Casa María» | contract, PDF, OSM, trips |
| 5DS, 5.1, 5.2 and 11 to Bóveda, way out | Estda. Fonsagrada 102 and pista Castelo de abaixo with each other's pin; on the 5.2 and the 11, in the other order too | the pins changed over, Castelo first | OSM and the Catastro's door 102; contract, PDF, trips |
| 1.1, 1.2 and 1.4, way out | starts at Opuesto Piscina Pedreiras, with the pin of As Pedreiras | starts at As Pedreiras, where it comes back to; two poles, ten metres apart | contract (213 and 215), PDF, OSM, trips |
| 2, way out | no stop at Xardín dos Conservatorios | there | PDF, OSM |
| 11 to Calde, way out | no stop at Ronda do Carme 52 | there, at the pole the 5DS, the 5.2 and the 7 use | PDF, OSM |
| 6, way back | «Pintor Corredoira (Politécnico)», the name of the pole across the street | «(enfte. Politécnico)» | PDF, OSM, trips |
| 7, way back | ends at Rúa Montevideo 7 | on to Bolaño Ribadeneira, where it starts | PDF, OSM, trips; the page's own heading |
| 5.2 and 5DS, way back | on to Ramón Ferreiro (Feminino) | turning one crossing before it | council, February 2026; trips |
| 1.2, weekends | by Benigno Rivera | by Avda. Infanta Elena, like the 1.4 | council, February 2026; trips |
| 3.2, weekdays | never past Torre de Núñez | on to Nadela at 08:00, 13:00, 15:00 and 18:00 | council, February 2026; trips |
| 5.2, last bus | «ends at Rúa da Saúde», no hour | Avda. Américas at 20:30 | contract, PDF |

The note about Rúa da Saúde is under the tables of the 5.2 and the 5ES both; in the contract it stands under
the 5ES's 22:20, and the 5.2's 20:30 is in the column of Avda. Américas. This file said otherwise until 28 December 2026.

At Nadela the 3.2 is at 25 past, as in the list of trips and in what El Progreso wrote of the agreement; the council's own
note says half past, and of two hours a reader is better off with the earlier. Two hours the tables print stand
elsewhere than their label suggests, by the same list: the 3.2's «Tolda», on its way back, is A Tolda (Cruce pista
Bosende), which the PDF prints in bold there, and not the line's end, and the 11's «Nadela» is that end, in Santa Comba.

The two stops only the PDF and OSM have, the 2's and the 11's, are not in the December trips. They are shipped because the PDF
is what the shelters say (`docs/DECIDIDO.md`). «Xardín dos Conservatorios» is on no line of the page, so the operator's number for it is not known.

The marks beside the times are carried too, read from the line under each table: where a day's last
trips end, the only trips that go in by Muxa (4.1) or the hospital (the 11 to Bóveda), and the first
departure of a weekend. «Montirón» (3.1 and 3.2) is no stop's name on that site; the contract gives it to one pole,
«Rúa Virxe da Esperanza fte. al nº 3, dir. Montirón», and the times printed for it are put there. One thing the
tables print is left out: the 5ES of 14:35 from the hospital, which the page and the contract say takes
another road («por Castelo, Sindicatos, Pza. Bretaña») and give no stops for. The contract files it with the runs for the hospital's
own staff, and the December trips do not have it.

The **fares** are the concessionaire's too: the five prices here are the ones on
<http://urbanoslugo.com/es/tarifas.html>, read that day, and buslugo.com/tarifas repeats them.

They ship as `src/data/stops.json` and `src/data/lines.json`,
which `tools/buildDataset.ts` generates from `data/official-raw.json`, the snapshot
`tools/importOfficialData.ts` takes of those pages. `stops.json` also carries each pole's
shelter and bench, and seventeen coordinates, from OpenStreetMap; both are covered below.

- **Status:** published for public consultation. No licence is stated on the source
  and no data-reuse agreement has been granted to this project.
- **Consequence:** this repository is a reader of a public timetable, not an official
  service, and is not endorsed by or affiliated with AULUSA, Grupo Monbus or the
  Concello de Lugo. Anyone redistributing this dataset should reach their own
  conclusion about the terms, not rely on this note.
- **Verification:** `pnpm run reconcile` re-parses buslugo's own pages and compares
  them stop by stop against the shipped dataset. `pnpm run reconcile:selftest` proves
  that comparison can actually fail.
- **One thing worth naming rather than leaving implied:** a departure time is a fact and
  facts are not copyrightable, but in the EU a *collection* of them can carry a sui
  generis database right of its own, separate from copyright, belonging to whoever
  invested in assembling it. Whether the timetables attract one, and whether reading them
  the way this project does falls inside it, is not something this file can settle. It is
  written down here so that anyone who needs an answer knows the question exists rather
  than assuming "public web page" settles it. What this project does about it in practice:
  it reads the pages a passenger reads, at the rate a passenger would, identifies itself
  in its User-Agent, links back to the source on every screen, and points anyone who needs
  certainty at the operator.
- **Coordinates are buslugo.com's, with seventeen exceptions, all of them OSM's.** Ten are poles that site lists
  with none: four of the 13's in Rúa Venancio Senra and six of the 11's on the way back from Calde. Four have
  another pole's pin there, and one is not there at all (the table above). Each is
  at the OSM node with its name on that line's surveyed route (`PLACED_AT_OSM` in `tools/lib.ts`).
  Every other pole's position is read from that site's page for it. Of the other two exceptions, for one,
  "Estda. Nova Santiago (Monte Segade)", that page places the pin five metres from the
  previous stop of the same direction and 1.1 km from the pole OpenStreetMap surveys under
  the same name — a mis-entered coordinate, not a position. `tools/buildDataset.ts` takes
  the OSM pole only when both hold (pin duplicating a neighbour's, same-named pole far
  away), marks the stop `positionSource: "osm"`, and reports every other close pair without
  touching it. The other, "Rúa Industria (Aula 9)", was looked at on Street View: the pole
  stands on the north pavement where OSM puts it, 43 m from buslugo.com's pin, and the stop
  takes the OSM node's position (listed with what was seen in `POLE_SEEN_AT_OSM`,
  `tools/lib.ts`); the imagery only confirmed it, and no coordinate comes from it. Those seventeen
  coordinates are OSM data and carry ODbL and its attribution like the rest of
  `data/stop-amenities.json`, where they are recorded; `tools/test.ts` holds the list at
  those two.

## Route geometry — OpenStreetMap

Every drawn itinerary follows an OSM route relation, or the OSRM driving profile
where no surveyed relation exists.

- **Licence:** Open Database License (ODbL) 1.0 — <https://opendatacommons.org/licenses/odbl/>
- **Attribution:** "© OpenStreetMap contributors", shown on every map; the menu also says
  the routes are surveyed in OpenStreetMap.
- **Consequence:** the derived geometry is a Derivative Database under ODbL and stays
  under ODbL. It is not covered by the MIT licence. That is `src/data/route-geometry.json`,
  which ships, and the snapshots it is built from: `data/osm-routes.json`,
  `data/routes.json` and `data/stop-amenities.json`.
- **The same applies to the pedestrian network.** `src/data/walk-network.json` — 21.175
  junctions, 29.614 edges, 2.524 km of walkable way — is built by `tools/buildWalkGraph.ts`
  from `data/osm-walk-network.json`, which `tools/importWalkNetwork.ts` takes from
  Overpass. Derivative Database, ODbL, same as the route geometry. It exists so that a
  walking time is a real route rather than a straight line, and so that no coordinate has
  to be sent anywhere to work one out.
- **And to the squares.** `src/data/squares.json` — the name and centre of 32 squares — is
  written by `tools/importSquares.ts` from the areas OSM maps as squares: `place=square`, and
  pedestrian areas, pedestrian rings and parks named as one. Derivative Database, ODbL. The
  map style embeds it (below), because the tiles carry a square only as the line of its edge.
- **And to the places Ruta finds.** `src/data/places.json` — 2.122 named places within a
  1.5 km walk of a stop: villages and hamlets, churches, offices, restaurants, shops, chain
  branches — is written by `tools/importPlaces.ts` (`pnpm run data:places`, by hand) from
  every feature OSM names under `amenity`, `shop`, `office`, `healthcare`, `leisure`,
  `tourism`, `historic`, `craft`, `place`, `building`, `landuse`, `man_made`, `club` or
  `sport`, with the branches of each chain taken from AllThePlaces (below) where the chain's
  points fall on OSM's. Two of one name are told apart by the stop nearest them.
  `src/data/streets.json` — the 798 named ways of the walking network, a point
  on each — is written by `tools/buildWalkGraph.ts` from `data/osm-walk-network.json`. Both
  Derivative Databases, ODbL. A place no source has is not found: it is added in OSM, and
  arrives with the next import.

- **And to where a stop's zone is named from.** The anchors of `ZONES` in `tools/buildDataset.ts`
  stand where OSM has the neighbourhood, the campus or the industrial estate of that name; they
  were guessed until November 2026, and some stood one to two kilometres off.

## Places — AllThePlaces, SERGAS and the Xunta's school register

`tools/importPlaces.ts` reads three more sources beside OSM, one request after another and
each answer cached under `.cache/`, because a quarter of OSM's shops here had not been
touched since before 2023 and one closed bank was among them:

- **AllThePlaces** (`alltheplaces.xyz`) scrapes each chain's own branch finder every week
  and publishes the result under **CC0**. The importer reads its latest run's PMTiles archive
  (6 GB) by byte range, only the tiles over the box: 47 requests, 200 ms apart, on
  20 November 2026. Where a chain puts one of its points on one of OSM's branches, its points
  are its branches: they replace OSM's, a branch within 300 m is taken to have moved, and one
  the chain does not list is left out unless OSM has it checked on the spot (`check_date`)
  in the 18 months before the OSM answer. A chain none of whose points falls on OSM's is
  left as OSM has it. CC0 asks nothing; the branches go into `places.json` with OSM's.
- **SERGAS**, the Galician health service, through the Xunta's open-data entry «Mapa dos
  servizos sanitarios de Galicia» (`abertos.xunta.gal`, dataset 0253): every chemist, health
  centre, continuous-care point and hospital, with its point. Its map server answers by band
  of latitude and gives at most 100 of a layer, so it is asked in strips of 0,025°, a second
  apart, and a full strip stops the run. A chemist OSM has and SERGAS has not is left out; one
  SERGAS has and OSM has not is added as «Farmacia»; one OSM names after a person SERGAS does
  not list as its owner is named «Farmacia». A health centre OSM lacks is added with SERGAS's
  name, written out of its capitals. SERGAS's firewall refused a query to the map service's
  own interface; the importer asks only the address the open-data entry publishes.
- **The Xunta's register of schools**, «Centros educativos de Galicia» (`abertos.xunta.gal`,
  dataset 0257), the province of Lugo's CSV: each school by its official name and point,
  replacing OSM's where both name it.

The health service's and the Xunta's are **CC BY-SA 4.0**, as each dataset's page states.
Their places go to `src/data/official-places.json`, a file of their own and under that
licence, so as not to mix share-alike terms with the ODbL of `places.json`: 57 on
20 November 2026 (43 schools, 8 chemists, 6 health centres and hospitals). Credit: Xunta de
Galicia, Servizo Galego de Saúde and Consellería de Educación.

The Health Ministry's register of authorised centres (REGCESS) was tried as well: it lists
480 in the municipality of Lugo, but without coordinates, so it serves only to check names,
and nothing of it ships.

## Places found gone — `data/places-checked.json`

Every shop, bar and office of OSM's that no list of its own vouches for (1,336 of them) was
searched for by name in Google Maps, one search a place in a browser, on 21 November 2026,
and judged by whether a place of that name showed up within 150 m of OSM's point and open.
The 304 that were not there, closed for good, 150 m or more away, absent or under another
name, and one more a sample of the other sources found closed, are listed in
`data/places-checked.json` by OSM element and the edit timestamp they were judged on, and
the importer leaves them out. That verdict is all that is kept: no name,
point, hour or other detail of Google's goes into the data, which stays OSM's under the
ODbL. An element edited in OSM after the check comes back, as a newer account of the place,
and the importer lists it to be searched for again. The rates each source scored, and how
the 304 split, are in the README, under «Calquera rúa ou sitio con nome, non só as paradas».

## House numbers — Dirección General del Catastro

`src/data/addresses.json` holds the street doors of the municipality of Lugo, so that «Rúa da
Raíña 12» is a point and not the street's middle. `tools/importAddresses.ts` downloads, once and
by hand, the Catastro's INSPIRE Addresses (AD) file for the municipality
(`A.ES.SDGC.AD.27900.zip`, from the ATOM feed at `catastro.hacienda.gob.es/INSPIRE/Addresses/`),
keeps it in `.cache/catastro-ad/`, and asks again only when that copy is deleted. The file read
on 13 December 2026 was last changed on **21 August 2026**; the Catastro says it renews these
twice a year.

Of its 26,606 addresses, 18,550 carry a number. The importer keeps the number and the point,
turned from UTM 29N into latitude and longitude to five decimals, groups the doors by street,
names each street as the walking network names the way its doors stand along when that way is
the same street (556 of 1,025), and writes the others' names out of the Catastro's capitals
(«PZ LIBERDADE (DA)» is «Praza da Liberdade»). A number repeated in one street keeps its first
door. What ships is 18,097 doors on 1,020 streets, 474,882 bytes (130,801 in gzip), in a file of its
own that the app loads only when a search names a street and a number. Nothing else of the
Catastro's is read or kept: no parcel, no building, no owner, no reference.

The terms are the Catastro's «Licencia de acceso y uso de los servicios y conjuntos de datos
INSPIRE» (version 1.0, July 2016), and the feed's own statement of rights. They allow public
use, commercial use included, of the information once it has been **transformed** into a
different work, and forbid passing on the original file as it came. The download itself is
not redistributed; the shipped file is a different work: another format, other names, other
coordinates, keyed for a search. The DG del Catastro is to be named as author and owner of the
information: it is, in this file, in `NOTICE.md` and in the app's menu. And the terms ask three
things more of what is made from it, which hold here: the Catastro answers for none of it, it
proves nothing about any property, and it is never called «cartografía catastral»,
«información catastral» or anything that could pass for the Catastro's own service. The
app calls it house numbers from the Catastro, nothing more. The INSPIRE metadata also lists
the dataset as CC BY 4.0 DG Catastro; the attribution above meets that as well.

Neither alternative measured that day made it: OpenStreetMap has a number on 16 % of these
doors, and CartoCiudad's addresses for Galicia come from the Catastro's, behind a form with a
captcha.

## Map tiles — OpenFreeMap

Basemap tiles are **OpenFreeMap**'s, in the OpenMapTiles schema built from OpenStreetMap data,
and are **redistributed here**: `public/map/tiles`, the 458 over the box the maps stop at, zooms
9 to 14, as they were. They are cut by `tools/importTiles.ts` (`pnpm run data:tiles`) from the
planet OpenFreeMap publishes every week for whoever hosts the map themselves, one PMTiles archive
of some 88 GB, by reading only the byte ranges Lugo is in: 43 requests and 5.7 MB on 25 November
2026. Not from its tile server, `tiles.openfreemap.org`, whose terms leave automated collection
out. `src/data/map-tiles.json`, and `version.json` beside them, say which run they are from.
`deploy-pages.yml` cuts them again once a month, or when its run is started by hand with the
renewal ticked, and publishes the new ones if they are whole: every tile, the layers the styles draw,
about the size of the last, and no word the letters kept here cannot write. Else it publishes the
committed ones. A street changed in OpenStreetMap reaches the map with the next planet and the
next renewal: five or six weeks at most, and nothing fails meanwhile, because nothing is worked
out from a tile. What the bus lines are drawn from is compared with OpenStreetMap every Monday,
apart; when that says a route moved, the renewal is asked for by hand. `tools/checkTilesRenewed.ts`
asks every Monday how old the published tiles are, and fails past fifty days.

The data is OpenStreetMap's, **ODbL 1.0**; the OpenMapTiles schema's design is **CC BY 4.0** and
its code BSD. The map credits OpenFreeMap, OpenMapTiles and OpenStreetMap contributors in its own
corner. Until 25 November 2026 the tiles were fetched from OpenFreeMap's host as the reader
panned; a blocker's list stopped that host, and the map was lines and stops over nothing.

The **style** is not theirs, but it is derived from theirs.
`src/data/map-style-light.json` and `map-style-dark.json` are generated by
`tools/buildMapStyle.ts` from the published `positron` and `dark` styles, with a table of
colour changes applied — the colours are measured against the 24 route colours drawn on
top of them, which is what the published pair was never designed for — and named places
added on top: icons for hospitals, stations, the university, the town hall, the gates, the
museums and the parks, from OpenFreeMap's own sprite, and the squares' names, from
`src/data/squares.json` embedded as a source of the style (ODbL, above). Both files carry the
attribution inside them as well as in the map control, and both name their tiles, sprite and
glyphs by their path under `public/map`. Re-run
`pnpm run map:style --fetch` to pull the published styles again and re-derive.

Type faces on the map come from two places and it is worth knowing which. The app's own
text, including the line number inside a stop pin, is **Atkinson Hyperlegible Next**,
self-hosted from `src/fonts/`. The street and place names inside the basemap are rendered
from OpenFreeMap's SDF glyph tiles, which are **Noto Sans**, SIL Open Font License 1.1, at every
zoom: five ranges of three faces, in `public/map/fonts` with the licence's text. The sprite's
icons (`sprite.json`, `sprite@2x.json` and their images) are Maki's, CC0. Both are from the archives OpenFreeMap publishes for the same purpose
(`pnpm run data:tiles --assets`, by hand: 62 MB, and they have not changed since January 2024).

A device without WebGL2 gets no map: where it would be, a notice says the browser cannot
draw it and that the lists say the same. There used to be a raster fallback from
**tile.openstreetmap.org**; it went in October 2026 with Leaflet, so nothing is fetched
from that server any more.

This used to be CARTO. It was replaced in August 2026, when CARTO began stamping "API KEY
REQUIRED" across the tiles of its keyless basemaps.

## Overpass API — how the OpenStreetMap data is actually fetched

`overpass-api.de` answers the two queries behind the route relations and the stop
amenities. Every query in `tools/osm.ts` (the routes, which the weekly check also asks
for, the walking network and the landmarks) has a second instance to go to. When the
first will not answer after three tries, as happened on two Mondays running, 28 September
and 5 October 2026, the same query goes to `overpass.private.coffee`. That instance is
global and needs no key, has no request limit, and its operators ask only to be told of
large-scale use. Both serve OSM's data, so the section above governs it; what is worth
stating here is the load. `pnpm data:osm` and `pnpm data:amenities` are run by hand and
their answers are committed, so a rebuild costs nothing; the weekly check in
`.github/workflows/` sends **two requests a week**, to the second instance only when the
first will not answer. Nothing in the browser ever calls either.

## Routing — two public services, used differently

- **`router.project-osrm.org`**, the OSRM project's public demo server, gives the driving
  time and shape between consecutive stops where no surveyed relation exists. **Build
  time only**, cached under `.cache/` and committed as `data/routes.json`, precisely so
  that regenerating the dataset does not go back to it. No reader's browser calls it.
- **`routing.openstreetmap.de/routed-foot`** used to draw the pedestrian path for a
  walking leg, and was the only one of these called from a reader's browser — the
  endpoints are wherever they asked to go, so nothing could precompute it. It is no
  longer called from anywhere. The app carries the walkable network itself
  (`src/data/walk-network.json`, above) and routes on the device, which is both faster
  and the reason no coordinate has to leave it. `tools/calibrateWalking.ts` still names
  the host, at build time and by hand, because comparing our answers against a second
  implementation is what tells us ours are right.

  Both serve OSM-derived data under ODbL, and both are free services with usage policies
  of their own — FOSSGIS ask for one request a second, no scraping and no heavy usage.
  Check them before pointing anything heavier at them.

## Altitude — Instituto Geográfico Nacional (MDT05)

- **What:** how high the ground is under each of the 21.175 junctions of the walking
  network, so a route can charge for a climb. OpenStreetMap carries no elevation, and
  without this the router was right about the pavement and silent about the hill — which
  in a city with the Miño at the bottom and a walled town on top is most of the difference
  between the two ways along one street.
- **Source:** the **MDT05**, Spain's national terrain model on a 5 m grid, derived from
  the airborne LiDAR of the PNOA programme, fetched from the IGN's INSPIRE WCS at
  `servicios.idee.es/wcs-inspire/mdt` (coverage `Elevacion4258_5`). 460 coverages of 0,01°
  cover the walkable network; only cells a walkable way passes through are asked for.
- **Licence:** **CC BY 4.0** under the Sistema Cartográfico Nacional. Attribution as
  published: `CC BY 4.0 scne.es`, carried in `NOTICE.md`.
- **Why this rather than the global tiles:** the first version read the Terrarium tiles on
  AWS, which are about 28 m a pixel over Spain and are a worldwide composite. Asking the
  national mapping agency for its own LiDAR is five times finer, and this is the number
  that gets stored, so it is worth the extra requests. They are made by hand, spaced
  1,5 s apart, and cached under `.cache/mdt/` — 46 MB that never ships.
- **Consequence:** the heights live in `src/data/walk-network.json` alongside the graph,
  delta-coded, together with what each edge climbs in each direction — the build walks
  every street's own profile at 5 m rather than subtracting the heights of its two ends,
  because 292 edges hide ten metres or more of climb between their ends. 21.175 heights
  and 29.614 pairs of ascents for 36 KB gzipped. That file is therefore covered by
  **both** ODbL (the geometry, from OSM) and CC BY 4.0 (the heights, from the IGN), and
  both are credited.

## Service notices — buslugo.com and the Concello de Lugo

The notices screen reads two kinds of thing, and keeps them apart on screen because they
are not the same claim:

- The service notices of <https://buslugo.com>, which are that site's words and not the operator's, under the same
  terms as the timetables above: the items of the bell in its navigation and, when one
  links to the home page and that page writes the notice out line by line, its headings
  and paragraphs, word for word. The same page, read once; nothing more is requested.
- The list of news of the **Concello de Lugo** (<https://concellodelugo.gal/es/actualidad>),
  read for closures, diversions and changes to the city's buses from the last week. These are municipal press releases, not incidents on the network, so
  they never count towards the navigation badge.

Both are read **from the server**, never from the browser: neither sends CORS headers.
Each read is capped at 512 KB and given a deadline. Pages runs no server, so the published
site asks the worker, on Cloudflare Workers since 22 November 2026, and when that does not
answer it shows the snapshot the hourly build takes and publishes with the site, and says
when it was taken. The worker reads buslugo.com only: from Deno Deploy, where it
ran until then, the council's site
never connected (seven logged reads on 6 and 13 October 2026, all timed out at four
seconds). The scheduled snapshot and a self-hosted `server.ts` read it; the snapshot keeps for
a week what one read brought, and the published app adds the council's news in it to the
worker's answer.

## The minutes behind the QR sticker — info.urbanoslugo.com

Every pole's QR opens `info.urbanoslugo.com/qr-demo-paradas/<code>`, the operator's own
page for that stop. Somebody who arrives in this app by scanning that sticker, or by a
link to the stop that someone shared — and only them — is shown what that page says, in a block of its own, attributed to the operator and
never called live. It is read server-side and cached for twenty seconds, so one pole's
page is asked for at most three times a minute however many people are looking at it, and
one server or worker instance asks for at most 120 pages a minute in all, whichever poles
they are. What those minutes are is not
confirmed anywhere in writing, which is why they are quoted rather than merged with ours.

**The service is off.** On 27 December 2026 the page gave 404 for the two poles asked, with its
certificate, expired since May 2025, left aside; buslugo.com says the service its own live minutes came from
was switched off on 13 November 2026. The block stays out while there is nothing to quote.

## What this project does NOT have

**There is no vehicle position feed for this network.** No GPS, no AVL, no real-time
API — public or otherwise. Every time this app shows is either a published timetable
entry or a figure computed from one, and the interface labels which is which on every
row. If a future version gains a real feed, the third label (`EN DIRECTO`) exists in
the design system for exactly that day and is deliberately unused until then.
