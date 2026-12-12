'use client';

// What ends a review's line replay early (R-308, #489): any key skips to
// the asked position (a press on the board does too, through the board's
// square handler), and under `prefers-reduced-motion: reduce` there is no
// replay at all: the board opens on the asked position.
import { useEffect, useSyncExternalStore } from 'react';

const REDUCE = '(prefers-reduced-motion: reduce)';

/** The motion preference's media query; jsdom has no `matchMedia`. */
const query = (): MediaQueryList | null =>
  typeof window.matchMedia === 'function' ? window.matchMedia(REDUCE) : null;

function subscribe(changed: () => void): () => void {
  const media = query();
  media?.addEventListener('change', changed);
  return () => {
    media?.removeEventListener('change', changed);
  };
}

const reduced = (): boolean => query()?.matches ?? false;

/** The server renders the replay's first position; the browser decides. */
const onServer = (): boolean => false;

/** Is the system asking for less motion? */
const useReducedMotion = (): boolean =>
  useSyncExternalStore(subscribe, reduced, onServer);

/**
 * While the line replays (`on`), any key calls `skip`; under reduced motion
 * `skip` is called at once.
 */
export function useReplaySkip(on: boolean, skip: () => void): void {
  const still = useReducedMotion();
  useEffect(() => {
    if (!on) return undefined;
    if (still) {
      skip();
      return undefined;
    }
    const onKey = (): void => {
      skip();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [on, still, skip]);
}
