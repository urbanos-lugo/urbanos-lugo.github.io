import { useCallback, useEffect, useRef, useState } from 'react';
import type { Map as MapLibre, MapLibreEvent } from 'maplibre-gl';
import { getDistanceMeters, turnToward } from '../../utils/geo';
import { getNearbyStops, NEARBY_STOP_LIMIT_METRES } from '../../utils/places';
import { subscribePosition } from '../../services/stopAlarm';
import { requestHeadingPermission, subscribeHeading } from '../../services/heading';
import { useT } from '../../i18n';
import { DRAW, type MapColors } from './palette';
import { drawnSize } from './mapLayers';
import { readerMark, type ReaderMark } from './reader';
import { STREET_ZOOM, type Hold } from './useHold';

/** The map gave up on a first fix after eight seconds and said so; the shared watch waits twenty, for the ride. */
const FIRST_FIX_MS = 8000;
/** The share of the view, from each edge, the dot may walk into before the map follows it. */
const EDGE_SHARE = 0.15;

/**
 * Follow the phone on the map, rather than photograph it once: a dot with the accuracy
 * circle around it (a wifi fix indoors can be five hundred metres out). The map stays centred
 * on it until a hand moves it (useHold), and the button then takes hold again.
 * On a phone with a compass, pressing again turns the map with the phone, the way it faces up,
 * as a street is seen; turning the map by hand, or the compass, gives north back to the hand.
 * Pressing once more stops it all, because a watch nobody turned off is a radio nobody turned off.
 * It reads the app's one position watch (stopAlarm.ts) rather than opening a second, and only
 * while the map is on the screen: behind another tab the GPS went on for a dot nobody saw.
 */
export function useFollowMe(map: MapLibre | null, styled: number, colors: MapColors, onMoved: (lat: number, lng: number, first: boolean) => void, hold: Hold) {
  const t = useT();
  const [isLocating, setIsLocating] = useState(false);
  const [isFollowing, setIsFollowing] = useState(false);
  /** The map turned with the phone. */
  const [isTurning, setIsTurning] = useState(false);
  const turningRef = useRef(false);
  turningRef.current = isTurning;
  /** A compass has answered: only then is there a way to turn with. */
  const [hasCompass, setHasCompass] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const readerRef = useRef<ReaderMark | null>(null);
  const unsubscribeRef = useRef<(() => void) | null>(null);
  const firstFixTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Where `onMoved` last fired, so walking a few metres does not redo the nearby list. */
  const lastFixRef = useRef<[number, number] | null>(null);
  const onMovedRef = useRef(onMoved);
  onMovedRef.current = onMoved;
  /** The last fix, and whether the map has centred on one since the watch began. */
  const fixRef = useRef<{ lat: number; lng: number; accuracy: number; centred: boolean } | null>(null);

  // Drawn with the map of now, when a fix comes and when the map or its style does: the map
  // opening on the lines near a reader who had allowed the position started the watch from its
  // first render, before the map existed, and the button said "stop following" over a map with
  // no dot on it that never centred. A fix that came before the map waits for it.
  const draw = () => {
    const fix = fixRef.current;
    if (!map || !styled || !fix) return;
    const centre: [number, number] = [fix.lng, fix.lat];
    if (!fix.centred) {
      hold.take(centre);
      fix.centred = true;
    } else if (hold.moved(centre)) {
      const p = map.project(centre);
      const { w, h } = drawnSize(map);
      if (p.x < w * EDGE_SHARE || p.x > w * (1 - EDGE_SHARE) || p.y < h * EDGE_SHARE || p.y > h * (1 - EDGE_SHARE)) map.easeTo({ center: centre });
    }
    // No popup of its accuracy: the circle draws it, and the dot is not a thing to tap.
    (readerRef.current ??= readerMark(map, colors)).place([fix.lat, fix.lng], fix.accuracy);
  };
  const drawRef = useRef(draw);
  drawRef.current = draw;
  // A new style is a new reader: the circle is a layer of the style.
  useEffect(() => {
    readerRef.current?.remove();
    readerRef.current = null;
    drawRef.current();
  }, [map, styled]);

  /** Behind another tab, or scrolled away, the map asks for no position and no compass. */
  const [onScreen, setOnScreen] = useState(true);
  useEffect(() => {
    if (!map || !isFollowing || typeof IntersectionObserver === 'undefined') return;
    const seen = new IntersectionObserver((entries) => setOnScreen(entries[entries.length - 1].isIntersecting));
    seen.observe(map.getContainer());
    return () => {
      seen.disconnect();
      setOnScreen(true);
    };
  }, [map, isFollowing]);

  // The way the phone faces, while following: whether there is a compass at all, and, turning
  // with it, the map's bearing eased toward each reading as the fan under the dot is.
  useEffect(() => {
    if (!map || !isFollowing || !onScreen) return;
    let wanted: number | null = null;
    let frame = 0;
    const turn = () => {
      frame = 0;
      if (wanted === null || !turningRef.current) return;
      const shown = turnToward(map.getBearing(), wanted, DRAW.me.turn);
      map.jumpTo({ bearing: shown, ...hold.centre() });
      if (Math.abs(((((wanted - shown) % 360) + 540) % 360) - 180) > 0.5) frame = requestAnimationFrame(turn);
    };
    const stopHeading = subscribeHeading((heading) => {
      setHasCompass(true);
      wanted = heading;
      if (turningRef.current && !frame) frame = requestAnimationFrame(turn);
    });
    // A hand on the map's bearing, or on the compass, takes it back from the phone.
    const byHand = (e: MapLibreEvent<MouseEvent | TouchEvent | undefined>) => e.originalEvent && setIsTurning(false);
    const compass = map.getContainer().querySelector('.maplibregl-ctrl-compass');
    const north = () => setIsTurning(false);
    map.on('rotatestart', byHand);
    compass?.addEventListener('click', north);
    return () => {
      stopHeading();
      cancelAnimationFrame(frame);
      map.off('rotatestart', byHand);
      compass?.removeEventListener('click', north);
    };
  }, [map, isFollowing, onScreen]);

  const stop = useCallback(() => {
    unsubscribeRef.current?.();
    unsubscribeRef.current = null;
    if (firstFixTimerRef.current !== null) clearTimeout(firstFixTimerRef.current);
    firstFixTimerRef.current = null;
    readerRef.current?.remove();
    readerRef.current = null;
    lastFixRef.current = null;
    fixRef.current = null;
    hold.moved(null);
    hold.set('view');
    setIsFollowing(false);
    setIsTurning(false);
  }, []);

  // Refused, unavailable or no fix in time: say so, rather than measure "near me" from the centre of Lugo.
  const refused = useCallback(() => {
    stop();
    setIsLocating(false);
    setError(t.map.locationDenied);
  }, [stop, t]);

  const listen = useCallback(() => {
    unsubscribeRef.current = subscribePosition(({ lat, lng, accuracy }) => {
      if (firstFixTimerRef.current !== null) clearTimeout(firstFixTimerRef.current);
      firstFixTimerRef.current = null;
      setIsLocating(false);
      setIsFollowing(true);
      // Outside the network there is nothing to look at: do not fly to another province.
      if (!getNearbyStops(lat, lng).some((s) => s.walkMeters <= NEARBY_STOP_LIMIT_METRES)) {
        stop();
        setError(t.map.outOfArea);
        return;
      }
      fixRef.current = { lat, lng, accuracy, centred: fixRef.current?.centred ?? false };
      drawRef.current();
      // Fifty metres is about when a different stop starts being the closest one.
      const last = lastFixRef.current;
      if (!last || getDistanceMeters(last[0], last[1], lat, lng) > 50) {
        lastFixRef.current = [lat, lng];
        onMovedRef.current(lat, lng, !last);
      }
    }, refused);
  }, [stop, refused, t]);

  const start = useCallback(() => {
    if (!navigator.geolocation) return setError(t.map.geolocationUnavailable);
    // Already listening: asked twice, the first watch was never let go, and its eight seconds ran out over a dot being followed.
    if (unsubscribeRef.current) return;
    requestHeadingPermission();
    setIsLocating(true);
    setError(null);
    firstFixTimerRef.current = setTimeout(refused, FIRST_FIX_MS);
    listen();
  }, [refused, listen, t]);

  useEffect(() => {
    if (!isFollowing) return;
    if (!onScreen) {
      unsubscribeRef.current?.();
      unsubscribeRef.current = null;
    } else if (!unsubscribeRef.current) listen();
  }, [isFollowing, onScreen]);

  // A watch outlives the screen unless somebody stops it, and this one is reading the GPS.
  useEffect(() => stop, [stop]);

  const turnWithMe = useCallback(() => {
    requestHeadingPermission();
    setIsTurning(true);
  }, []);
  // Off, following north up, turning with the phone where it has a compass, off again.
  const offersTurn = isFollowing && hasCompass && !isTurning;
  const letGo = isFollowing && !hold.held;
  const toggle = !isFollowing ? start : letGo ? () => hold.take() : offersTurn ? turnWithMe : stop;
  const label = isLocating ? t.map.locating : !isFollowing || letGo ? t.map.myLocation : offersTurn ? t.map.turnWithMe : t.map.stopFollowing;

  return { isLocating, isFollowing, isTurning, error, setError, start, stop, toggle, label };
}
