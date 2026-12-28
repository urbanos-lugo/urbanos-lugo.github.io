/**
 * Where a time came from. Nothing in this app is a measurement: 'published' is printed by
 * the operator for that stop, 'estimated' is derived from a departure plus measured road
 * time. Every surface says which — an unlabelled time is a bug.
 */
export type Precision = 'published' | 'estimated';

export type DayKind = 'laborable' | 'sabado' | 'domingo';
export type DirectionId = 'ida' | 'volta' | 'circular';

export interface BusStop {
  id: string; // e.g. "s19"
  code: string; // the code on the pole; the operator's QR token when it has one
  /** The operator numbers a pole once per line and direction; all of them, so any QR link resolves. */
  officialIds?: number[];
  officialToken?: string | null;
  name: string; // e.g. "Rda. Muralla 56 (Sindicatos)"
  /** Other labels the operator prints for this pole, so a merged listing stays findable. */
  aliases?: string[];
  lat: number;
  lng: number;
  /** Set only when the coordinates are OpenStreetMap's, not the operator's (see tools/buildDataset.ts). */
  positionSource?: 'osm';
  lines: string[]; // line ids passing by, e.g. ["1.1", "1.2", "3.1"]
  zone?: string;
  /** Surveyed in OpenStreetMap. `null` means nobody recorded it, shown as nothing rather than "no". */
  shelter: boolean | null;
  bench: boolean | null;
}

/**
 * The generated JSON also gives each direction a `name`, `Sentido ${destination}`, and each
 * line its `days` and `frequency`: the operator's prose, in one language. They are left off
 * these types on purpose, so reading one does not compile; `directionLabel()`,
 * `daysLabel()` and `frequencyLabel()` say the same facts in the reader's language.
 */
export interface BusDirection {
  id: DirectionId;
  origin: string;
  destination: string;
  stops: string[]; // stop ids in sequence, each once
  /** The poles the route comes back by: the stop it was at before, and how far along to the next one. */
  again?: { stop: string; after: string; share: number }[];
  pathCoordinates: [number, number][]; // [lat, lng] polyline along the real streets
  /** Index into pathCoordinates for each stop, so the path can be sliced per leg. */
  stopPathIndex: number[];
  /** Another road, that only some runs take: -1 for a stop that is not on it, here and in the usual one's. */
  branch?: { path: [number, number][]; stopPathIndex: number[] };
  /** 'osm' is the surveyed itinerary; 'osrm' a car's route between stops, which detours where a bus does not. */
  geometrySource?: 'osm' | 'osrm' | 'straight';
  /** Real road metres and free-flow seconds between consecutive stops. */
  legMeters: number[];
  legSeconds: number[];
  totalMeters: number;
}

export interface BusService {
  days: DayKind[];
  /** Set when the operator gives a cadence and prints only the first and last departure of each bus. */
  headwayMinutes: number | null;
  /** `stops` where the place is not a stop's name: one of them on each way. */
  rows: { timingPoint: string; times: string[]; stops?: string[] }[];
  /** Printed under the timetable: the run that passes a timing point at `time` ends at one of `stops`, short of its route. */
  ends?: { timingPoint: string; time: string; place: string; at?: string; stops: string[] }[];
  /** Also there: these runs, by where they set off and when, call at `stops`, and no other does; on one way alone where it says so. `at` is the minute at the last of them. */
  only?: { place: string; way?: DirectionId; stops: string[]; runs: { timingPoint: string; time: string; at?: string }[] }[];
}

export interface BusLine {
  id: string; // "1.1", "2", "5ES"…
  number: string;
  name: string; // e.g. "Campus USC - Fingoi - O Ceao"
  color: string;
  category: 'urbano' | 'hospital' | 'periferia' | 'rural' | 'especial';
  /** The operator's prose about the line, kept only so the search matches a line by what it says. */
  description: string;
  firstDeparture: string; // "07:00"
  lastDeparture: string; // "22:30"
  services: BusService[];
  directions: BusDirection[];
}

/** One scheduled passing at one stop. No vehicleId, delay or occupancy: this network publishes none. */
export interface StopArrival {
  lineId: string;
  lineNumber: string;
  lineName: string;
  lineColor: string;
  destination: string;
  etaMinutes: number; // 0 = arriving now
  etaTime: string; // "14:22"
  precision: Precision;
  /**
   * Minutes since the printed time went by, while the row is kept. Not a delay — the
   * timetable cannot tell a late bus from one already gone — just the fact that it passed.
   */
  overdueMinutes?: number;
  /** A bus that has a row before it, or had one, coming back by the pole (BusDirection.again): no interval is counted from it. */
  again?: true;
}

/**
 * Where a run should be right now if it is keeping to its timetable: interpolated along
 * the surveyed route from a published departure. Nothing about it is live.
 */
export interface ScheduledBus {
  id: string;
  lineId: string;
  lineNumber: string;
  lineColor: string;
  direction: DirectionId;
  destination: string;
  currentLat: number;
  currentLng: number;
  bearing: number; // degrees 0-360
  nextStopId: string;
  nextStopName: string;
  /** Expected crowding from the time of day; there is no occupancy feed. */
  occupancy: 'low' | 'medium' | 'high';
}

export interface ServiceAlert {
  id: string;
  title: string;
  severity: 'info' | 'warning' | 'urgent';
  linesAffected: string[];
  date: string;
  description: string;
  active: boolean;
  /** The operator speaks about its own service; the Concello's press feed is a different kind of claim. */
  source?: 'operator' | 'concello';
  link?: string;
  /** The notice's own parts, when the operator wrote it out line by line on its home page. */
  sections?: NoticeSection[];
}

/** One part of an operator notice, in the operator's words: a line's own changes, or the rest. */
export interface NoticeSection {
  /** As written: "Línea 1.2 : Campus USC – Fingoi – O Ceao – HULA", "Resto de líneas". */
  heading: string;
  /** The line the heading names; none when the section is about every other line. */
  lines: string[];
  /** Its paragraphs, a line break in theirs a new paragraph here. */
  paragraphs: string[];
}

export interface TripFare {
  busLegs: number;
  /** Whether every transfer falls inside the free-transfer window. */
  transfersFree: boolean;
  transferSpanMinutes: number;
  singleTicketEuros: number;
  citizenCardEuros: number;
}

interface SegmentFields {
  line?: BusLine;
  /** Which direction of `line` this leg rides, so the map can slice its geometry. */
  directionId?: string;
  precision?: Precision;
  arrivalPrecision?: Precision;
  fromStop?: BusStop;
  toStop?: BusStop;
  walkMeters?: number;
  durationMinutes: number;
  instruction: string;
  stopsCount?: number;
  /** The stops the bus calls at in between: not every run of a way does at all of them. */
  via?: string[];
  /** Where that bus ends, which is not always where its way does. */
  towards?: string;
  departureTime?: string;
  arrivalTime?: string;
}

/**
 * A ride. Both its times come from the timetable and each says which kind it is, so a bus
 * leg built without its provenance does not compile: the boarding time's, and the
 * arrival's, which the itinerary marks `~` on its own when the timetable does not print it.
 */
export interface BusSegment extends SegmentFields {
  type: 'bus';
  line: BusLine;
  directionId: string;
  precision: Precision;
  arrivalPrecision: Precision;
  fromStop: BusStop;
  toStop: BusStop;
  stopsCount: number;
  departureTime: string;
  arrivalTime: string;
}

export interface WalkOrWaitSegment extends SegmentFields {
  type: 'walk' | 'wait';
}

export type TripSegment = BusSegment | WalkOrWaitSegment;

export interface RoutePlanResult {
  durationMinutes: number;
  fare?: TripFare;
  departureTime: string;
  arrivalTime: string;
  walkToStartMeters: number;
  walkFromEndMeters: number;
  totalWaitMinutes: number;
  /**
   * How much sooner this plan could set off: the minutes it waits at home because the bus was
   * not there yet, or, asked to be there by a time, the minutes since the first departure
   * looked at. It is the only cushion available when the walk turns out longer than estimated.
   */
  slackMinutes: number;
  /** The time it was asked to be there by, in minutes of the day; absent in a plan that was asked to leave. */
  arriveBy?: number;
  isServiceActive: boolean;
  serviceNotice?: string;
  /** The day the first bus leaves on, from today: absent or 0 today, 1 tomorrow. */
  daysAhead?: number;
  segments: TripSegment[];
}
