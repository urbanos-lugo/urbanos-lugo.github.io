import { useEffect, useState } from 'react';
import { asAddress } from '../utils/addresses';
import { addressesLoaded, asPoint, loadAddresses } from '../utils/places';

/**
 * Whether the doors (street and number) are here, asking for them the first time a query names
 * one, or is a point picked on the map, which is named by its nearest door: a search's rows are
 * worked out again when they come, so «raíña 12» shows its door.
 */
export function useAddresses(...queries: string[]): boolean {
  const [loaded, setLoaded] = useState(addressesLoaded);
  const wanted = !loaded && queries.some((q) => asAddress(q) !== null || asPoint(q) !== null);
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    // Offline before the file was kept: the street still answers, and the next query asks again.
    loadAddresses().then(
      () => live && setLoaded(true),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [wanted]);
  return loaded;
}
