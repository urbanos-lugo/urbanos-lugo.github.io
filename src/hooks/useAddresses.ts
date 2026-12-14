import { useEffect, useState } from 'react';
import { asAddress } from '../utils/addresses';
import { addressesLoaded, loadAddresses } from '../utils/places';

/**
 * Whether the doors (street and number) are here, asking for them the first time `query` names
 * one: a search's rows are worked out again when they come, so «raíña 12» shows its door.
 */
export function useAddresses(query: string): boolean {
  const [loaded, setLoaded] = useState(addressesLoaded);
  const wanted = !loaded && asAddress(query) !== null;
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
