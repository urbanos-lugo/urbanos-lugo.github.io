import { useEffect, useState, type ComponentType, type ReactNode } from 'react';

/**
 * A component in a file of its own, loaded when it is first drawn, with `fallback` until then, or
 * ahead of that with `preload`. Not React's `lazy`: whatever it suspends on, React holds the
 * content back until 300 ms after the fallback, already loaded or not, and every map waited for it.
 */
export function later<P extends object>(load: () => Promise<ComponentType<P>>) {
  let ready: ComponentType<P> | null = null;
  const preload = async () => (ready ??= await load());
  const Later = ({ fallback = null, ...props }: P & { fallback?: ReactNode }) => {
    // What this one was drawn with, not what has arrived: it can arrive between the drawing and the
    // effect, and asking `ready` there left the fallback up for good.
    const [Shown, show] = useState(() => ready);
    const [failed, setFailed] = useState<{ why: unknown } | null>(null);
    useEffect(() => {
      if (Shown) return;
      let here = true;
      preload().then(
        (Loaded) => here && show(() => Loaded),
        (why: unknown) => here && setFailed({ why }),
      );
      return () => {
        here = false;
      };
    }, [Shown]);
    // To the error boundary, as `lazy` does.
    if (failed) throw failed.why;
    return Shown ? <Shown {...(props as unknown as P)} /> : fallback;
  };
  return Object.assign(Later, { preload });
}
