'use client';

import { useSyncExternalStore } from 'react';
import {
  installMode,
  isIosSafari,
  type InstallMode,
} from '../lib/install-mode';
import { currentOffer, promptInstall, watchOffer } from '../lib/install-offer';

// What the browser is does not change while the page is open.
const never = (): (() => void) => () => undefined;

// iOS Safari says so with `navigator.standalone`, others with the media query.
function readStandalone(): boolean {
  return (
    (typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches) ||
    ('standalone' in navigator && navigator.standalone === true)
  );
}

const readIosSafari = (): boolean => isIosSafari(navigator.userAgent);
const noOffer = (): null => null;

/**
 * What installing the app offers right now (#438), shared by the header
 * button and Settings. `prompt` opens the browser's own prompt. Until the
 * page is on the client the app counts as installed: nothing shows.
 */
export function useInstall(): {
  readonly mode: InstallMode;
  readonly prompt: () => Promise<void>;
} {
  const standalone = useSyncExternalStore(never, readStandalone, () => true);
  const iosSafari = useSyncExternalStore(never, readIosSafari, () => false);
  const offered = useSyncExternalStore(watchOffer, currentOffer, noOffer);
  return {
    mode: installMode({ standalone, iosSafari, offered: offered !== null }),
    prompt: promptInstall,
  };
}
